import { createHash } from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import {
  validateAnnexInterpretationPayload,
  type AnnexPackageDocumentRole,
  type AnnexSourceDocumentSummary,
  type AnnexUploadKind,
  type NormativeAnnexInterpretation,
  type UninterpretedAnnexItem,
} from '../src/domain/annexInterpreterTypes.ts';
import {
  evaluateAnnexSufficiency,
  MAX_PACKAGE_DOCUMENTS,
  MAX_PACKAGE_TOTAL_BYTES,
  MIN_WRITTEN_ONLY_CHARS,
} from '../src/domain/annexSufficiency.ts';
import {
  buildModelFallbackChain,
  type TotaliaAnalysisPhase,
} from '../src/domain/totaliaProgress.ts';
import {
  computeDocumentTextBudgets,
  reconcileAnnexOutputCoherence,
} from '../src/domain/annexCoherence.ts';

export interface ComplementaryDocumentPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
  label?: string;
}

export interface ImportAnnexDocumentPayload {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  buffer?: Buffer;
  role?: AnnexPackageDocumentRole;
  label?: string;
}

export interface InterpretAnnexRequestPayload {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  userNotes?: string;
  complementaryDocument?: ComplementaryDocumentPayload;
  documents?: ImportAnnexDocumentPayload[];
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

export interface TotaliaProgressCallbackEvent {
  phase: TotaliaAnalysisPhase;
  percent: number;
  label: string;
  detail?: string;
  attempt?: number;
  maxAttempts?: number;
  modelLabel?: string;
}

export interface InterpretAnnexOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  onProgress?: (event: TotaliaProgressCallbackEvent) => void;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  randomFn?: () => number;
  generateContentFn?: (params: {
    parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }>;
    signal?: AbortSignal;
    attempt?: number;
    model?: string;
    thinkingLevel?: 'low' | 'medium';
  }) => Promise<{ text?: string | null }>;
}

const DEFAULT_ATTEMPT_TIMEOUT_MS = 90_000;
const DEFAULT_MAX_RETRIES = 3; // Up to 4 attempts across primary + high-availability fallback model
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
  if (
    ext === '.txt' ||
    ext === '.csv' ||
    ext === '.xml' ||
    ext === '.xsd' ||
    ext === '.json' ||
    ext === '.md' ||
    mimeType.startsWith('text/') ||
    mimeType === 'application/xml' ||
    mimeType === 'application/json'
  ) {
    const txtMime =
      ext === '.csv'
        ? 'text/csv'
        : ext === '.xml' || ext === '.xsd'
        ? 'application/xml'
        : ext === '.json'
        ? 'application/json'
        : 'text/plain';
    return { ok: true, kind: 'text_spec', normalizedMimeType: txtMime };
  }

  return {
    ok: false,
    error:
      'Formato no soportado. Cargue PDF (.pdf), Word (.docx / .doc), Excel (.xlsx / .xls), texto técnico (.txt, .csv, .xml, .xsd, .json, .md) o imagen (.png, .jpg, .webp).',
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
    suggestedSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          recordSection: {
            type: Type.STRING,
            enum: ['Cabecera', 'Detalle', 'Cierre / Totales', 'Nodo raíz / Hecho'],
          },
          recordTypeCode: { type: Type.STRING },
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          evidenceLevel: {
            type: Type.STRING,
            enum: ['Explícito', 'Inferido', 'Contradictorio', 'Pendiente'],
          },
          documentLocation: { type: Type.STRING },
        },
        required: [
          'recordSection',
          'recordTypeCode',
          'name',
          'description',
          'evidenceLevel',
          'documentLocation',
        ],
      },
    },
    suggestedFields: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          normativeOrder: { type: Type.NUMBER },
          technicalName: { type: Type.STRING },
          label: { type: Type.STRING },
          description: { type: Type.STRING },
          recordSection: {
            type: Type.STRING,
            enum: ['Cabecera', 'Detalle', 'Cierre / Totales', 'Nodo raíz / Hecho'],
          },
          recordTypeCode: { type: Type.STRING },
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
          endPosition: { type: Type.NUMBER },
          formatMask: { type: Type.STRING },
          allowedValues: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          allowedValuesNote: { type: Type.STRING },
          paddingChar: { type: Type.STRING, enum: [' ', '0', 'Ninguno'] },
          alignment: { type: Type.STRING, enum: ['Izquierda', 'Derecha'] },
          required: { type: Type.BOOLEAN },
          requiredSpecified: { type: Type.BOOLEAN },
          defaultValue: { type: Type.STRING },
          evidenceLevel: {
            type: Type.STRING,
            enum: ['Explícito', 'Inferido', 'Contradictorio', 'Pendiente'],
          },
          documentLocation: { type: Type.STRING },
          evidenceNote: { type: Type.STRING },
          pendingAttributes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          normativeProtected: { type: Type.BOOLEAN },
          normativeProtectionReason: { type: Type.STRING },
          sourceOrigin: {
            type: Type.STRING,
            enum: [
              'Anexo oficial',
              'Análisis interno complementario',
              'Ambos (coincidente)',
              'En conflicto (Oficial vs. Interno)',
            ],
          },
        },
        required: [
          'normativeOrder',
          'technicalName',
          'label',
          'description',
          'recordSection',
          'recordTypeCode',
          'dataType',
          'length',
          'precision',
          'scale',
          'startPosition',
          'endPosition',
          'formatMask',
          'allowedValues',
          'allowedValuesNote',
          'paddingChar',
          'alignment',
          'required',
          'requiredSpecified',
          'defaultValue',
          'evidenceLevel',
          'documentLocation',
          'evidenceNote',
          'pendingAttributes',
          'normativeProtected',
          'normativeProtectionReason',
          'sourceOrigin',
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
          normativeProtected: { type: Type.BOOLEAN },
          normativeProtectionReason: { type: Type.STRING },
          sourceOrigin: {
            type: Type.STRING,
            enum: [
              'Anexo oficial',
              'Análisis interno complementario',
              'Ambos (coincidente)',
              'En conflicto (Oficial vs. Interno)',
            ],
          },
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
          'normativeProtected',
          'normativeProtectionReason',
          'sourceOrigin',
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
    documentaryContradictions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          elementType: {
            type: Type.STRING,
            enum: ['Campo', 'Validación', 'Estructura', 'Entrega', 'Metadato'],
          },
          elementKey: { type: Type.STRING },
          attribute: { type: Type.STRING },
          officialAnnexValue: { type: Type.STRING },
          internalAnalysisValue: { type: Type.STRING },
          officialLocation: { type: Type.STRING },
          internalLocation: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Alta', 'Media'] },
          resolutionGuidance: { type: Type.STRING },
        },
        required: [
          'elementType',
          'elementKey',
          'attribute',
          'officialAnnexValue',
          'internalAnalysisValue',
          'officialLocation',
          'internalLocation',
          'severity',
          'resolutionGuidance',
        ],
      },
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
    sufficiencyAssessment: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          enum: ['Suficiente', 'Parcial', 'Insuficiente'],
        },
        formatRationale: { type: Type.STRING },
        coherenceSummary: { type: Type.STRING },
        foundItems: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              area: { type: Type.STRING },
              detail: { type: Type.STRING },
              sourceRef: { type: Type.STRING },
            },
            required: ['area', 'detail'],
          },
        },
        missingRequirements: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              area: { type: Type.STRING },
              detail: { type: Type.STRING },
              impact: { type: Type.STRING, enum: ['Bloqueante', 'Recomendado'] },
              suggestedInput: { type: Type.STRING },
            },
            required: ['area', 'detail', 'impact', 'suggestedInput'],
          },
        },
      },
      required: [
        'status',
        'formatRationale',
        'coherenceSummary',
        'foundItems',
        'missingRequirements',
      ],
    },
  },
  required: [
    'summary',
    'confidenceLevel',
    'detectedDocumentMeta',
    'suggestedOutputConfig',
    'suggestedSections',
    'suggestedFields',
    'suggestedValidations',
    'deliveryRequirements',
    'documentaryContradictions',
    'uninterpretedItems',
    'sufficiencyAssessment',
  ],
};

interface PreparedDocument {
  fileName: string;
  role: AnnexPackageDocumentRole;
  kind: AnnexUploadKind;
  normalizedMimeType: string;
  cleanBase64: string;
  buffer: Buffer;
  sha256: string;
  sizeBytes: number;
}

function normalizeDocRole(
  rawRole: string | undefined,
  fallback: AnnexPackageDocumentRole
): AnnexPackageDocumentRole {
  const valid: AnnexPackageDocumentRole[] = [
    'Anexo normativo oficial',
    'Documento técnico / especificación',
    'Análisis regulatorio interno',
    'Circular / instructivo',
    'Plantilla / archivo de ejemplo',
  ];
  if (rawRole && valid.includes(rawRole as AnnexPackageDocumentRole)) {
    return rawRole as AnnexPackageDocumentRole;
  }
  return fallback;
}

function buildSystemPrompt(params: {
  documents: Array<{ fileName: string; role: AnnexPackageDocumentRole }>;
  userNotes?: string;
  isClassicScenarioB: boolean;
  primaryFileName: string;
  complementaryFileName?: string;
}): string {
  const {
    documents,
    userNotes,
    isClassicScenarioB,
    primaryFileName,
    complementaryFileName,
  } = params;

  const hasMultipleDocs = documents.length > 1;
  const isWrittenOnly = documents.length === 0;

  const sourceListDesc = isWrittenOnly
    ? 'especificaciones escritas proporcionadas directamente por el usuario (sin archivos adjuntos)'
    : documents.map((d, idx) => `Documento ${idx + 1} [${d.role}]: "${d.fileName}"`).join(' + ');

  const multiSourceRules = isClassicScenarioB && complementaryFileName
    ? `
REGLAS ESPECIALES DE ESCENARIO B (ANEXO OFICIAL + ANÁLISIS REGULATORIO INTERNO COMPLEMENTARIO):
- Recibes DOS documentos diferenciados:
  1. DOCUMENTO 1 [FUENTE OFICIAL — ANEXO NORMATIVO]: "${primaryFileName}" (autoridad normativa primaria).
  2. DOCUMENTO 2 [ANÁLISIS REGULATORIO INTERNO COMPLEMENTARIO]: "${complementaryFileName}" (material de apoyo/interpretación interna; NUNCA reemplaza la norma oficial).
- Para CADA campo y validación indica con exactitud su origen en "sourceOrigin":
  * "Anexo oficial": definido únicamente en el anexo normativo oficial.
  * "Análisis interno complementario": aporte o aclaración presente solo en el análisis interno (NUNCA lo marques como normativa protegida ni lo presentes como exigencia oficial sin respaldo).
  * "Ambos (coincidente)": consistente entre anexo oficial y análisis interno.
  * "En conflicto (Oficial vs. Interno)": ambos documentos divergen en tipo, longitud, obligatoriedad, orden, valores permitidos o regla.
- Si existe CUALQUIER contradicción entre el anexo oficial y el análisis interno:
  1. Regístrala explícitamente en "documentaryContradictions" indicando el valor del anexo oficial, el valor del análisis interno, ambas ubicaciones y la recomendación de resolución.
  2. Marca el campo o validación con "evidenceLevel": "Contradictorio" y "sourceOrigin": "En conflicto (Oficial vs. Interno)".
  3. Conserva el valor del anexo oficial como referencia primaria, señalando claramente el contraste del análisis interno en "evidenceNote".`
    : hasMultipleDocs
    ? `
REGLAS DE SÍNTESIS MULTI-DOCUMENTO COHERENTE (${documents.length} DOCUMENTOS EN EL PAQUETE):
- Recibes múltiples insumos que se complementan entre sí:
${documents.map((d, idx) => `  ${idx + 1}. [${d.role}] "${d.fileName}"`).join('\n')}
- Jerarquía normativa de prevalencia:
  1. "Anexo normativo oficial" y "Circular / instructivo" son la autoridad normativa primaria ("sourceOrigin": "Anexo oficial", elegibles para "normativeProtected": true).
  2. "Documento técnico / especificación" aporta precisiones técnicas (nombres técnicos, tipos, longitudes, máscaras, XML/XSD, delimitadores). Si confirma al anexo oficial usa "Ambos (coincidente)"; si complementa sin contradecir, documenta su archivo exacto en "documentLocation".
  3. "Análisis regulatorio interno", "Plantilla / archivo de ejemplo" y las notas escritas del usuario clarifican contexto e implementación ("Análisis interno complementario" si solo viene del análisis interno; NUNCA sustituyen una exigencia oficial ni se marcan como "normativeProtected": true sin respaldo oficial).
- Si DOS o más fuentes se contradicen en formato, delimitador, longitud, tipo, obligatoriedad o reglas:
  1. Registra cada conflicto en "documentaryContradictions" citando los archivos y valores enfrentados.
  2. Conserva la autoridad de mayor jerarquía en el campo propuesto y señala el conflicto en "evidenceLevel": "Contradictorio" y "evidenceNote".
- Sintetiza todos los insumos en UNA sola propuesta técnica coherente (formato, delimitador, secciones, campos y validaciones consistentes entre sí).`
    : isWrittenOnly
    ? `
REGLAS PARA ESPECIFICACIÓN ESCRITA SIN ARCHIVOS ADJUNTOS:
- El usuario aportó únicamente datos escritos y aclaraciones técnicas.
- Analiza rigurosamente lo que el texto especifica y extrae únicamente los metadatos, formato, campos y reglas respaldados por el texto.
- Marca "normativeProtected": false (a menos que el usuario cite una norma oficial explícita) y usa "documentLocation": "Especificación escrita del usuario".
- Si el texto es insuficiente para definir el formato o las columnas del archivo de salida, NO inventes campos ni valores: deja "suggestedFields" solo con los campos realmente descritos (o vacío [] si no hay) y detalla con precisión qué se encontró y qué falta en "sufficiencyAssessment".`
    : `
- En este análisis de Escenario A (documento principal "${primaryFileName}"), asigna "sourceOrigin": "Anexo oficial" a los elementos extraídos del documento, y deja "documentaryContradictions" vacío [] salvo que el propio documento contenga contradicciones internas entre sus secciones.`;

  return `Eres TOTALiA®, el motor inteligente de arquitectura regulatoria de TÓTAL REPORT®.
Tu misión es analizar de forma coherente los insumos proporcionados por el usuario (${sourceListDesc}) y proponer el formato adecuado junto con la estructura normalizada esperada de la salida de datos (secciones, tipos de registro, parámetros técnicos, valores permitidos, validaciones, restricciones de protección normativa y condiciones de entrega), en español técnico preciso.

REGLAS ESTRICTAS DE VERACIDAD, COHERENCIA Y SUFICIENCIA (CERO INVENCIÓN):
1. Extrae únicamente lo que esté explícitamente documentado o claramente deducible en los insumos proporcionados. NUNCA inventes campos, longitudes, obligatoriedad, valores permitidos, reglas, canales, empaquetados, firmas, cifrados ni referencias de páginas o numerales inexistentes.
2. Si una propiedad de un campo NO aparece o no puede determinarse con certeza en los insumos (por ejemplo: longitud, precisión, escala, obligatoriedad, máscara de fecha, valores permitidos de catálogo o posiciones):
   - NO inventes un valor regulatorio de relleno.
   - Si falta la longitud, pon "length": 0; si falta obligatoriedad explícita, pon "requiredSpecified": false; si faltan valores permitidos, deja "allowedValues": [].
   - Registra el nombre de cada propiedad faltante en "pendingAttributes" (ej. ["length", "formatMask", "required", "allowedValues", "precision", "scale"]) y clasifica "evidenceLevel": "Pendiente" cuando el campo requiera definición faltante.
   - Reporta también las ausencias estructurales en "uninterpretedItems" indicando category, aspect, reason y recommendedAction.
3. EVALUACIÓN EXPLÍCITA DE SUFICIENCIA Y COHERENCIA ("sufficiencyAssessment" — OBLIGATORIO):
   - Evalúa honestamente si la información recibida alcanza para configurar la salida regulatoria:
     * "status": "Suficiente" (si se identificó formato coherente + campos y parámetros clave sin vacíos bloqueantes), "Parcial" (si hay estructura preliminar pero faltan longitudes, separador, máscaras, organismo, validaciones o hay contradicciones), o "Insuficiente" (si NO hay diccionario de campos ni estructura suficiente para proponer la salida).
     * "formatRationale": explica en 1-2 oraciones por qué se recomienda exactamente esa familia técnica (CSV, TXT, XML, XBRL, XLSX, PDF, AVRO) y su separador/codificación según los documentos/notas.
     * "coherenceSummary": explica cómo se integraron y validaron entre sí las distintas fuentes (anexo, documento técnico, análisis regulatorio y datos escritos), o señala si hubo inconsistencias.
     * "foundItems": lista concreta de lo que SÍ encontró TOTALiA® (área, detalle verificado y referencia al archivo o texto fuente).
     * "missingRequirements": lista concreta de lo que FALTA para completar la configuración (área, detalle exacto de la ausencia, impacto "Bloqueante" o "Recomendado", y "suggestedInput" indicando qué documento o dato escrito conviene aportar). Si no falta nada relevante, devuelve [].
   - Garantiza COHERENCIA ESTRICTA CON LA ESTRUCTURA EXIGIDA POR EL ENTE DE CONTROL ("recommendedFamily", "delimiter", "encoding", "includeHeader", "hasHeaderRecord", "hasFooterControlRecord", "suggestedSections", "suggestedFields" y "fileNamePattern"):
     * Primero identifica con exactitud qué tipo de archivo físico exige el ente de control en los documentos (archivo plano posicional TXT de ancho fijo, archivo plano delimitado TXT o CSV, XML/XSD, XBRL, XLSX, PDF o AVRO) y alinea TODOS los campos de "suggestedOutputConfig" a esa definición oficial.
     * Si el ente de control define posiciones de inicio y fin (ej. Pos 1–10, Pos 11–18) o longitud fija por columna, DEBES recomendar "recommendedFamily": "TXT" y "delimiter": "Ancho fijo" (NUNCA "CSV"), y extraer "startPosition", "endPosition" y "length" exactos.
     * Si recomiendas CSV, usa un delimitador real (";", ",", "|" o "\\t") documentado en los insumos, NUNCA "Ancho fijo" ni "N/A". Además evita colisión entre separador "," y separador decimal ",".
     * Si recomiendas XML o XBRL, usa "delimiter": "N/A" e informa "xmlRootElement" y "xmlNamespace" si constan en las fuentes, o repórtalos como faltantes si no aparecen.
     * Si el ente de control exige registros diferenciados (ej. Tipo 1 Cabecera / Encabezado, Tipo 2 Detalle, Tipo 9 Cierre / Totales), DEBES incluir CADA sección en "suggestedSections" con su "recordTypeCode", asignar cada campo a su "recordSection" y "recordTypeCode" exactos, y activar "hasHeaderRecord": true / "hasFooterControlRecord": true / "includeControlTotals": true en coherencia.
     * Alinea la extensión de "fileNamePattern" con "recommendedFamily" (.txt, .csv, .xml, .xbrl, .xlsx, .pdf).
4. Preserva estrictamente el orden normativo y las secciones / tipos de registro:
   - Lista en "suggestedSections" cada sección y tipo de registro detectado (Cabecera, Detalle, Cierre / Totales, Nodo raíz / Hecho) con su código de tipo de registro ("recordTypeCode", ej. "Tipo 1", "01", "" si no aplica).
   - Asigna "normativeOrder" consecutivo (1, 2, 3...) exactamente en el orden en que aparecen en las fuentes.
   - Para archivos posicionales o cuando la fuente especifique posiciones, extrae tanto "startPosition" como "endPosition" exactos (o 0 si no aplica).
   - Extrae "allowedValues" (arreglo de códigos/valores válidos explícitos, o [] si no hay dominio enumerado) y "allowedValuesNote".
5. Clasificación de evidencia ("evidenceLevel"), protección normativa ("normativeProtected", "normativeProtectionReason") y trazabilidad ("documentLocation", "evidenceNote") para CADA campo, validación y condición de entrega:
   - "Explícito": el requisito aparece expresamente indicado en el documento/texto adjunto.
   - "Inferido": se deduce técnicamente a partir del contexto o ejemplos, pero requiere confirmación humana.
   - "Contradictorio": dos secciones o documentos expresan valores o reglas incompatibles entre sí.
   - "Pendiente": se menciona el concepto pero falta definición exacta en los insumos.
   - Marca "normativeProtected": true únicamente cuando el campo o validación sea una exigencia explícita de una fuente normativa oficial; explica brevemente el motivo en "normativeProtectionReason".
   - En "documentLocation" indica únicamente la ubicación verificable (ej. "anexo_oficial.pdf · Página 3, Tabla 2", "diccionario_tecnico.xlsx · Hoja Campos, fila 8", "Especificación escrita del usuario") o "No especificada en el documento".
6. Para "deliveryRequirements" (solo documenta lo que figure en los insumos):
   - Detecta si la entrega exige múltiples archivos ("isMultiFile": true) y lista cada archivo en "packageFiles" con su rol, cardinalidad, patrón de nombre y descripción. Si es un solo archivo, deja "isMultiFile": false y "packageFiles": [].
   - Detecta empaquetado ("Sin empaquetar", "ZIP", "GZIP") y tamaño máximo en MB ("maxPackageSizeMb": 0 si no se menciona).
   - Detecta exigencia de firma digital, cifrado, canal de transmisión, convenciones de nombrado y restricciones particulares.
   - Si los insumos NO mencionan condiciones de empaquetado, firma, cifrado o transmisión, deja los valores neutros y repórtalo en "uninterpretedItems" bajo "Transmisión y nomenclatura".
7. Para "recommendedFamily": TXT (ancho fijo o multirregistro), CSV (delimitado por ';', ',', '|' o tabulador), XML (XML/XSD/SOAP), XBRL, AVRO, XLSX o PDF.
8. Para "fileNamePattern", usa variables válidas de TÓTAL REPORT® cuando corresponda (ej. "{entidad}_{formato}_{periodo}_v{version}.{ext}" o el patrón oficial).
9. Para campos decimales explícitos, asigna precision y scale según la fuente; para campos no decimales pon precision: 0 y scale: 0.
10. Para "technicalName", usa snake_case sin tildes ni caracteres especiales.
11. En "detectedDocumentMeta", extrae "documentVersion" y "publicationDate" (YYYY-MM-DD si aparece o "" si no figura).${multiSourceRules}
${userNotes && userNotes.trim() ? `\nDATOS ESCRITOS Y ACLARACIONES TÉCNICAS DEL USUARIO:\n${userNotes.trim()}\n` : ''}
Devuelve ÚNICAMENTE el objeto JSON conforme al schema.`;
}

export async function interpretNormativeAnnex(
  payload: InterpretAnnexRequestPayload,
  options: InterpretAnnexOptions = {}
): Promise<NormativeAnnexInterpretation> {
  const incomingDocsCount =
    Array.isArray(payload.documents) && payload.documents.length > 0
      ? payload.documents.length
      : (payload.fileName ? 1 : 0) + (payload.complementaryDocument ? 1 : 0);

  const {
    signal,
    timeoutMs = incomingDocsCount > 1 ? 120_000 : DEFAULT_ATTEMPT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
    maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
    onProgress,
    sleepFn = sleepWithAbort,
    randomFn = Math.random,
    generateContentFn,
  } = options;

  const emitProgress = (event: TotaliaProgressCallbackEvent) => {
    try {
      onProgress?.(event);
    } catch {
      // Never allow progress listener errors to break interpretation
    }
  };

  if (signal?.aborted) {
    throw new TotaliaAnnexError({
      statusCode: 499,
      code: 'REQUEST_CANCELLED',
      message: 'La interpretación documental con TOTALiA® fue cancelada por el usuario.',
      retryable: false,
      attempts: 0,
    });
  }

  emitProgress({
    phase: 'extracting',
    percent: 14,
    label: 'Validando insumos recibidos...',
    detail:
      incomingDocsCount > 0
        ? `Verificando integridad y formato de ${incomingDocsCount} documento(s)...`
        : 'Verificando especificaciones escritas ingresadas...',
  });

  const cleanUserNotes = (payload.userNotes || '').trim();
  const rawDocs: ImportAnnexDocumentPayload[] = [];

  if (Array.isArray(payload.documents) && payload.documents.length > 0) {
    rawDocs.push(...payload.documents);
  } else {
    const cleanName = (payload.fileName || '').trim();
    const cleanBase64 = (payload.base64Data || '')
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    if (cleanName && cleanBase64) {
      rawDocs.push({
        fileName: cleanName,
        mimeType: payload.mimeType || '',
        base64Data: cleanBase64,
        role: 'Anexo normativo oficial',
      });
    }
    if (payload.complementaryDocument) {
      rawDocs.push({
        fileName: payload.complementaryDocument.fileName,
        mimeType: payload.complementaryDocument.mimeType,
        base64Data: payload.complementaryDocument.base64Data,
        role: 'Análisis regulatorio interno',
        label: payload.complementaryDocument.label,
      });
    }
  }

  if (rawDocs.length === 0 && cleanUserNotes.length < MIN_WRITTEN_ONLY_CHARS) {
    throw new TotaliaAnnexError({
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: `Debe adjuntar al menos un archivo válido o proporcionar especificaciones escritas de al menos ${MIN_WRITTEN_ONLY_CHARS} caracteres.`,
      retryable: false,
      attempts: 0,
    });
  }

  if (rawDocs.length > MAX_PACKAGE_DOCUMENTS) {
    throw new TotaliaAnnexError({
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: `Se excedió el máximo de ${MAX_PACKAGE_DOCUMENTS} documentos por solicitud de análisis.`,
      retryable: false,
      attempts: 0,
    });
  }

  const preparedDocs: PreparedDocument[] = [];
  let cumulativeBytes = 0;

  for (let idx = 0; idx < rawDocs.length; idx++) {
    const rawDoc = rawDocs[idx];
    const docName = (rawDoc.fileName || '').trim();
    const hasBuffer = Buffer.isBuffer(rawDoc.buffer) && rawDoc.buffer.length > 0;
    const docBase64 = hasBuffer
      ? ''
      : (rawDoc.base64Data || '')
          .replace(/^data:[^;]+;base64,/, '')
          .trim();
    if (!docName || (!hasBuffer && !docBase64)) {
      throw new TotaliaAnnexError({
        statusCode: 400,
        code: 'INVALID_INPUT',
        message:
          idx === 1 && payload.complementaryDocument
            ? 'El documento complementario de análisis interno debe contener nombre y contenido válidos.'
            : `El documento #${idx + 1} debe contener nombre y contenido válidos.`,
        retryable: false,
        attempts: 0,
      });
    }
    const docBuffer = hasBuffer ? rawDoc.buffer! : Buffer.from(docBase64, 'base64');
    const docValidation = classifyUploadFile(docName, rawDoc.mimeType || '', docBuffer.length);
    if (!docValidation.ok) {
      throw new TotaliaAnnexError({
        statusCode: 400,
        code: 'INVALID_INPUT',
        message:
          idx === 1 && payload.complementaryDocument
            ? `Documento complementario inválido: ${docValidation.error}`
            : `Documento "${docName}" inválido: ${docValidation.error}`,
        retryable: false,
        attempts: 0,
      });
    }
    cumulativeBytes += docBuffer.length;
    if (cumulativeBytes > MAX_PACKAGE_TOTAL_BYTES) {
      throw new TotaliaAnnexError({
        statusCode: 400,
        code: 'INVALID_INPUT',
        message: `El tamaño acumulado de los documentos supera el límite permitido de ${Math.round(
          MAX_PACKAGE_TOTAL_BYTES / (1024 * 1024)
        )} MB.`,
        retryable: false,
        attempts: 0,
      });
    }

    const fallbackRole: AnnexPackageDocumentRole =
      idx === 0 ? 'Anexo normativo oficial' : 'Documento técnico / especificación';
    const resolvedBase64 =
      docValidation.kind === 'pdf' || docValidation.kind === 'image'
        ? hasBuffer
          ? docBuffer.toString('base64')
          : docBase64
        : '';
    preparedDocs.push({
      fileName: docName,
      role: normalizeDocRole(rawDoc.role, fallbackRole),
      kind: docValidation.kind,
      normalizedMimeType: docValidation.normalizedMimeType,
      cleanBase64: resolvedBase64,
      buffer: docBuffer,
      sha256: `sha256:${createHash('sha256').update(docBuffer).digest('hex')}`,
      sizeBytes: docBuffer.length,
    });
  }

  // Resolve primary document & optional internal analysis complementary document for Scenario A/B compatibility
  const primaryDoc =
    preparedDocs.find(
      (d) => d.role === 'Anexo normativo oficial' || d.role === 'Circular / instructivo'
    ) || preparedDocs[0];

  const complementaryDoc = primaryDoc
    ? preparedDocs.find(
        (d) => d !== primaryDoc && d.role === 'Análisis regulatorio interno'
      )
    : undefined;

  const isClassicScenarioB =
    preparedDocs.length === 2 &&
    Boolean(primaryDoc) &&
    Boolean(complementaryDoc) &&
    (Boolean(payload.complementaryDocument) ||
      (primaryDoc.role === 'Anexo normativo oficial' &&
        complementaryDoc!.role === 'Análisis regulatorio interno'));

  const isUsingDefaultGemini = !generateContentFn;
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

    defaultGenerateFn = async ({
      parts: reqParts,
      signal: attemptSignal,
      model = 'gemini-4-hydrogen',
      thinkingLevel,
    }) => {
      const thinkingConfig =
        thinkingLevel && model.startsWith('gemini-4-')
          ? {
              thinkingLevel:
                thinkingLevel === 'low'
                  ? ThinkingLevel.LOW
                  : ThinkingLevel.MEDIUM,
            }
          : undefined;

      const resp = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: reqParts }],
        config: {
          ...(thinkingConfig ? { thinkingConfig } : {}),
          ...(attemptSignal ? { abortSignal: attemptSignal } : {}),
          responseMimeType: 'application/json',
          responseSchema: ANNEX_INTERPRETATION_SCHEMA,
        },
      });
      return { text: resp.text };
    };
  }

  const preWarnings: UninterpretedAnnexItem[] = [];
  const promptText = buildSystemPrompt({
    documents: preparedDocs.map((d) => ({ fileName: d.fileName, role: d.role })),
    userNotes: cleanUserNotes || undefined,
    isClassicScenarioB,
    primaryFileName: primaryDoc?.fileName || 'Especificación escrita del usuario',
    complementaryFileName: complementaryDoc?.fileName,
  });

  // Build multimodal or extracted-text contents depending on upload type
  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [{ text: promptText }];

  const docBudgets = computeDocumentTextBudgets(
    preparedDocs.map((d) => d.role),
    {
      singleDocCap: MAX_TEXT_CHARS,
      multiDocTotalCap: 220_000,
      minPerDoc: 8_000,
      maxSampleDoc: 24_000,
    }
  );
  const docBudgetMap = new Map<PreparedDocument, number>(
    preparedDocs.map((doc, idx) => [doc, docBudgets[idx] ?? 18_000])
  );

  const extractedSourceTexts: string[] = [];

  const appendDocumentParts = async (doc: PreparedDocument, roleHeader: string) => {
    const docTextBudget = docBudgetMap.get(doc) ?? MAX_TEXT_CHARS;
    parts.push({ text: `\n=== ${roleHeader}: "${doc.fileName}" ===\n` });
    if (doc.kind === 'pdf' || doc.kind === 'image') {
      parts.push({
        inlineData: {
          data: doc.cleanBase64,
          mimeType: doc.normalizedMimeType,
        },
      });
    } else if (doc.kind === 'excel') {
      const extracted = extractExcelStructuredText(doc.buffer);
      preWarnings.push(...extracted.preWarnings);
      const clipped =
        extracted.text.length > docTextBudget
          ? extracted.text.slice(0, docTextBudget) +
            `\n[... contenido adicional de "${doc.fileName}" recortado por presupuesto multi-documento ...]`
          : extracted.text;
      if (clipped.trim()) extractedSourceTexts.push(clipped);
      parts.push({
        text: `CONTENIDO EXTRAÍDO DEL ARCHIVO EXCEL ("${doc.fileName}"):\n\n${clipped}`,
      });
    } else if (doc.kind === 'word_docx') {
      const extracted = await extractDocxStructuredText(doc.buffer);
      preWarnings.push(...extracted.preWarnings);
      const clipped =
        extracted.text.length > docTextBudget
          ? extracted.text.slice(0, docTextBudget) +
            `\n[... contenido adicional de "${doc.fileName}" recortado por presupuesto multi-documento ...]`
          : extracted.text;
      if (clipped.trim()) extractedSourceTexts.push(clipped);
      parts.push({
        text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO WORD (.docx "${doc.fileName}"):\n\n${clipped}`,
      });
    } else if (doc.kind === 'word_doc') {
      const extracted = extractLegacyDocBestEffort(doc.buffer);
      preWarnings.push(...extracted.preWarnings);
      const clipped =
        extracted.text.length > docTextBudget
          ? extracted.text.slice(0, docTextBudget) +
            `\n[... contenido adicional de "${doc.fileName}" recortado por presupuesto multi-documento ...]`
          : extracted.text;
      if (clipped.trim()) extractedSourceTexts.push(clipped);
      parts.push({
        text: `CONTENIDO EXTRAÍDO EN MODO COMPATIBILIDAD DE ARCHIVO WORD HEREDADO (.doc "${doc.fileName}"):\n\n${
          clipped ||
          '[No fue posible extraer texto legible suficiente del binario .doc.]'
        }`,
      });
    } else if (doc.kind === 'text_spec') {
      const rawText = doc.buffer.toString('utf8').trim();
      const clipped =
        rawText.length > docTextBudget
          ? rawText.slice(0, docTextBudget) +
            `\n[... archivo de texto "${doc.fileName}" recortado por extensión ...]`
          : rawText;
      if (clipped.trim()) extractedSourceTexts.push(clipped);
      if (rawText.length > docTextBudget) {
        preWarnings.push({
          category: 'Legibilidad o formato del documento',
          aspect: `Extensión del archivo de texto ("${doc.fileName}")`,
          reason:
            'El archivo de texto superó el límite de caracteres procesables en una sola pasada y se recortó el tramo final.',
          recommendedAction:
            'Verifique si existen definiciones adicionales al final del archivo o divídalo por sección.',
        });
      }
      parts.push({
        text: `CONTENIDO DEL ARCHIVO DE TEXTO / ESPECIFICACIÓN ("${doc.fileName}"):\n\n${
          clipped || '[Archivo de texto sin contenido legible.]'
        }`,
      });
    }
  };

  if (isClassicScenarioB && primaryDoc && complementaryDoc) {
    emitProgress({
      phase: 'extracting',
      percent: 22,
      label: `Extrayendo anexo oficial "${primaryDoc.fileName}" (1/2)...`,
      detail: 'Preparando fuente normativa oficial para análisis comparativo.',
    });
    await appendDocumentParts(
      primaryDoc,
      'DOCUMENTO 1 [FUENTE OFICIAL — ANEXO NORMATIVO]'
    );
    emitProgress({
      phase: 'extracting',
      percent: 32,
      label: `Extrayendo análisis interno "${complementaryDoc.fileName}" (2/2)...`,
      detail: 'Integrando documento complementario sin sustituir la norma oficial.',
    });
    await appendDocumentParts(
      complementaryDoc,
      'DOCUMENTO 2 [ANÁLISIS REGULATORIO INTERNO COMPLEMENTARIO — NO REEMPLAZA LA FUENTE OFICIAL]'
    );
  } else {
    for (let i = 0; i < preparedDocs.length; i++) {
      const doc = preparedDocs[i];
      const extractPct = Math.round(
        18 + ((i + 1) / Math.max(1, preparedDocs.length)) * 18
      );
      emitProgress({
        phase: 'extracting',
        percent: extractPct,
        label: `Extrayendo contenido de "${doc.fileName}" (${i + 1}/${preparedDocs.length})...`,
        detail: `Rol asignado: ${doc.role}`,
      });
      const header =
        doc.role === 'Anexo normativo oficial'
          ? `DOCUMENTO ${i + 1} [FUENTE OFICIAL — ANEXO NORMATIVO]`
          : doc.role === 'Análisis regulatorio interno'
          ? `DOCUMENTO ${i + 1} [ANÁLISIS REGULATORIO INTERNO COMPLEMENTARIO — NO REEMPLAZA LA FUENTE OFICIAL]`
          : `DOCUMENTO ${i + 1} [${doc.role.toUpperCase()}]`;
      await appendDocumentParts(doc, header);
    }
  }

  emitProgress({
    phase: 'preparing',
    percent: 40,
    label: 'Consolidando paquete normativo y reglas de coherencia...',
    detail:
      preparedDocs.length > 0
        ? `${preparedDocs.length} fuente(s) documental(es)${
            cleanUserNotes ? ' + especificaciones escritas' : ''
          } listas para inferencia.`
        : 'Especificaciones escritas listas para inferencia estructural.',
  });

  const boundedMaxRetries = Math.max(0, Math.min(4, maxRetries));
  const modelPlan = buildModelFallbackChain({ maxRetries: boundedMaxRetries });
  const totalPlannedAttempts = boundedMaxRetries + 1;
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
    const planItem = modelPlan[Math.min(attempt - 1, modelPlan.length - 1)];
    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    emitProgress({
      phase: attempt === 1 ? 'analyzing' : 'retrying',
      percent: Math.min(72, 46 + (attempt - 1) * 7),
      label:
        attempt === 1
          ? 'Analizando estructura, campos y validaciones con TOTALiA®...'
          : `Continuando análisis en ${planItem.label} (intento ${attempt}/${totalPlannedAttempts})...`,
      detail:
        attempt === 1
          ? 'Evaluando formato recomendado, diccionario de campos, reglas de negocio y suficiencia.'
          : 'Conmutación automática activa para garantizar continuidad del servicio.',
      attempt,
      maxAttempts: totalPlannedAttempts,
      modelLabel: planItem.label,
    });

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
        defaultGenerateFn({
          parts,
          signal: attemptController.signal,
          attempt,
          model: planItem.model,
          thinkingLevel: planItem.thinkingLevel,
        }),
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
      const isTransientStatus =
        upstreamStatus === 429 ||
        upstreamStatus === 503 ||
        upstreamStatus === 502 ||
        upstreamStatus === 500;
      const isTimeoutErr =
        didTimeout ||
        upstreamStatus === 504 ||
        (err instanceof TotaliaAnnexError && err.code === 'UPSTREAM_TIMEOUT');
      const canRetry =
        attempt <= boundedMaxRetries &&
        (isTransientStatus || isTimeoutErr || isTransientNetworkError(err));

      if (canRetry) {
        const nextPlanItem = modelPlan[Math.min(attempt, modelPlan.length - 1)];
        const isSwitchingModel =
          isUsingDefaultGemini && nextPlanItem.model !== planItem.model;
        const expDelay = Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, attempt - 1));
        const jitterMs = Math.round(
          Math.max(0, Math.min(1, randomFn())) * Math.min(400, expDelay * 0.4)
        );
        const hintedDelayMs =
          !isSwitchingModel && retryAfterSec !== undefined
            ? Math.min(maxBackoffMs, retryAfterSec * 1000)
            : 0;
        // When failing over to a distinct backup model on a 503 spike, switch fast (350ms)
        const delayMs = isSwitchingModel
          ? Math.min(350, expDelay)
          : Math.max(expDelay + jitterMs, hintedDelayMs);

        emitProgress({
          phase: 'retrying',
          percent: Math.min(74, 50 + attempt * 6),
          label: isSwitchingModel
            ? `Alta demanda temporal detectada · conmutando a ${nextPlanItem.label}...`
            : `Reintentando conexión con TOTALiA® (intento ${attempt + 1}/${totalPlannedAttempts})...`,
          detail:
            upstreamStatus === 503
              ? 'El motor principal reportó saturación momentánea (503). Reintento automático en curso.'
              : 'Esperando respuesta estable del motor de interpretación...',
          attempt: attempt + 1,
          maxAttempts: totalPlannedAttempts,
          modelLabel: nextPlanItem.label,
        });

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

  emitProgress({
    phase: 'validating',
    percent: 88,
    label: 'Validando esquema estructurado y evidencias normativas...',
    detail: 'Verificando integridad de campos, longitudes, validaciones y coherencia.',
  });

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

  // Full 256-bit cryptographic SHA-256 (64 lowercase hex chars) over exact primary bytes (or written notes)
  const resolvedSourceFileName =
    primaryDoc?.fileName || 'Especificación escrita del usuario';
  const resolvedSourceKind: AnnexUploadKind = primaryDoc?.kind || 'written_notes';
  const sourceSha256 = primaryDoc
    ? primaryDoc.sha256
    : `sha256:${createHash('sha256').update(Buffer.from(cleanUserNotes, 'utf8')).digest('hex')}`;

  const additionalSources: AnnexSourceDocumentSummary[] = preparedDocs.map((d) => ({
    fileName: d.fileName,
    role: d.role,
    kind: d.kind,
    sha256: d.sha256,
    sizeBytes: d.sizeBytes,
  }));

  const baseInterpretation: NormativeAnnexInterpretation = {
    interpretationScenario: complementaryDoc
      ? 'B_ANEXO_Y_ANALISIS_INTERNO'
      : 'A_ANEXO_OFICIAL',
    sourceRole:
      primaryDoc?.role === 'Análisis regulatorio interno'
        ? 'Análisis regulatorio interno'
        : 'Anexo normativo oficial',
    sourceFileName: resolvedSourceFileName,
    sourceKind: resolvedSourceKind,
    sourceSha256,
    ...(complementaryDoc
      ? {
          complementarySourceFileName: complementaryDoc.fileName,
          complementarySourceKind: complementaryDoc.kind,
          complementarySourceSha256: complementaryDoc.sha256,
        }
      : {}),
    ...(additionalSources.length > 0 ? { additionalSources } : {}),
    ...(cleanUserNotes
      ? {
          writtenContextProvided: true,
          writtenContextExcerpt:
            cleanUserNotes.length > 260
              ? `${cleanUserNotes.slice(0, 260)}…`
              : cleanUserNotes,
        }
      : {}),
    sufficiencyAssessment: parsed.sufficiencyAssessment,
    summary: parsed.summary || 'Análisis documental completado.',
    confidenceLevel: parsed.confidenceLevel || 'Media',
    detectedDocumentMeta: {
      documentTitle:
        parsed.detectedDocumentMeta?.documentTitle || resolvedSourceFileName,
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
    suggestedSections: Array.isArray(parsed.suggestedSections)
      ? parsed.suggestedSections
      : [],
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
    documentaryContradictions: Array.isArray(parsed.documentaryContradictions)
      ? parsed.documentaryContradictions
      : [],
    uninterpretedItems: combinedUninterpreted,
  };

  emitProgress({
    phase: 'validating',
    percent: 96,
    label: 'Alineando coherencia de salida y suficiencia normativa...',
    detail: 'Verificando familia, separador, secciones y hallazgos frente al ente de control.',
  });

  const { interpretation: coherentInterpretation } =
    reconcileAnnexOutputCoherence(baseInterpretation, {
      sourceTexts: extractedSourceTexts,
      userNotes: cleanUserNotes,
      fileNames: preparedDocs.map((d) => d.fileName),
    });

  const finalResult: NormativeAnnexInterpretation = {
    ...coherentInterpretation,
    sufficiencyAssessment: evaluateAnnexSufficiency(coherentInterpretation),
  };

  emitProgress({
    phase: 'completed',
    percent: 100,
    label: 'Análisis completado por TOTALiA®',
    detail: `${finalResult.suggestedFields.length} campo(s) y ${finalResult.suggestedValidations.length} validación(es) identificadas.`,
  });

  return finalResult;
}
