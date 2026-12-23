import type {
  AnnexPackageDocumentRole,
  InterpretedFieldProposal,
  InterpretedSectionProposal,
  NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import type { TechnicalFamily } from './types.ts';

export interface AnnexCoherenceSourceContext {
  sourceTexts?: string[];
  userNotes?: string;
  fileNames?: string[];
}

export interface AnnexCoherenceReconciliationResult {
  interpretation: NormativeAnnexInterpretation;
  adjustments: string[];
}

const SECTION_SORT_WEIGHT: Record<string, number> = {
  Cabecera: 1,
  'Nodo raíz / Hecho': 2,
  Detalle: 3,
  'Cierre / Totales': 4,
};

const FAMILY_DEFAULT_EXTENSIONS: Record<TechnicalFamily, string> = {
  CSV: 'csv',
  TXT: 'txt',
  XML: 'xml',
  XBRL: 'xbrl',
  XLSX: 'xlsx',
  PDF: 'pdf',
  AVRO: 'avro',
};

const ROLE_BUDGET_WEIGHTS: Record<AnnexPackageDocumentRole, number> = {
  'Anexo normativo oficial': 3.2,
  'Circular / instructivo': 2.6,
  'Documento técnico / especificación': 2.5,
  'Análisis regulatorio interno': 1.8,
  'Plantilla / archivo de ejemplo': 0.85,
};

/**
 * Computes role-weighted per-document text budgets for up to 20 files so
 * official regulatory annexes and technical dictionaries retain priority over
 * verbose sample files without exceeding prompt budgets.
 */
export function computeDocumentTextBudgets(
  roles: AnnexPackageDocumentRole[],
  options?: {
    singleDocCap?: number;
    multiDocTotalCap?: number;
    minPerDoc?: number;
    maxSampleDoc?: number;
  }
): number[] {
  const singleDocCap = options?.singleDocCap ?? 90_000;
  const multiDocTotalCap = options?.multiDocTotalCap ?? 220_000;
  const minPerDoc = options?.minPerDoc ?? 8_000;
  const maxSampleDoc = options?.maxSampleDoc ?? 24_000;

  if (roles.length === 0) return [];
  if (roles.length === 1) return [singleDocCap];

  const weights = roles.map((role) => ROLE_BUDGET_WEIGHTS[role] ?? 1.5);
  const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;

  return roles.map((role, idx) => {
    const raw = Math.floor((weights[idx] / weightSum) * multiDocTotalCap);
    const boundedMin = Math.max(minPerDoc, raw);
    if (role === 'Plantilla / archivo de ejemplo') {
      return Math.min(maxSampleDoc, boundedMin);
    }
    return Math.min(singleDocCap, boundedMin);
  });
}

function normalizePlain(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function detectExplicitDelimiterFromText(text: string): ';' | ',' | '|' | '\t' | 'Ancho fijo' | null {
  const norm = normalizePlain(text);
  if (!norm) return null;

  if (
    /\b(ancho fijo|longitud fija|posicional|posicion inicial|posiciones fijas|fixed[\s-]?width)\b/.test(
      norm
    )
  ) {
    return 'Ancho fijo';
  }
  if (
    /\b(pipe|barra vertical|pleca)\b/.test(norm) ||
    /(separad[oa]r?|delimitad[oa]r?)\s*(de\s+campos?\s*)?(por|con|es|:)?\s*["'«]?\|["'»]?/.test(norm)
  ) {
    return '|';
  }
  if (
    /\b(punto y coma|semicolon)\b/.test(norm) ||
    /(separad[oa]r?|delimitad[oa]r?)\s*(de\s+campos?\s*)?(por|con|es|:)?\s*["'«]?;["'»]?/.test(norm)
  ) {
    return ';';
  }
  if (/\b(tabulador|tabulacion|tsv|tab[\s-]?delimited)\b/.test(norm)) {
    return '\t';
  }
  if (
    /\b(separad[oa]s?\s+por\s+comas?|delimitad[oa]s?\s+por\s+comas?|comma[\s-]?separated)\b/.test(
      norm
    ) ||
    /(separad[oa]r?|delimitad[oa]r?)\s*(de\s+campos?\s*)?(por|con|es|:)\s*["'«]?,["'»]?/.test(norm)
  ) {
    return ',';
  }
  return null;
}

function detectExplicitEncodingFromText(
  text: string
): 'UTF-8' | 'UTF-8 con BOM' | 'ISO-8859-1' | 'ASCII' | null {
  const norm = normalizePlain(text);
  if (!norm) return null;

  if (/\butf[\s-]?8\s*(con|with|\+)\s*bom\b/.test(norm)) {
    return 'UTF-8 con BOM';
  }
  if (/\b(iso[\s-]?8859[\s-]?1|latin[\s-]?1|windows[\s-]?1252|codificacion\s+ansi)\b/.test(norm)) {
    return 'ISO-8859-1';
  }
  if (/\b(codificacion\s+ascii|solo\s+ascii|caracteres\s+ascii)\b/.test(norm)) {
    return 'ASCII';
  }
  if (/\butf[\s-]?8\b/.test(norm)) {
    return 'UTF-8';
  }
  return null;
}

function detectExplicitIncludeHeaderFromText(text: string): boolean | null {
  const norm = normalizePlain(text);
  if (!norm) return null;

  if (
    /\b(sin\s+(fila\s+de\s+)?encabezados?|no\s+incluye\s+(fila\s+de\s+)?encabezados?|no\s+debe\s+(incluir|contener|llevar)\s+(fila\s+de\s+)?encabezados?|no\s+llevara\s+encabezados?|sin\s+titulos\s+de\s+columna|without\s+header)\b/.test(
      norm
    )
  ) {
    return false;
  }
  if (
    /\b(con\s+(fila\s+de\s+)?encabezados?|incluye\s+(fila\s+de\s+)?encabezados?|primera\s+fila\s+(con\s+)?(nombres?\s+de\s+columna|encabezados?)|with\s+header)\b/.test(
      norm
    )
  ) {
    return true;
  }
  return null;
}

function detectExplicitDecimalSeparatorFromText(text: string): '.' | ',' | null {
  const norm = normalizePlain(text);
  if (!norm) return null;

  if (
    /\b(separador\s+decimal\s*(es|:)?\s*(la\s+)?coma|decimales?\s+separad[oa]s?\s+por\s+coma|coma\s+decimal|decimal\s*[:=]\s*["']?,["']?)\b/.test(
      norm
    )
  ) {
    return ',';
  }
  if (
    /\b(separador\s+decimal\s*(es|:)?\s*(el\s+)?punto|decimales?\s+separad[oa]s?\s+por\s+punto|punto\s+decimal|decimal\s*[:=]\s*["']?\.["']?)\b/.test(
      norm
    )
  ) {
    return '.';
  }
  return null;
}

function detectExplicitFamilyFromContext(params: {
  combinedText: string;
  fileNamePattern: string;
  xmlRootElement: string;
  xmlNamespace: string;
  fields: InterpretedFieldProposal[];
}): TechnicalFamily | null {
  const { combinedText, fileNamePattern, xmlRootElement, xmlNamespace, fields } = params;
  const normText = normalizePlain(combinedText);
  const normPattern = (fileNamePattern || '').trim().toLowerCase();

  // 1. Strongest structural indicators from extracted schema/fields
  if (/\bxbrl\b|xbrli:|taxonomia\s+xbrl/.test(normText) || /\.xbrl(\b|$)/.test(normPattern)) {
    return 'XBRL';
  }
  if (
    xmlRootElement.trim().length > 0 ||
    xmlNamespace.trim().length > 0 ||
    /\b(archivo\s+(de\s+salida\s+)?xml|documento\s+xml|formato\s+(de\s+salida\s+|de\s+entrega\s+)?xml|esquema\s+xsd|etiquetas\s+xml|nodo\s+raiz|entrega\s+en\s+xml|extension\s+\.xml)\b/.test(
      normText
    ) ||
    /\.xml(\b|$)/.test(normPattern)
  ) {
    return 'XML';
  }
  if (/\b(archivo avro|esquema avro|formato avro)\b/.test(normText) || /\.avro(\b|$)/.test(normPattern)) {
    return 'AVRO';
  }

  // Check positional evidence in fields: explicit startPosition & endPosition
  const fieldsWithPositions = fields.filter(
    (f) =>
      typeof f.startPosition === 'number' &&
      f.startPosition > 0 &&
      typeof f.endPosition === 'number' &&
      f.endPosition >= f.startPosition
  );
  const hasStrongPositionalFields =
    fields.length > 0 && fieldsWithPositions.length / fields.length >= 0.5;

  const hasMultiRecordTypes =
    new Set(
      fields
        .map((f) => (f.recordTypeCode || '').trim())
        .filter((code) => code.length > 0)
    ).size >= 2;

  const mentionsFixedWidth =
    /\b(ancho fijo|longitud fija|posicional|posicion inicial|posiciones fijas|fixed[\s-]?width)\b/.test(
      normText
    );
  const textMentionsTxt =
    /\b(archivo plano|archivo\s+\.?txt|reporte\s+\.?txt|archivo de texto plano|extension\s+\.txt|formato\s+\.?txt|salida\s+\.?txt|texto plano)\b/.test(
      normText
    );
  const textMentionsCsv =
    /\b(archivo\s+\.?csv|reporte\s+\.?csv|formato\s+\.?csv|extension\s+\.csv|salida\s+\.?csv)\b/.test(normText);
  const textMentionsXlsx =
    /\b(archivo\s+(de\s+salida\s+)?excel|hoja\s+de\s+calculo\s+xlsx|formato\s+(de\s+entrega\s+)?xlsx|libro\s+excel\s+de\s+entrega|extension\s+\.xlsx)\b/.test(
      normText
    );
  const textMentionsPdf =
    /\b(reporte en pdf|salida en pdf|documento pdf firmado|formato de entrega pdf)\b/.test(normText);

  // Documentary text evidence always takes precedence over an LLM-proposed filename extension
  if (hasStrongPositionalFields || (mentionsFixedWidth && !textMentionsCsv)) {
    return 'TXT';
  }
  if (hasMultiRecordTypes && textMentionsTxt && !textMentionsCsv) {
    return 'TXT';
  }
  if (textMentionsTxt && !textMentionsCsv) {
    return 'TXT';
  }
  if (textMentionsCsv && !textMentionsTxt) {
    return 'CSV';
  }
  if (textMentionsXlsx && !textMentionsCsv && !textMentionsTxt) {
    return 'XLSX';
  }
  if (textMentionsPdf && !textMentionsCsv && !textMentionsTxt) {
    return 'PDF';
  }

  // Fallback to filename pattern extension only when text did not explicitly declare TXT/CSV
  if (/\.txt(\b|$)/.test(normPattern)) return 'TXT';
  if (/\.csv(\b|$)/.test(normPattern)) return 'CSV';
  if (/\.xlsx?(\b|$)/.test(normPattern)) return 'XLSX';

  return null;
}

function alignFileNamePatternExtension(
  pattern: string,
  family: TechnicalFamily
): string {
  const trimmed = (pattern || '').trim();
  const targetExt = FAMILY_DEFAULT_EXTENSIONS[family] || 'csv';
  if (!trimmed) {
    return `{entidad}_{formato}_{periodo}_v{version}.${targetExt}`;
  }
  if (/\.{ext}$/i.test(trimmed) || /\.\{ext\}$/i.test(trimmed)) {
    return trimmed;
  }
  // Only adjust mismatched standard known extensions (e.g. .csv when family reconciled to TXT)
  const extMatch = trimmed.match(/\.(csv|txt|xml|xbrl|xlsx|pdf|avro)$/i);
  if (extMatch && extMatch[1].toLowerCase() !== targetExt) {
    return trimmed.replace(/\.(csv|txt|xml|xbrl|xlsx|pdf|avro)$/i, `.${targetExt}`);
  }
  return trimmed;
}

/**
 * Deterministically reconciles a TOTALiA® NormativeAnnexInterpretation so that
 * the proposed output family, delimiter, encoding, header/footer flags, decimal
 * separator, sections, positional lengths, and filename pattern are strictly
 * coherent with the actual normative documents, user notes, and extracted fields.
 */
export function reconcileAnnexOutputCoherence(
  interpretation: NormativeAnnexInterpretation,
  sourceContext?: AnnexCoherenceSourceContext
): AnnexCoherenceReconciliationResult {
  const adjustments: string[] = [];
  const rawCfg = interpretation.suggestedOutputConfig;
  const rawFields = Array.isArray(interpretation.suggestedFields)
    ? interpretation.suggestedFields
    : [];
  const rawSections = Array.isArray(interpretation.suggestedSections)
    ? interpretation.suggestedSections
    : [];

  // 1. Reconcile per-field positional lengths and ordering consistency
  const reconciledFields: InterpretedFieldProposal[] = rawFields.map((field, idx) => {
    const startPos =
      typeof field.startPosition === 'number' && field.startPosition > 0
        ? Math.floor(field.startPosition)
        : undefined;
    const endPos =
      typeof field.endPosition === 'number' &&
      startPos !== undefined &&
      field.endPosition >= startPos
        ? Math.floor(field.endPosition)
        : undefined;

    let length = Number.isFinite(field.length) ? Math.max(0, Math.floor(field.length)) : 0;
    let pendingAttributes = Array.isArray(field.pendingAttributes)
      ? [...field.pendingAttributes]
      : [];

    if (startPos !== undefined && endPos !== undefined) {
      const spanLen = endPos - startPos + 1;
      if (length <= 0) {
        length = spanLen;
        pendingAttributes = pendingAttributes.filter((a) => a !== 'length');
      }
    }

    return {
      ...field,
      normativeOrder:
        typeof field.normativeOrder === 'number' && field.normativeOrder > 0
          ? field.normativeOrder
          : idx + 1,
      length,
      startPosition: startPos,
      endPosition: endPos,
      pendingAttributes: pendingAttributes.length > 0 ? pendingAttributes : undefined,
    };
  });

  // 2. Build authoritative evidence text combining real uploaded docs + user notes + LLM narrative
  const rawDocExcerptBlock = (sourceContext?.sourceTexts || [])
    .filter((t) => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.slice(0, 12_000))
    .join(' \n ');

  const userNotesBlock = (sourceContext?.userNotes || '').trim();

  const summaryEvidenceText = [
    interpretation.summary || '',
    interpretation.sufficiencyAssessment?.formatRationale || '',
    interpretation.sufficiencyAssessment?.coherenceSummary || '',
    rawCfg.description || '',
    interpretation.deliveryRequirements?.namingConventionNotes || '',
    interpretation.writtenContextExcerpt || '',
  ].join(' \n ');

  const combinedEvidenceText = [
    userNotesBlock,
    rawDocExcerptBlock,
    summaryEvidenceText,
  ]
    .filter(Boolean)
    .join(' \n ');

  const detectedFamilyFromAll = detectExplicitFamilyFromContext({
    combinedText: combinedEvidenceText,
    fileNamePattern: rawCfg.fileNamePattern || '',
    xmlRootElement: rawCfg.xmlRootElement || '',
    xmlNamespace: rawCfg.xmlNamespace || '',
    fields: reconciledFields,
  });

  // Prioritize explicit user notes or direct source document declarations for delimiter/encoding/header
  const directSourceText = [userNotesBlock, rawDocExcerptBlock].filter(Boolean).join(' \n ');
  const detectedDelimiter =
    detectExplicitDelimiterFromText(directSourceText) ||
    detectExplicitDelimiterFromText(summaryEvidenceText);

  const detectedEncoding =
    detectExplicitEncodingFromText(directSourceText) ||
    detectExplicitEncodingFromText(summaryEvidenceText);

  const detectedIncludeHeader =
    detectExplicitIncludeHeaderFromText(directSourceText) ??
    detectExplicitIncludeHeaderFromText(summaryEvidenceText);

  const detectedDecimal =
    detectExplicitDecimalSeparatorFromText(directSourceText) ||
    detectExplicitDecimalSeparatorFromText(summaryEvidenceText);

  let family: TechnicalFamily = rawCfg.recommendedFamily || 'CSV';
  let delimiter = rawCfg.delimiter;

  const fieldsWithExplicitPositions = reconciledFields.filter(
    (f) => f.startPosition !== undefined && f.endPosition !== undefined
  ).length;
  const majorityPositional =
    reconciledFields.length > 0 &&
    fieldsWithExplicitPositions / reconciledFields.length >= 0.5;

  // Case A: Positional annex misclassified as CSV
  if (
    family === 'CSV' &&
    (delimiter === 'Ancho fijo' ||
      majorityPositional ||
      (detectedFamilyFromAll === 'TXT' && detectedDelimiter === 'Ancho fijo'))
  ) {
    family = 'TXT';
    delimiter = 'Ancho fijo';
    adjustments.push(
      'Familia ajustada de CSV a TXT (Ancho fijo) por coherencia con las posiciones explícitas / estructura posicional del anexo regulatorio.'
    );
  }
  // Case B: Document/schema evidence clearly indicates another output family
  else if (detectedFamilyFromAll && detectedFamilyFromAll !== family) {
    const hasStrongEvidenceForDetected =
      (detectedFamilyFromAll === 'XML' &&
        ((rawCfg.xmlRootElement || '').trim().length > 0 ||
          /\.xml(\b|$)/i.test(rawCfg.fileNamePattern || '') ||
          /\b(archivo\s+(de\s+salida\s+)?xml|formato\s+(de\s+salida\s+|de\s+entrega\s+)?xml|esquema\s+xsd|entrega\s+en\s+xml)\b/.test(
            normalizePlain(combinedEvidenceText)
          ))) ||
      (detectedFamilyFromAll === 'XBRL' &&
        /xbrl/i.test(`${rawCfg.fileNamePattern || ''} ${combinedEvidenceText}`)) ||
      (detectedFamilyFromAll === 'TXT' &&
        (majorityPositional ||
          /\.txt(\b|$)/i.test(rawCfg.fileNamePattern || '') ||
          /\b(archivo\s+plano|archivo\s+txt|extension\s+\.txt|formato\s+txt|ancho\s+fijo)\b/.test(
            normalizePlain(directSourceText)
          )) &&
        family !== 'XML' &&
        family !== 'XBRL') ||
      (detectedFamilyFromAll === 'CSV' &&
        !majorityPositional &&
        (/\.csv(\b|$)/i.test(rawCfg.fileNamePattern || '') ||
          /\b(archivo\s+csv|formato\s+csv|extension\s+\.csv)\b/.test(
            normalizePlain(directSourceText)
          ))) ||
      (detectedFamilyFromAll === 'XLSX' &&
        (/\.xlsx(\b|$)/i.test(rawCfg.fileNamePattern || '') ||
          /\b(formato\s+(de\s+entrega\s+)?xlsx|archivo\s+de\s+salida\s+excel|libro\s+excel\s+de\s+entrega|extension\s+\.xlsx)\b/.test(
            normalizePlain(directSourceText)
          ))) ||
      (detectedFamilyFromAll === 'AVRO' &&
        /avro/i.test(`${rawCfg.fileNamePattern || ''} ${directSourceText}`));

    if (hasStrongEvidenceForDetected) {
      const prevFamily = family;
      family = detectedFamilyFromAll;
      adjustments.push(
        `Familia técnica alineada de ${prevFamily} a ${family} según las especificaciones físicas detectadas en el paquete normativo.`
      );
    }
  }

  // Reconcile delimiter with resolved family and explicit document text
  if (family === 'XML' || family === 'XBRL' || family === 'XLSX' || family === 'PDF' || family === 'AVRO') {
    if (delimiter !== 'N/A') {
      delimiter = 'N/A';
    }
  } else if (family === 'TXT') {
    if (majorityPositional || detectedDelimiter === 'Ancho fijo') {
      if (delimiter !== 'Ancho fijo') {
        delimiter = 'Ancho fijo';
        adjustments.push(
          'Separador ajustado a "Ancho fijo" para respetar las posiciones exactas de inicio y fin de cada columna.'
        );
      }
    } else if (
      detectedDelimiter &&
      detectedDelimiter !== delimiter &&
      directSourceText.length > 0
    ) {
      delimiter = detectedDelimiter;
      adjustments.push(
        `Separador TXT conciliado a "${delimiter === '\t' ? 'Tabulador' : delimiter}" según lo especificado en los documentos normativos.`
      );
    } else if (!delimiter || delimiter === 'N/A') {
      delimiter = detectedDelimiter || 'Ancho fijo';
      adjustments.push(
        `Separador TXT normalizado a "${delimiter}" en coherencia con el tipo de archivo plano del anexo.`
      );
    }
  } else if (family === 'CSV') {
    if (!delimiter || delimiter === 'N/A' || delimiter === 'Ancho fijo') {
      if (detectedDelimiter && detectedDelimiter !== 'Ancho fijo') {
        delimiter = detectedDelimiter;
        adjustments.push(
          `Separador CSV alineado a "${delimiter === '\t' ? 'Tabulador' : delimiter}" según lo indicado en el análisis del anexo.`
        );
      } else {
        delimiter = ';';
        adjustments.push(
          'Separador CSV normalizado a punto y coma (";") para evitar inconsistencia con "Ancho fijo" o "N/A".'
        );
      }
    } else if (
      detectedDelimiter &&
      detectedDelimiter !== 'Ancho fijo' &&
      detectedDelimiter !== delimiter &&
      directSourceText.length > 0
    ) {
      delimiter = detectedDelimiter;
      adjustments.push(
        `Separador CSV conciliado a "${delimiter === '\t' ? 'Tabulador' : delimiter}" conforme al separador declarado en los documentos normativos.`
      );
    }
  }

  // Reconcile decimal separator against document evidence + CSV comma collision check
  let decimalSeparator: '.' | ',' =
    detectedDecimal && directSourceText.length > 0
      ? detectedDecimal
      : rawCfg.decimalSeparator === ','
      ? ','
      : '.';
  if (detectedDecimal && directSourceText.length > 0 && detectedDecimal !== rawCfg.decimalSeparator) {
    adjustments.push(
      `Separador decimal conciliado a "${detectedDecimal}" según la especificación documental.`
    );
  }
  if (family === 'CSV' && delimiter === ',' && decimalSeparator === ',') {
    decimalSeparator = '.';
    adjustments.push(
      'Separador decimal ajustado a punto (".") para evitar colisión con el separador de columnas coma (",").'
    );
  }

  // Reconcile encoding against direct document/notes evidence
  let encoding = rawCfg.encoding || 'UTF-8';
  if (
    detectedEncoding &&
    directSourceText.length > 0 &&
    detectedEncoding !== encoding &&
    family !== 'AVRO' &&
    family !== 'PDF'
  ) {
    encoding = detectedEncoding;
    adjustments.push(
      `Codificación conciliada a ${encoding} según lo exigido en el paquete normativo.`
    );
  }

  // 3. Reconcile suggestedSections directly with every recordSection / recordTypeCode present in fields
  const sectionMap = new Map<string, InterpretedSectionProposal>();
  const makeSectionKey = (sec: string, code?: string) =>
    `${sec}::${(code || '').trim().toUpperCase()}`;

  for (const sec of rawSections) {
    const key = makeSectionKey(sec.recordSection || 'Detalle', sec.recordTypeCode);
    if (!sectionMap.has(key)) {
      sectionMap.set(key, {
        recordSection: sec.recordSection || 'Detalle',
        recordTypeCode: (sec.recordTypeCode || '').trim(),
        name: (sec.name || '').trim() || sec.recordSection || 'Detalle',
        description: (sec.description || '').trim(),
        evidenceLevel: sec.evidenceLevel || 'Explícito',
        documentLocation: sec.documentLocation || 'Estructura del anexo',
      });
    }
  }

  let addedMissingSections = 0;
  for (const field of reconciledFields) {
    const sec = field.recordSection || 'Detalle';
    const code = (field.recordTypeCode || '').trim();
    const key = makeSectionKey(sec, code);
    if (!sectionMap.has(key)) {
      addedMissingSections += 1;
      sectionMap.set(key, {
        recordSection: sec,
        recordTypeCode: code,
        name: code ? `${sec} (Tipo ${code})` : sec,
        description: `Sección reconstruida directamente desde los campos extraídos del anexo (${sec}).`,
        evidenceLevel: field.evidenceLevel || 'Explícito',
        documentLocation: field.documentLocation || 'Estructura de campos del anexo',
      });
    }
  }

  const reconciledSections = Array.from(sectionMap.values()).sort((a, b) => {
    const wa = SECTION_SORT_WEIGHT[a.recordSection] ?? 9;
    const wb = SECTION_SORT_WEIGHT[b.recordSection] ?? 9;
    if (wa !== wb) return wa - wb;
    return (a.recordTypeCode || '').localeCompare(b.recordTypeCode || '');
  });

  if (addedMissingSections > 0) {
    adjustments.push(
      `Se consolidaron ${addedMissingSections} sección(es) de registro presentes en los campos del anexo (${reconciledSections
        .map((s) => (s.recordTypeCode ? `${s.recordSection} [${s.recordTypeCode}]` : s.recordSection))
        .join(', ')}).`
    );
  }

  // 4. Reconcile header/footer/control totals flags with detected sections + explicit doc rules
  const hasCabeceraSection = reconciledSections.some((s) => s.recordSection === 'Cabecera');
  const hasCierreSection = reconciledSections.some(
    (s) => s.recordSection === 'Cierre / Totales'
  );

  let includeHeader = Boolean(rawCfg.includeHeader);
  if (detectedIncludeHeader !== null && detectedIncludeHeader !== includeHeader) {
    includeHeader = detectedIncludeHeader;
    adjustments.push(
      includeHeader
        ? 'Fila de encabezados activada conforme a lo indicado en la normativa.'
        : 'Fila de encabezados desactivada conforme a la especificación documental.'
    );
  } else if (
    family === 'TXT' &&
    delimiter === 'Ancho fijo' &&
    hasCabeceraSection &&
    detectedIncludeHeader === null &&
    includeHeader
  ) {
    includeHeader = false;
    adjustments.push(
      'Fila de títulos desactivada para archivo TXT de ancho fijo con registro de Cabecera explícito.'
    );
  }

  const hasHeaderRecord = Boolean(rawCfg.hasHeaderRecord || hasCabeceraSection);
  const hasFooterControlRecord = Boolean(rawCfg.hasFooterControlRecord || hasCierreSection);
  const includeFooter = Boolean(rawCfg.includeFooter || hasCierreSection);
  const includeControlTotals = Boolean(
    rawCfg.includeControlTotals || hasCierreSection
  );

  // Align filename extension when family changed
  const alignedFileNamePattern = alignFileNamePatternExtension(
    rawCfg.fileNamePattern || '',
    family
  );

  // 5. Preserve/enhance formatRationale & coherenceSummary so user sees exact alignment
  const existingAssessment = interpretation.sufficiencyAssessment;
  const alignmentNote =
    adjustments.length > 0
      ? ` Ajustes de coherencia aplicados: ${adjustments.join(' ')}`
      : '';

  const updatedInterpretation: NormativeAnnexInterpretation = {
    ...interpretation,
    suggestedOutputConfig: {
      ...rawCfg,
      recommendedFamily: family,
      delimiter,
      encoding,
      decimalSeparator,
      includeHeader,
      fileNamePattern: alignedFileNamePattern,
      hasHeaderRecord,
      hasFooterControlRecord,
      includeFooter,
      includeControlTotals,
    },
    suggestedSections: reconciledSections,
    suggestedFields: reconciledFields,
    ...(existingAssessment
      ? {
          sufficiencyAssessment: {
            ...existingAssessment,
            coherenceSummary: alignmentNote
              ? `${(existingAssessment.coherenceSummary || '').trim()}${alignmentNote}`.trim()
              : existingAssessment.coherenceSummary,
          },
        }
      : {}),
  };

  return {
    interpretation: updatedInterpretation,
    adjustments,
  };
}
