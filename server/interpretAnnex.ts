import { createHash } from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import {
  validateAnnexInterpretationPayload,
  type AnnexUploadKind,
  type NormativeAnnexInterpretation,
  type UninterpretedAnnexItem,
} from '../src/domain/annexInterpreterTypes.ts';

export interface InterpretAnnexRequestPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
  userNotes?: string;
}

export type TotaliaErrorCode =
  | 'INVALID_INPUT'
  | 'SERVICE_NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'UPSTREAM_TIMEOUT'
  | 'REQUEST_CANCELLED'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'UPSTREAM_AUTH_ERROR'
  | 'UPSTREAM_ERROR';

export class TotaliaAnnexError extends Error {
  statusCode: number;
  code: TotaliaErrorCode;
  retryable: boolean;
  retryAfterSeconds?: number;
  attempts: number;
  details?: string[];

  constructor(params: {
    statusCode: number;
    code: TotaliaErrorCode;
    message: string;
    retryable?: boolean;
    retryAfterSeconds?: number;
    attempts?: number;
    details?: string[];
  }) {
    super(params.message);
    this.name = 'TotaliaAnnexError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.retryable = Boolean(params.retryable);
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.attempts = params.attempts ?? 1;
    this.details = params.details;
  }
}

export interface InterpretAnnexOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  randomFn?: () => number;
  generateContentFn?: (params: {
    parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }>;
    signal?: AbortSignal;
  }) => Promise<{ text?: string | null }>;
}

const DEFAULT_ATTEMPT_TIMEOUT_MS = 45_000;
const DEFAULT_MAX_RETRIES = 2; // Up to 3 total attempts (initial + 2 retries)
const DEFAULT_BASE_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 10_000;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new TotaliaAnnexError({
        statusCode: 499,
        code: 'REQUEST_CANCELLED',
        message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
        retryable: false,
      })
    );
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new TotaliaAnnexError({
          statusCode: 499,
          code: 'REQUEST_CANCELLED',
          message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
          retryable: false,
        })
      );
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractUpstreamStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as Record<string, unknown>;
  for (const candidate of [
    e.status,
    e.statusCode,
    e.code,
    (e.error as Record<string, unknown> | undefined)?.code,
    (e.response as Record<string, unknown> | undefined)?.status,
  ]) {
    if (typeof candidate === 'number' && candidate >= 100 && candidate <= 599) {
      return candidate;
    }
  }
  const msg = String(e.message || '');
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) return 429;
  if (/\b503\b|UNAVAILABLE|overloaded|temporarily unavailable/i.test(msg)) return 503;
  if (/\b504\b|\b408\b|DEADLINE_EXCEEDED|timed out|timeout/i.test(msg)) return 504;
  if (/\b401\b|\b403\b|PERMISSION_DENIED|UNAUTHENTICATED|API_KEY_INVALID/i.test(msg)) return 403;
  if (/\b400\b|INVALID_ARGUMENT/i.test(msg)) return 400;
  return undefined;
}

function extractRetryAfterSeconds(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as Record<string, unknown>;
  const headers =
    (e.headers as Record<string, unknown> | undefined) ||
    ((e.response as Record<string, unknown> | undefined)?.headers as
      | Record<string, unknown>
      | undefined);

  if (headers) {
    const rawHeader =
      (typeof headers.get === 'function'
        ? (headers.get as (k: string) => string | null)('retry-after')
        : headers['retry-after'] ?? headers['Retry-After']) ?? undefined;
    if (rawHeader !== undefined && rawHeader !== null) {
      const asNum = Number(rawHeader);
      if (Number.isFinite(asNum) && asNum > 0) {
        return Math.ceil(asNum);
      }
      const dateMs = Date.parse(String(rawHeader));
      if (Number.isFinite(dateMs)) {
        const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
        if (diffSec > 0) return diffSec;
      }
    }
  }

  if (typeof e.retryAfterSeconds === 'number' && e.retryAfterSeconds > 0) {
    return Math.ceil(e.retryAfterSeconds);
  }

  const msg = String(e.message || '');
  const retryDelayMatch =
    msg.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i) ||
    msg.match(/retry(?:\s+in|\s+after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds|segundos)/i);
  if (retryDelayMatch) {
    const parsed = Number(retryDelayMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.ceil(parsed);
    }
  }
  return undefined;
}

function isTransientNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; name?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '');
  return (
    ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'UND_ERR_CONNECT_TIMEOUT'].includes(
      code
    ) || /fetch failed|network error|socket hang up|ECONNRESET|ETIMEDOUT/i.test(msg)
  );
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_TEXT_CHARS = 90000;

function classifyUploadFile(
  fileName: string,
  mimeType: string,
  byteLength: number
):
  | { ok: true; kind: AnnexUploadKind; normalizedMimeType: string }
  | { ok: false; error: string } {
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';

  if (byteLength <= 0) {
    return { ok: false, error: 'El archivo cargado está vacío.' };
  }
  if (byteLength > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'El archivo excede el tamaño máximo permitido de 15 MB.',
    };
  }
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    return { ok: true, kind: 'pdf', normalizedMimeType: 'application/pdf' };
  }
  if (
    ext === '.docx' ||
    mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return {
      ok: true,
      kind: 'word_docx',
      normalizedMimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (ext === '.doc' || mimeType === 'application/msword') {
    return {
      ok: true,
      kind: 'word_doc',
      normalizedMimeType: 'application/msword',
    };
  }
  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    mimeType ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel'
  ) {
    return {
      ok: true,
      kind: 'excel',
      normalizedMimeType:
        ext === '.xls'
          ? 'application/vnd.ms-excel'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }
  if (
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    mimeType.startsWith('image/')
  ) {
    const imgMime =
      ext === '.png' || mimeType === 'image/png'
        ? 'image/png'
        : ext === '.webp' || mimeType === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
    return { ok: true, kind: 'image', normalizedMimeType: imgMime };
  }

  return {
    ok: false,
    error:
      'Formato no soportado. Cargue un archivo PDF (.pdf), Word (.docx / .doc), Excel (.xlsx / .xls) o imagen (.png, .jpg, .webp).',
  };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function htmlToStructuredText(html: string): string {
  // Convert HTML tables into readable pipe-delimited rows so field specifications remain aligned
  let normalized = html
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/(t[dh])>/gi, ' | ')
    .replace(/<\/(p|h1|h2|h3|h4|h5|h6|li|div|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  normalized = decodeHtmlEntities(normalized)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return normalized;
}

function extractExcelStructuredText(buffer: Buffer): {
  text: string;
  preWarnings: UninterpretedAnnexItem[];
} {
  const preWarnings: UninterpretedAnnexItem[] = [];
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const parts: string[] = [];
  let totalChars = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | Date | null>>(
      sheet,
      { header: 1, defval: '' }
    );
    const nonEmptyRows = rows.filter((r) =>
      r.some((cell) => String(cell ?? '').trim().length > 0)
    );

    const header = `=== HOJA EXCEL: "${sheetName}" (${nonEmptyRows.length} filas con contenido) ===\n`;
    parts.push(header);
    totalChars += header.length;

    let truncatedInSheet = false;
    for (let rIdx = 0; rIdx < nonEmptyRows.length; rIdx++) {
      const rowCells = nonEmptyRows[rIdx].map((c) => {
        if (c instanceof Date) return c.toISOString().slice(0, 10);
        return String(c ?? '').replace(/\s+/g, ' ').trim();
      });
      // Trim trailing empty cells
      while (rowCells.length > 0 && rowCells[rowCells.length - 1] === '') {
        rowCells.pop();
      }
      const line = `Fila ${rIdx + 1}: | ${rowCells.join(' | ')} |\n`;
      if (totalChars + line.length > MAX_TEXT_CHARS) {
        truncatedInSheet = true;
        break;
      }
      parts.push(line);
      totalChars += line.length;
    }

    if (truncatedInSheet) {
      parts.push(`[... contenido restante de hoja "${sheetName}" omitido por tamaño ...]\n`);
      preWarnings.push({
        category: 'Legibilidad o formato del documento',
        aspect: `Hojas o filas extensas en Excel ("${sheetName}")`,
        reason:
          'El libro Excel excede el límite de caracteres procesables en una sola pasada y se recortaron filas finales.',
        recommendedAction:
          'Revise manualmente las filas finales de la hoja o divida el anexo por secciones si faltan campos.',
      });
    }
  }

  if (parts.length === 0) {
    preWarnings.push({
      category: 'Legibilidad o formato del documento',
      aspect: 'Libro Excel sin celdas legibles',
      reason: 'No se encontraron hojas con celdas de texto visibles en el archivo Excel.',
      recommendedAction:
        'Verifique que el archivo no contenga únicamente imágenes incrustadas o esté protegido con contraseña.',
    });
  }

  return { text: parts.join('\n'), preWarnings };
}

async function extractDocxStructuredText(buffer: Buffer): Promise<{
  text: string;
  preWarnings: UninterpretedAnnexItem[];
}> {
  const preWarnings: UninterpretedAnnexItem[] = [];
  const htmlResult = await mammoth.convertToHtml({ buffer });
  let text = htmlToStructuredText(htmlResult.value || '');

  if (text.length < 40) {
    const rawResult = await mammoth.extractRawText({ buffer });
    text = (rawResult.value || '').trim();
  }

  if (htmlResult.messages && htmlResult.messages.length > 0) {
    const notable = htmlResult.messages
      .map((m) => m.message)
      .filter((msg) => !/unrecognised paragraph style/i.test(msg))
      .slice(0, 5);
    if (notable.length > 0) {
      preWarnings.push({
        category: 'Legibilidad o formato del documento',
        aspect: 'Elementos incrustados o estilos especiales en Word (.docx)',
        reason: `Durante la lectura del documento Word se reportaron advertencias de conversión: ${notable.join(
          '; '
        )}.`,
        recommendedAction:
          'Verifique si el documento contenía capturas de pantalla o diagramas incrustados dentro del .docx; de ser así, adjúntelos como imagen o PDF.',
      });
    }
  }

  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS) + '\n[... documento Word truncado por longitud ...]';
    preWarnings.push({
      category: 'Legibilidad o formato del documento',
      aspect: 'Extensión total del documento Word (.docx)',
      reason: 'El texto extraído superó el límite por solicitud y fue recortado al final.',
      recommendedAction:
        'Confirme si existen anexos técnicos al final del documento que requieran carga individual.',
    });
  }

  return { text, preWarnings };
}

function extractLegacyDocBestEffort(buffer: Buffer): {
  text: string;
  preWarnings: UninterpretedAnnexItem[];
} {
  const preWarnings: UninterpretedAnnexItem[] = [
    {
      category: 'Legibilidad o formato del documento',
      aspect: 'Formato Word binario heredado (.doc)',
      reason:
        'El formato binario .doc anterior a 2007 no preserva de forma determinística bordes de tablas complejas ni objetos incrustados OLE.',
      recommendedAction:
        'Verifique la estructura sugerida y, para fidelidad completa en tablas regulatorias, guarde o exporte el anexo como .docx o .pdf.',
    },
  ];

  // Extract UTF-16LE readable segments + ASCII printable sequences
  const utf16Text = buffer
    .toString('utf16le')
    .replace(/[^\p{L}\p{N}\p{P}\p{Zs}\n\r\t|;.,:/()-]/gu, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  const asciiText = buffer
    .toString('latin1')
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  const segments: string[] = [];
  if (utf16Text.length > 80) {
    segments.push('--- TEXTO UTF-16 EXTRAÍDO ---\n' + utf16Text.slice(0, 45000));
  }
  if (asciiText.length > 80) {
    segments.push('--- TEXTO LATIN1 EXTRAÍDO ---\n' + asciiText.slice(0, 45000));
  }

  return {
    text: segments.join('\n\n').slice(0, MAX_TEXT_CHARS),
    preWarnings,
  };
}

const ANNEX_INTERPRETATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    confidenceLevel: { type: Type.STRING, enum: ['Alta', 'Media', 'Baja'] },
    detectedDocumentMeta: {
      type: Type.OBJECT,
      properties: {
        documentTitle: { type: Type.STRING },
        normativeReference: { type: Type.STRING },
        documentVersion: { type: Type.STRING },
        publicationDate: { type: Type.STRING },
        country: { type: Type.STRING },
        regulatorShortOrName: { type: Type.STRING },
        formatCode: { type: Type.STRING },
        formatName: { type: Type.STRING },
        periodicity: { type: Type.STRING },
        reportingModality: {
          type: Type.STRING,
          enum: ['Periódico', 'Por evento', 'No especificado'],
        },
        applicableEntityTypes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: [
        'documentTitle',
        'normativeReference',
        'documentVersion',
        'publicationDate',
        'country',
        'regulatorShortOrName',
        'formatCode',
        'formatName',
        'periodicity',
        'reportingModality',
        'applicableEntityTypes',
      ],
    },
    suggestedOutputConfig: {
      type: Type.OBJECT,
      properties: {
        outputName: { type: Type.STRING },
        outputCode: { type: Type.STRING },
        description: { type: Type.STRING },
        recommendedFamily: {
          type: Type.STRING,
          enum: ['CSV', 'TXT', 'XML', 'AVRO', 'XBRL', 'PDF', 'XLSX'],
        },
        encoding: {
          type: Type.STRING,
          enum: ['UTF-8', 'UTF-8 con BOM', 'ISO-8859-1', 'ASCII', 'Binario'],
        },
        fileNamePattern: { type: Type.STRING },
        delimiter: {
          type: Type.STRING,
          enum: [';', ',', '|', '\t', 'Ancho fijo', 'N/A'],
        },
        decimalSeparator: { type: Type.STRING, enum: [',', '.'] },
        includeHeader: { type: Type.BOOLEAN },
        includeFooter: { type: Type.BOOLEAN },
        includeControlTotals: { type: Type.BOOLEAN },
        emptyDatasetPolicy: {
          type: Type.STRING,
          enum: ['Omitir archivo', 'Producir vacío válido', 'Bloquear generación'],
        },
        xmlRootElement: { type: Type.STRING },
        xmlNamespace: { type: Type.STRING },
        hasHeaderRecord: { type: Type.BOOLEAN },
        hasFooterControlRecord: { type: Type.BOOLEAN },
      },
      required: [
        'outputName',
        'outputCode',
        'description',
        'recommendedFamily',
        'encoding',
        'fileNamePattern',
        'delimiter',
        'decimalSeparator',
        'includeHeader',
        'includeFooter',
        'includeControlTotals',
        'emptyDatasetPolicy',
        'xmlRootElement',
        'xmlNamespace',
        'hasHeaderRecord',
        'hasFooterControlRecord',
      ],
    },
    suggestedFields: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          technicalName: { type: Type.STRING },
          label: { type: Type.STRING },
          description: { type: Type.STRING },
          recordSection: {
            type: Type.STRING,
            enum: ['Cabecera', 'Detalle', 'Cierre / Totales', 'Nodo raíz / Hecho'],
          },
          dataType: {
            type: Type.STRING,
            enum: [
              'Texto',
              'Entero',
              'Decimal',
              'Fecha',
              'Booleano',
              'Catálogo',
              'Registro / Grupo',
            ],
          },
          length: { type: Type.NUMBER },
          precision: { type: Type.NUMBER },
          scale: { type: Type.NUMBER },
          startPosition: { type: Type.NUMBER },
          formatMask: { type: Type.STRING },
          paddingChar: { type: Type.STRING, enum: [' ', '0', 'Ninguno'] },
          alignment: { type: Type.STRING, enum: ['Izquierda', 'Derecha'] },
          required: { type: Type.BOOLEAN },
          defaultValue: { type: Type.STRING },
          evidenceLevel: {
            type: Type.STRING,
            enum: ['Explícito', 'Inferido', 'Contradictorio', 'Pendiente'],
          },
          documentLocation: { type: Type.STRING },
          evidenceNote: { type: Type.STRING },
        },
        required: [
          'technicalName',
          'label',
          'description',
          'recordSection',
          'dataType',
          'length',
          'precision',
          'scale',
          'startPosition',
          'formatMask',
          'paddingChar',
          'alignment',
          'required',
          'defaultValue',
          'evidenceLevel',
          'documentLocation',
          'evidenceNote',
        ],
      },
    },
    suggestedValidations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          layer: {
            type: Type.STRING,
            enum: [
              'Diseño y estructura',
              'Mapeo y tipos',
              'Datos del formato (DAQUE)',
              'Representación y archivo',
              'Coherencia de conjunto',
              'Precondición de entrega',
            ],
          },
          targetFieldTechnicalName: { type: Type.STRING },
          conditionExpression: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Bloqueante', 'Advertencia'] },
          diagnosticMessage: { type: Type.STRING },
          evidenceLevel: {
            type: Type.STRING,
            enum: ['Explícito', 'Inferido', 'Contradictorio', 'Pendiente'],
          },
          documentLocation: { type: Type.STRING },
          evidenceNote: { type: Type.STRING },
        },
        required: [
          'name',
          'layer',
          'targetFieldTechnicalName',
          'conditionExpression',
          'severity',
          'diagnosticMessage',
          'evidenceLevel',
          'documentLocation',
          'evidenceNote',
        ],
      },
    },
    deliveryRequirements: {
      type: Type.OBJECT,
      properties: {
        isMultiFile: { type: Type.BOOLEAN },
        packageFiles: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              role: {
                type: Type.STRING,
                enum: [
                  'Principal',
                  'Detalle',
                  'Anexo',
                  'Control / Resumen',
                  'Evidencia interna',
                ],
              },
              cardinality: {
                type: Type.STRING,
                enum: [
                  '1..1 (Obligatorio)',
                  '0..1 (Opcional)',
                  '1..N (Segmentable)',
                ],
              },
              fileNamePattern: { type: Type.STRING },
              description: { type: Type.STRING },
              includeInRegulatoryDelivery: { type: Type.BOOLEAN },
              evidenceNote: { type: Type.STRING },
            },
            required: [
              'role',
              'cardinality',
              'fileNamePattern',
              'description',
              'includeInRegulatoryDelivery',
              'evidenceNote',
            ],
          },
        },
        packaging: {
          type: Type.STRING,
          enum: ['Sin empaquetar', 'ZIP', 'GZIP'],
        },
        maxPackageSizeMb: { type: Type.NUMBER },
        digitalSignatureRequired: { type: Type.BOOLEAN },
        digitalSignatureStandard: { type: Type.STRING },
        encryptionRequired: { type: Type.BOOLEAN },
        encryptionPolicy: {
          type: Type.STRING,
          enum: [
            'Sin cifrado adicional (TLS canal)',
            'PGP / KMS institucional',
            'Firma XAdES / CMS',
          ],
        },
        encryptionDetail: { type: Type.STRING },
        transmissionChannel: { type: Type.STRING },
        namingConventionNotes: { type: Type.STRING },
        particularRestrictions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        evidenceLevel: {
          type: Type.STRING,
          enum: ['Explícito', 'Inferido', 'Contradictorio', 'Pendiente'],
        },
        documentLocation: { type: Type.STRING },
        evidenceNote: { type: Type.STRING },
      },
      required: [
        'isMultiFile',
        'packageFiles',
        'packaging',
        'maxPackageSizeMb',
        'digitalSignatureRequired',
        'digitalSignatureStandard',
        'encryptionRequired',
        'encryptionPolicy',
        'encryptionDetail',
        'transmissionChannel',
        'namingConventionNotes',
        'particularRestrictions',
        'evidenceLevel',
        'documentLocation',
        'evidenceNote',
      ],
    },
    uninterpretedItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: [
              'Identificación y país',
              'Tipo de archivo y codificación',
              'Campos y longitudes',
              'Tipos de dato y máscaras',
              'Validaciones y reglas DAQUE',
              'Transmisión y nomenclatura',
              'Legibilidad o formato del documento',
            ],
          },
          aspect: { type: Type.STRING },
          reason: { type: Type.STRING },
          recommendedAction: { type: Type.STRING },
        },
        required: ['category', 'aspect', 'reason', 'recommendedAction'],
      },
    },
  },
  required: [
    'summary',
    'confidenceLevel',
    'detectedDocumentMeta',
    'suggestedOutputConfig',
    'suggestedFields',
    'suggestedValidations',
    'deliveryRequirements',
    'uninterpretedItems',
  ],
};

function buildSystemPrompt(fileName: string, userNotes?: string): string {
  return `Eres TOTALiA®, el motor inteligente de arquitectura regulatoria de TÓTAL REPORT®.
Tu misión es analizar un anexo normativo regulatorio real o técnico cargado por el usuario (archivo "${fileName}") y proponer la estructura completa de la salida de datos junto con sus parámetros técnicos, validaciones, condiciones de entrega y mapeo conceptual, en español técnico preciso.

REGLAS ESTRICTAS DE VERACIDAD Y TRANSPARENCIA (CERO INVENCIÓN):
1. Extrae únicamente lo que esté explícitamente documentado o claramente deducible en el documento adjunto. NUNCA inventes campos, reglas, canales, empaquetados, firmas, cifrados ni referencias de páginas o numerales inexistentes.
2. Si un aspecto NO aparece en el documento, está borroso/cortado, resulta ambiguo o depende de una tabla anexa no incluida (por ejemplo: codificación exacta, delimitador, longitud de un campo, formato de fecha, separador decimal, reglas de cuadre/totales, empaquetado, firma digital, cifrado, canal de transmisión, nomenclatura oficial de archivo, o tipos de entidad obligados), **DEBES reportarlo explícitamente en el arreglo "uninterpretedItems"** indicando:
   - category (categoría exacta del aspecto)
   - aspect (nombre corto de lo que faltó o no se pudo interpretar)
   - reason (explicación clara de por qué no pudo interpretarse desde el documento)
   - recommendedAction (qué debe verificar o diligenciar manualmente el usuario).
3. Clasificación de evidencia ("evidenceLevel") y trazabilidad ("documentLocation" y "evidenceNote") para CADA campo, validación y condición de entrega:
   - "Explícito": el requisito aparece expresamente indicado en el documento adjunto.
   - "Inferido": se deduce técnicamente a partir del contexto o ejemplos, pero requiere confirmación humana.
   - "Contradictorio": dos secciones del documento expresan valores o reglas incompatibles entre sí.
   - "Pendiente": se menciona el concepto pero falta definición exacta en el documento.
   - En "documentLocation" indica únicamente la ubicación verificable en el documento (ej. "Página 3, Tabla 2, fila 4", "Numeral 4.2", "Hoja Estructura, fila 8") o "No especificada en el documento" si no hay referencia identificable.
   - En "evidenceNote" resume el sustento exacto o por qué se clasificó como inferido/contradictorio/pendiente.
4. Para "deliveryRequirements" (solo documenta lo que figure en el anexo):
   - Detecta si la entrega exige múltiples archivos ("isMultiFile": true) y lista cada archivo en "packageFiles" con su rol ("Principal", "Detalle", "Anexo", "Control / Resumen" o "Evidencia interna"), cardinalidad, patrón de nombre y descripción. Si es un solo archivo, deja "isMultiFile": false y "packageFiles": [].
   - Detecta empaquetado ("Sin empaquetar", "ZIP", "GZIP") y tamaño máximo en MB ("maxPackageSizeMb": 0 si no se menciona).
   - Detecta exigencia de firma digital ("digitalSignatureRequired", "digitalSignatureStandard") y cifrado ("encryptionRequired", "encryptionPolicy", "encryptionDetail").
   - Detecta canal de transmisión ("transmissionChannel", ej. SFTP, Portal Web, API REST, WebService; cadena vacía "" si no se menciona), convenciones de nombrado ("namingConventionNotes") y restricciones particulares ("particularRestrictions").
   - Si el documento NO menciona condiciones de empaquetado, firma, cifrado o transmisión, deja los valores neutros ("Sin empaquetar", false, "", []) y repórtalo en "uninterpretedItems" bajo "Transmisión y nomenclatura".
5. Para "recommendedFamily":
   - Usa "TXT" si es archivo plano posicional de ancho fijo o multirregistro.
   - Usa "CSV" si es archivo plano delimitado por ';', ',', '|' o tabulador.
   - Usa "XML" si especifica XML/XSD/SOAP.
   - Usa "XBRL" si especifica taxonomía XBRL / iXBRL.
   - Usa "AVRO" si especifica Apache Avro / OCF.
   - Usa "XLSX" si exige libro Excel / proforma tabular.
   - Usa "PDF" si exige documento paginado PDF / PDF-A.
6. Para "fileNamePattern", usa variables válidas de TÓTAL REPORT® cuando corresponda (ej. "{entidad}_{formato}_{periodo}_v{version}.{ext}" o el patrón oficial mencionado en el anexo).
7. Para campos decimales en TXT/CSV, asigna precision y scale adecuados (ej. 18 y 2); para campos no decimales pon precision: 0 y scale: 0. Para campos TXT posicionales calcula startPosition consecutivo empezando en 1 cuando esté disponible (o 0 si no es ancho fijo).
8. Para "technicalName", usa snake_case sin tildes ni caracteres especiales.
9. En "detectedDocumentMeta", extrae "documentVersion" (ej. "v1.0", "Circular 015-2026") y "publicationDate" (YYYY-MM-DD si aparece o "" si no figura).
${userNotes && userNotes.trim() ? `\nNOTAS ADICIONALES DEL USUARIO:\n${userNotes.trim()}\n` : ''}
Devuelve ÚNICAMENTE el objeto JSON conforme al schema.`;
}

export async function interpretNormativeAnnex(
  payload: InterpretAnnexRequestPayload,
  options: InterpretAnnexOptions = {}
): Promise<NormativeAnnexInterpretation> {
  const {
    signal,
    timeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
    maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
    sleepFn = sleepWithAbort,
    randomFn = Math.random,
    generateContentFn,
  } = options;

  if (signal?.aborted) {
    throw new TotaliaAnnexError({
      statusCode: 499,
      code: 'REQUEST_CANCELLED',
      message: 'La interpretación documental con TOTALiA® fue cancelada antes de iniciar.',
      retryable: false,
      attempts: 0,
    });
  }

  const cleanName = (payload.fileName || '').trim();
  const cleanBase64 = (payload.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanName || !cleanBase64) {
    throw new TotaliaAnnexError({
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: 'Debe adjuntar un archivo válido con su contenido.',
      retryable: false,
      attempts: 0,
    });
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  const validation = classifyUploadFile(cleanName, payload.mimeType || '', buffer.length);
  if (!validation.ok) {
    throw new TotaliaAnnexError({
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: validation.error,
      retryable: false,
      attempts: 0,
    });
  }

  let defaultGenerateFn = generateContentFn;
  if (!defaultGenerateFn) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new TotaliaAnnexError({
        statusCode: 503,
        code: 'SERVICE_NOT_CONFIGURED',
        message:
          'Servicio TOTALiA® no disponible: falta configurar GEMINI_API_KEY en el entorno del servidor.',
        retryable: false,
        attempts: 0,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    defaultGenerateFn = async ({ parts: reqParts }) => {
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: reqParts }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: ANNEX_INTERPRETATION_SCHEMA,
        },
      });
      return { text: resp.text };
    };
  }

  const preWarnings: UninterpretedAnnexItem[] = [];
  const promptText = buildSystemPrompt(cleanName, payload.userNotes);

  // Build multimodal or extracted-text contents depending on upload type
  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [{ text: promptText }];

  if (validation.kind === 'pdf' || validation.kind === 'image') {
    parts.push({
      inlineData: {
        data: cleanBase64,
        mimeType: validation.normalizedMimeType,
      },
    });
  } else if (validation.kind === 'excel') {
    const extracted = extractExcelStructuredText(buffer);
    preWarnings.push(...extracted.preWarnings);
    parts.push({
      text: `CONTENIDO EXTRAÍDO DEL ARCHIVO EXCEL ("${cleanName}"):\n\n${extracted.text}`,
    });
  } else if (validation.kind === 'word_docx') {
    const extracted = await extractDocxStructuredText(buffer);
    preWarnings.push(...extracted.preWarnings);
    parts.push({
      text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO WORD (.docx "${cleanName}"):\n\n${extracted.text}`,
    });
  } else if (validation.kind === 'word_doc') {
    const extracted = extractLegacyDocBestEffort(buffer);
    preWarnings.push(...extracted.preWarnings);
    parts.push({
      text: `CONTENIDO EXTRAÍDO EN MODO COMPATIBILIDAD DE ARCHIVO WORD HEREDADO (.doc "${cleanName}"):\n\n${
        extracted.text ||
        '[No fue posible extraer texto legible suficiente del binario .doc.]'
      }`,
    });
  }

  const boundedMaxRetries = Math.max(0, Math.min(4, maxRetries));
  let attempt = 0;
  let response: { text?: string | null } | null = null;

  while (attempt <= boundedMaxRetries) {
    if (signal?.aborted) {
      throw new TotaliaAnnexError({
        statusCode: 499,
        code: 'REQUEST_CANCELLED',
        message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
        retryable: false,
        attempts: attempt,
      });
    }

    attempt += 1;
    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let didTimeout = false;

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          didTimeout = true;
          attemptController.abort();
          reject(
            new TotaliaAnnexError({
              statusCode: 504,
              code: 'UPSTREAM_TIMEOUT',
              message: `El motor de interpretación TOTALiA® superó el tiempo máximo de espera (${Math.round(
                timeoutMs / 1000
              )} s) en el intento ${attempt}.`,
              retryable: true,
              attempts: attempt,
            })
          );
        }, timeoutMs);
      });

      const abortPromise = new Promise<never>((_resolve, reject) => {
        if (signal?.aborted) {
          reject(
            new TotaliaAnnexError({
              statusCode: 499,
              code: 'REQUEST_CANCELLED',
              message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
              retryable: false,
              attempts: attempt,
            })
          );
          return;
        }
        signal?.addEventListener(
          'abort',
          () => {
            reject(
              new TotaliaAnnexError({
                statusCode: 499,
                code: 'REQUEST_CANCELLED',
                message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
                retryable: false,
                attempts: attempt,
              })
            );
          },
          { once: true }
        );
      });

      response = await Promise.race([
        defaultGenerateFn({ parts, signal: attemptController.signal }),
        timeoutPromise,
        abortPromise,
      ]);
      break;
    } catch (err) {
      if (signal?.aborted) {
        throw new TotaliaAnnexError({
          statusCode: 499,
          code: 'REQUEST_CANCELLED',
          message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
          retryable: false,
          attempts: attempt,
        });
      }

      const upstreamStatus = extractUpstreamStatus(err);
      const retryAfterSec = extractRetryAfterSeconds(err);
      const isTransientStatus = upstreamStatus === 429 || upstreamStatus === 503;
      const isTimeoutErr =
        didTimeout ||
        upstreamStatus === 504 ||
        (err instanceof TotaliaAnnexError && err.code === 'UPSTREAM_TIMEOUT');
      const canRetry =
        attempt <= boundedMaxRetries &&
        (isTransientStatus || isTimeoutErr || isTransientNetworkError(err));

      if (canRetry) {
        const expDelay = Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, attempt - 1));
        const jitterMs = Math.round(Math.max(0, Math.min(1, randomFn())) * Math.min(400, expDelay * 0.4));
        const hintedDelayMs =
          retryAfterSec !== undefined ? Math.min(maxBackoffMs, retryAfterSec * 1000) : 0;
        const delayMs = Math.max(expDelay + jitterMs, hintedDelayMs);
        await sleepFn(delayMs, signal);
        continue;
      }

      if (err instanceof TotaliaAnnexError) {
        err.attempts = attempt;
        throw err;
      }

      if (upstreamStatus === 429) {
        throw new TotaliaAnnexError({
          statusCode: 429,
          code: 'RATE_LIMITED',
          message:
            'El servicio de interpretación TOTALiA® alcanzó temporalmente su límite de solicitudes (HTTP 429). Espere unos segundos e intente nuevamente.',
          retryable: true,
          retryAfterSeconds: retryAfterSec ?? 15,
          attempts: attempt,
        });
      }

      if (upstreamStatus === 503 || isTransientNetworkError(err)) {
        throw new TotaliaAnnexError({
          statusCode: 503,
          code: 'SERVICE_UNAVAILABLE',
          message:
            'El servicio de interpretación TOTALiA® presenta indisponibilidad temporal (HTTP 503) tras agotar los reintentos controlados. Intente nuevamente en unos momentos.',
          retryable: true,
          retryAfterSeconds: retryAfterSec ?? 10,
          attempts: attempt,
        });
      }

      if (upstreamStatus === 401 || upstreamStatus === 403) {
        throw new TotaliaAnnexError({
          statusCode: 502,
          code: 'UPSTREAM_AUTH_ERROR',
          message:
            'Error de autenticación o permisos con el motor de interpretación configurado en el servidor.',
          retryable: false,
          attempts: attempt,
        });
      }

      if (upstreamStatus === 400) {
        throw new TotaliaAnnexError({
          statusCode: 400,
          code: 'INVALID_INPUT',
          message:
            'El documento adjunto no pudo ser procesado por el motor de interpretación (estructura o formato no aceptado).',
          retryable: false,
          attempts: attempt,
        });
      }

      throw new TotaliaAnnexError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message:
          'Ocurrió un error inesperado al consultar el motor de interpretación TOTALiA®. Intente nuevamente o verifique el archivo adjunto.',
        retryable: false,
        attempts: attempt,
      });
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      signal?.removeEventListener('abort', onParentAbort);
    }
  }

  const rawJson = response?.text;
  if (!rawJson || typeof rawJson !== 'string') {
    throw new TotaliaAnnexError({
      statusCode: 502,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'TOTALiA® devolvió una respuesta vacía sin estructura JSON interpretable.',
      retryable: false,
      attempts: attempt,
    });
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    throw new TotaliaAnnexError({
      statusCode: 502,
      code: 'SCHEMA_VALIDATION_FAILED',
      message:
        'La respuesta devuelta por TOTALiA® no es JSON válido y fue rechazada antes de aplicarse.',
      retryable: false,
      attempts: attempt,
    });
  }

  const schemaCheck = validateAnnexInterpretationPayload(parsedRaw);
  if (!schemaCheck.valid) {
    throw new TotaliaAnnexError({
      statusCode: 502,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: `La respuesta de TOTALiA® no cumplió el esquema estructurado esperado (${schemaCheck.errors[0]}).`,
      retryable: false,
      attempts: attempt,
      details: schemaCheck.errors.slice(0, 5),
    });
  }

  const parsed = parsedRaw as Omit<
    NormativeAnnexInterpretation,
    'sourceFileName' | 'sourceKind'
  >;

  // Merge deterministic extraction warnings + model uninterpreted items without duplicating identical aspects
  const combinedUninterpreted: UninterpretedAnnexItem[] = [...preWarnings];
  for (const item of parsed.uninterpretedItems || []) {
    const alreadyExists = combinedUninterpreted.some(
      (u) => u.aspect.toLowerCase() === (item.aspect || '').toLowerCase()
    );
    if (!alreadyExists) {
      combinedUninterpreted.push(item);
    }
  }

  // Full 256-bit cryptographic SHA-256 (64 lowercase hex chars) over exact uploaded file bytes
  const sourceSha256 = `sha256:${createHash('sha256').update(buffer).digest('hex')}`;

  return {
    sourceFileName: cleanName,
    sourceKind: validation.kind,
    sourceSha256,
    summary: parsed.summary || 'Análisis documental completado.',
    confidenceLevel: parsed.confidenceLevel || 'Media',
    detectedDocumentMeta: {
      documentTitle: parsed.detectedDocumentMeta?.documentTitle || cleanName,
      normativeReference: parsed.detectedDocumentMeta?.normativeReference || '',
      documentVersion: parsed.detectedDocumentMeta?.documentVersion || '',
      publicationDate: parsed.detectedDocumentMeta?.publicationDate || '',
      country: parsed.detectedDocumentMeta?.country || '',
      regulatorShortOrName: parsed.detectedDocumentMeta?.regulatorShortOrName || '',
      formatCode: parsed.detectedDocumentMeta?.formatCode || '',
      formatName: parsed.detectedDocumentMeta?.formatName || '',
      periodicity: parsed.detectedDocumentMeta?.periodicity || 'No especificado',
      reportingModality:
        parsed.detectedDocumentMeta?.reportingModality || 'No especificado',
      applicableEntityTypes:
        parsed.detectedDocumentMeta?.applicableEntityTypes || [],
    },
    suggestedOutputConfig: parsed.suggestedOutputConfig,
    suggestedFields: parsed.suggestedFields || [],
    suggestedValidations: parsed.suggestedValidations || [],
    deliveryRequirements: parsed.deliveryRequirements
      ? {
          isMultiFile: Boolean(parsed.deliveryRequirements.isMultiFile),
          packageFiles: Array.isArray(parsed.deliveryRequirements.packageFiles)
            ? parsed.deliveryRequirements.packageFiles
            : [],
          packaging: parsed.deliveryRequirements.packaging || 'Sin empaquetar',
          maxPackageSizeMb: Number(parsed.deliveryRequirements.maxPackageSizeMb || 0),
          digitalSignatureRequired: Boolean(
            parsed.deliveryRequirements.digitalSignatureRequired
          ),
          digitalSignatureStandard:
            parsed.deliveryRequirements.digitalSignatureStandard || '',
          encryptionRequired: Boolean(parsed.deliveryRequirements.encryptionRequired),
          encryptionPolicy:
            parsed.deliveryRequirements.encryptionPolicy ||
            'Sin cifrado adicional (TLS canal)',
          encryptionDetail: parsed.deliveryRequirements.encryptionDetail || '',
          transmissionChannel: parsed.deliveryRequirements.transmissionChannel || '',
          namingConventionNotes:
            parsed.deliveryRequirements.namingConventionNotes || '',
          particularRestrictions: Array.isArray(
            parsed.deliveryRequirements.particularRestrictions
          )
            ? parsed.deliveryRequirements.particularRestrictions
            : [],
          evidenceLevel: parsed.deliveryRequirements.evidenceLevel || 'Pendiente',
          documentLocation: parsed.deliveryRequirements.documentLocation || '',
          evidenceNote: parsed.deliveryRequirements.evidenceNote || '',
        }
      : undefined,
    uninterpretedItems: combinedUninterpreted,
  };
}
