import type {
  ConfiguredOutput,
  FileEncoding,
  OutputType,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import {
  applyDateMask,
  escapeCsvCell,
  recalculateStructureFieldsForFamily,
} from './engine.ts';

export type WizardSeparatorOption = ';' | ',' | '|' | '\t' | 'Ancho fijo';

export interface WizardOutputFormatSettings {
  delimiter: WizardSeparatorOption;
  decimalSeparator: ',' | '.';
  includeHeader: boolean;
  encoding: FileEncoding;
  quoteChar: '"' | "'" | 'Ninguno';
  lineEnding: 'CRLF' | 'LF';
}

export type ColumnPreviewQualityStatus = 'complete' | 'pending' | 'warning';

export interface ColumnTypeBadgeMeta {
  code: string;
  label: string;
  shortLabel: string;
}

export interface ColumnPreviewQuality {
  status: ColumnPreviewQualityStatus;
  label: string;
  reason: string;
}

export function getColumnTypeBadgeMeta(
  dataType: StructureField['dataType']
): ColumnTypeBadgeMeta {
  switch (dataType) {
    case 'Entero':
      return { code: '123', label: 'Número entero', shortLabel: 'Entero' };
    case 'Decimal':
      return { code: '1.2', label: 'Número decimal', shortLabel: 'Decimal' };
    case 'Fecha':
      return { code: 'FEC', label: 'Fecha', shortLabel: 'Fecha' };
    case 'Booleano':
      return { code: 'S/N', label: 'Booleano / Indicador', shortLabel: 'Booleano' };
    case 'Catálogo':
      return { code: 'CAT', label: 'Catálogo / Código', shortLabel: 'Catálogo' };
    default:
      return { code: 'ABC', label: 'Texto / Alfanumérico', shortLabel: 'Texto' };
  }
}

export function evaluateColumnPreviewQuality(
  field: StructureField,
  options?: { isFixedWidth?: boolean }
): ColumnPreviewQuality {
  const isFixedWidth = Boolean(options?.isFixedWidth);
  if (field.evidenceLevel === 'Contradictorio') {
    return {
      status: 'warning',
      label: 'Conflicto',
      reason: 'Existen valores contradictorios entre documentos del anexo para esta columna.',
    };
  }
  if (isFixedWidth && (!Number.isFinite(field.length) || field.length <= 0)) {
    return {
      status: 'warning',
      label: 'Sin longitud',
      reason: 'En formato de ancho fijo esta columna requiere una longitud exacta mayor a cero.',
    };
  }
  if (field.dataType === 'Fecha' && !(field.formatMask || '').trim()) {
    return {
      status: 'warning',
      label: 'Sin máscara',
      reason: 'Defina una máscara de fecha (ej. YYYY-MM-DD o YYYYMMDD) según el anexo.',
    };
  }
  if (
    field.evidenceLevel === 'Pendiente' ||
    (Array.isArray(field.pendingAttributes) && field.pendingAttributes.length > 0)
  ) {
    const attrs = (field.pendingAttributes || []).join(', ');
    return {
      status: 'pending',
      label: 'Pendiente',
      reason: attrs
        ? `Atributos pendientes por confirmar: ${attrs}.`
        : 'Columna con definición parcial pendiente de confirmar.',
    };
  }
  if (field.evidenceLevel === 'Inferido') {
    return {
      status: 'pending',
      label: 'Inferido',
      reason: 'Deducido por TOTALiA® desde el contexto; verifique tipo, longitud y obligatoriedad.',
    };
  }
  if (field.evidenceLevel === 'Explícito') {
    return {
      status: 'complete',
      label: 'Explícito',
      reason: 'Definición explícita verificada en el anexo técnico.',
    };
  }
  return {
    status: 'complete',
    label: 'Definido',
    reason: 'Propiedades técnicas completas para esta columna.',
  };
}

export interface WizardPreviewHeaderToken {
  fieldId: string;
  order: number;
  technicalName: string;
  label: string;
  text: string;
  width: number;
  startPosition: number;
  endPosition: number;
  required: boolean;
  dataType: StructureField['dataType'];
  recordSection: StructureField['recordSection'];
  recordTypeCode?: string;
  formatMask?: string;
  scale?: number;
  evidenceLevel?: StructureField['evidenceLevel'];
  qualityStatus: ColumnPreviewQualityStatus;
  qualityLabel: string;
  qualityReason: string;
  allowedValuesCount: number;
  defaultValue?: string;
}

export interface WizardPreviewCell {
  fieldId: string;
  technicalName: string;
  rawValue: string;
  formattedValue: string;
  width: number;
  startPosition: number;
  endPosition: number;
}

export interface WizardPreviewRow {
  rowNumber: number;
  section: StructureField['recordSection'];
  cells: WizardPreviewCell[];
  serializedLine: string;
}

export interface WizardPreviewSectionSummary {
  section: StructureField['recordSection'];
  count: number;
  recordTypeCode?: string;
}

export interface WizardLivePreviewResult {
  mode: 'delimited' | 'fixed-width' | 'xml' | 'tabular' | 'structured';
  family: TechnicalFamily;
  delimiter: WizardSeparatorOption;
  separatorDisplayLabel: string;
  separatorTokenSymbol: string;
  includeHeader: boolean;
  headerTokens: WizardPreviewHeaderToken[];
  headerLine?: string;
  rows: WizardPreviewRow[];
  serializedLines: string[];
  serializedText: string;
  totalFixedWidth: number;
  characterRuler: string;
  availableSections: WizardPreviewSectionSummary[];
  summaryStats: {
    fieldCount: number;
    totalFieldCount: number;
    requiredCount: number;
    optionalCount: number;
    sectionsCount: number;
    totalFixedWidth: number;
    completeColumnsCount: number;
    pendingOrWarningColumnsCount: number;
  };
}

export const WIZARD_SEPARATOR_OPTIONS: Array<{
  value: WizardSeparatorOption;
  shortLabel: string;
  label: string;
  symbol: string;
}> = [
  { value: ';', shortLabel: ';', label: 'Punto y coma (;)', symbol: ';' },
  { value: ',', shortLabel: ',', label: 'Coma (,)', symbol: ',' },
  { value: '|', shortLabel: '|', label: 'Pipe (|)', symbol: '|' },
  { value: '\t', shortLabel: 'TAB', label: 'Tabulador (TAB)', symbol: '⇥' },
  { value: 'Ancho fijo', shortLabel: 'Fijo', label: 'Ancho fijo posicional', symbol: '║' },
];

export function getSeparatorMetadata(delimiter: WizardSeparatorOption): {
  label: string;
  symbol: string;
} {
  const found = WIZARD_SEPARATOR_OPTIONS.find((opt) => opt.value === delimiter);
  if (found) {
    return { label: found.label, symbol: found.symbol };
  }
  return { label: 'Punto y coma (;)', symbol: ';' };
}

export function familySupportsSeparatorSelection(family: TechnicalFamily): boolean {
  return family === 'CSV' || family === 'TXT';
}

export function getDefaultWizardFormatSettings(
  outputType?: OutputType
): WizardOutputFormatSettings {
  const family: TechnicalFamily = outputType?.family || 'CSV';
  const encoding: FileEncoding =
    outputType?.characterEncoding === 'Binario'
      ? 'Binario'
      : outputType?.characterEncoding === 'ISO-8859-1'
      ? 'ISO-8859-1'
      : outputType?.characterEncoding === 'UTF-8 con BOM'
      ? 'UTF-8 con BOM'
      : 'UTF-8';

  if (family === 'TXT') {
    const isDelimitedTxt = outputType?.txtParams?.mode === 'Delimitado';
    return {
      delimiter: isDelimitedTxt ? '|' : 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: Boolean(outputType?.txtParams?.hasHeaderRecord),
      encoding,
      quoteChar: 'Ninguno',
      lineEnding: outputType?.txtParams?.lineEnding || 'CRLF',
    };
  }

  if (family === 'CSV') {
    return {
      delimiter: outputType?.csvParams?.delimiter || ';',
      decimalSeparator: outputType?.csvParams?.decimalSeparator || '.',
      includeHeader: outputType?.csvParams?.includeHeader ?? true,
      encoding,
      quoteChar: outputType?.csvParams?.quoteChar || '"',
      lineEnding: outputType?.csvParams?.lineEnding || 'CRLF',
    };
  }

  return {
    delimiter: ';',
    decimalSeparator: '.',
    includeHeader: family === 'XLSX' || family === 'PDF',
    encoding: family === 'AVRO' ? 'Binario' : encoding,
    quoteChar: 'Ninguno',
    lineEnding: 'LF',
  };
}

export function extractFormatSettingsFromDraft(
  draft: ConfiguredOutput,
  outputType?: OutputType
): WizardOutputFormatSettings {
  const defaults = getDefaultWizardFormatSettings(outputType);
  const compDelimiter = draft.composition?.delimiter;
  const resolvedDelimiter: WizardSeparatorOption =
    compDelimiter === ';' ||
    compDelimiter === ',' ||
    compDelimiter === '|' ||
    compDelimiter === '\t' ||
    compDelimiter === 'Ancho fijo'
      ? compDelimiter
      : draft.csvParamsOverride?.delimiter || defaults.delimiter;

  return {
    delimiter: resolvedDelimiter,
    decimalSeparator:
      draft.composition?.decimalSeparator ||
      draft.csvParamsOverride?.decimalSeparator ||
      defaults.decimalSeparator,
    includeHeader:
      typeof draft.composition?.includeHeader === 'boolean'
        ? draft.composition.includeHeader
        : typeof draft.csvParamsOverride?.includeHeader === 'boolean'
        ? draft.csvParamsOverride.includeHeader
        : defaults.includeHeader,
    encoding: draft.composition?.encoding || defaults.encoding,
    quoteChar: draft.csvParamsOverride?.quoteChar || defaults.quoteChar,
    lineEnding:
      draft.csvParamsOverride?.lineEnding ||
      draft.txtParamsOverride?.lineEnding ||
      defaults.lineEnding,
  };
}

/**
 * Pure immutable column reordering for the vertical assistant structure editor.
 * Preserves all normative evidence, protection metadata, sections, allowed values,
 * and mappings while updating correlative order and (when applicable) positional spans.
 */
export function reorderWizardFields(
  fields: StructureField[],
  fromIndex: number,
  toIndex: number,
  options: {
    family: TechnicalFamily;
    delimiter?: WizardSeparatorOption;
    preserveExplicitPositions?: boolean;
  }
): StructureField[] {
  if (
    fields.length <= 1 ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= fields.length ||
    toIndex >= fields.length ||
    fromIndex === toIndex
  ) {
    return fields;
  }

  const next = [...fields];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  const isPositional =
    options.delimiter === 'Ancho fijo' ||
    (options.family === 'TXT' && options.delimiter !== ';' && options.delimiter !== ',' && options.delimiter !== '|' && options.delimiter !== '\t');

  if (options.preserveExplicitPositions && !isPositional) {
    return next.map((field, idx) => ({
      ...field,
      order: idx + 1,
    }));
  }

  if (isPositional) {
    // Recalculate contiguous start/end positions per recordSection in the new vertical order
    const cursorBySection = new Map<string, number>();
    return next.map((field, idx) => {
      const sectionKey = field.sectionId || field.recordSection || 'Detalle';
      const len = Math.max(1, field.length || 1);
      const start = cursorBySection.get(sectionKey) ?? 1;
      const end = start + len - 1;
      cursorBySection.set(sectionKey, end + 1);
      return {
        ...field,
        order: idx + 1,
        startPosition: start,
        endPosition: end,
      };
    });
  }

  return recalculateStructureFieldsForFamily(next, options.family);
}

const DEMO_DATES = [
  '2026-11-30',
  '2026-11-29',
  '2026-11-28',
  '2026-11-27',
  '2026-11-26',
  '2026-11-25',
  '2026-11-24',
  '2026-11-23',
  '2026-11-22',
  '2026-11-21',
  '2026-11-20',
  '2026-11-19',
  '2026-11-18',
  '2026-11-17',
  '2026-11-16',
];
const DEMO_NAMES = [
  'BANCO ANDINO S.A.',
  'CORPORACION DEL SUR S.A.',
  'INVERSIONES METROPOLITANAS',
  'COMERCIALIZADORA CENTRAL',
  'INDUSTRIAS DEL PACIFICO',
  'GRUPO FINANCIERO NORTE',
  'SERVICIOS LOGISTICOS LTDA.',
  'ENERGIA Y REDES S.A.S.',
  'CONSTRUCTORA HORIZONTE',
  'AGROINDUSTRIAL DEL VALLE',
  'TECNOLOGIA INTEGRAL S.A.',
  'DISTRIBUIDORA CONTINENTAL',
  'MANUFACTURAS UNIDAS S.A.',
  'HOLDING FINANCIERO SUR',
  'OPERADORA PORTUARIA S.A.',
];
const DEMO_STATUSES = ['VIGENTE', 'ACTIVO', 'NORMAL', 'VENCIDO', 'REESTRUCT', 'CANCELADO'];
const DEMO_DEC_INTS = [
  125400, 84920, 43150, 312780, 9640, 520100, 18750, 64230, 198450, 73200,
  415800, 29310, 154600, 88940, 241070,
];
const DEMO_DEC_FRACS = ['50', '00', '75', '25', '80', '10', '45', '90', '35', '60'];

function generateSyntheticCellValue(
  field: StructureField,
  rowIndex: number,
  decimalSeparator: ',' | '.'
): string {
  const effectiveLength = Math.max(1, field.length || 12);

  if (!field.required && rowIndex % 5 === 4 && !field.defaultValue) {
    return '';
  }

  if (field.defaultValue && field.defaultValue.trim().length > 0) {
    const trimmed = field.defaultValue.trim();
    if (field.dataType === 'Decimal' && /^\d+[.,]\d+$/.test(trimmed)) {
      return trimmed.replace(/[.,]/, decimalSeparator).slice(0, effectiveLength);
    }
    return trimmed.slice(0, effectiveLength);
  }

  if (field.allowedValues && field.allowedValues.length > 0) {
    return field.allowedValues[rowIndex % field.allowedValues.length].slice(0, effectiveLength);
  }

  const key = `${field.technicalName} ${field.label}`.toLowerCase();

  if (field.dataType === 'Fecha') {
    const baseDate = DEMO_DATES[rowIndex % DEMO_DATES.length];
    const mask = (field.formatMask || '').trim();
    const formatted = mask ? applyDateMask(baseDate, mask) : baseDate;
    return formatted.slice(0, effectiveLength);
  }

  if (field.dataType === 'Booleano') {
    const maskUpper = (field.formatMask || '').toUpperCase();
    const truthy = rowIndex % 2 === 0;
    if (maskUpper.includes('1/0') || maskUpper.includes('0/1')) {
      return truthy ? '1' : '0';
    }
    if (maskUpper.includes('TRUE')) {
      return (truthy ? 'true' : 'false').slice(0, effectiveLength);
    }
    return truthy ? 'S' : 'N';
  }

  if (field.dataType === 'Entero') {
    if (key.includes('tipo_reg') || key.includes('tipo_registro')) {
      return String(rowIndex === 0 ? 1 : 2).slice(0, effectiveLength);
    }
    if (key.includes('consecutivo') || key.includes('secuencia') || key.includes('orden')) {
      return String(rowIndex + 1).slice(0, effectiveLength);
    }
    const baseVal = 1001 + rowIndex * 245;
    return String(baseVal).slice(0, effectiveLength);
  }

  if (field.dataType === 'Decimal') {
    const scale = typeof field.scale === 'number' ? Math.max(0, Math.min(4, field.scale)) : 2;
    const intPart = String(DEMO_DEC_INTS[rowIndex % DEMO_DEC_INTS.length]);
    const fracPart =
      scale > 0
        ? DEMO_DEC_FRACS[rowIndex % DEMO_DEC_FRACS.length].padEnd(scale, '0').slice(0, scale)
        : '';
    const candidate = scale > 0 ? `${intPart}${decimalSeparator}${fracPart}` : intPart;
    if (candidate.length <= effectiveLength) {
      return candidate;
    }
    // Fit shorter decimal fields cleanly
    const availInt = Math.max(1, effectiveLength - (scale > 0 ? scale + 1 : 0));
    const trimmedInt = intPart.slice(-availInt);
    return (scale > 0 ? `${trimmedInt}${decimalSeparator}${fracPart}` : trimmedInt).slice(
      0,
      effectiveLength
    );
  }

  if (field.dataType === 'Catálogo') {
    if (key.includes('moneda') || key.includes('divisa')) {
      return ['COP', 'USD', 'EUR'][rowIndex % 3].slice(0, effectiveLength);
    }
    if (key.includes('estado')) {
      return DEMO_STATUSES[rowIndex % DEMO_STATUSES.length].slice(0, effectiveLength);
    }
    return `CAT${String(rowIndex + 1).padStart(2, '0')}`.slice(0, effectiveLength);
  }

  // Texto / Registro
  if (key.includes('obligacion') || key.includes('credito') || key.includes('operacion')) {
    return `OBL-2026-${String(rowIndex + 1).padStart(3, '0')}`.slice(0, effectiveLength);
  }
  if (key.includes('nit') || key.includes('ruc') || key.includes('ident') || key.includes('doc')) {
    return `900100${String(201 + rowIndex).padStart(3, '0')}`.slice(0, effectiveLength);
  }
  if (key.includes('entidad') || key.includes('codigo')) {
    return `ENT${String(rowIndex + 1).padStart(3, '0')}`.slice(0, effectiveLength);
  }
  if (key.includes('nombre') || key.includes('razon') || key.includes('titular')) {
    return DEMO_NAMES[rowIndex % DEMO_NAMES.length].slice(0, effectiveLength);
  }
  if (key.includes('estado')) {
    return DEMO_STATUSES[rowIndex % DEMO_STATUSES.length].slice(0, effectiveLength);
  }
  if (key.includes('moneda') || key.includes('divisa')) {
    return ['COP', 'USD', 'EUR'][rowIndex % 3].slice(0, effectiveLength);
  }

  const baseWord = (field.technicalName || 'dato')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  return `${baseWord || 'VAL'}_${String(rowIndex + 1).padStart(2, '0')}`.slice(0, effectiveLength);
}

function formatFixedWidthCell(raw: string, field: StructureField, width: number): string {
  const padChar =
    field.paddingChar === '0'
      ? '0'
      : field.paddingChar === ' '
      ? ' '
      : field.paddingChar === 'Ninguno'
      ? ' '
      : field.dataType === 'Entero' || field.dataType === 'Decimal'
      ? '0'
      : ' ';
  const alignRight =
    field.alignment === 'Derecha' ||
    (field.alignment !== 'Izquierda' &&
      (field.dataType === 'Entero' || field.dataType === 'Decimal'));
  const clipped = raw.slice(0, width);
  return alignRight ? clipped.padStart(width, padChar) : clipped.padEnd(width, padChar);
}

function buildCharacterRuler(totalWidth: number): string {
  if (totalWidth <= 0) return '';
  const capped = Math.min(totalWidth, 320);
  let ruler = '';
  for (let i = 1; i <= capped; i++) {
    if (i === 1) {
      ruler += '1';
    } else if (i % 10 === 0) {
      const label = String(i);
      if (ruler.length >= label.length - 1) {
        ruler = ruler.slice(0, ruler.length - (label.length - 1)) + label;
      } else {
        ruler += '|';
      }
    } else if (i % 5 === 0) {
      ruler += '+';
    } else {
      ruler += '.';
    }
  }
  return ruler;
}

function escapeXmlSampleText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Computes how many sample rows should be rendered so the live preview fills
 * at least the vertical height of the left columns panel.
 */
export function computeRecommendedPreviewRows(params: {
  columnsPanelHeightPx?: number;
  fieldCount: number;
  isExpanded?: boolean;
  includeHeader?: boolean;
}): number {
  if (params.isExpanded) {
    return Math.max(18, Math.min(25, Math.max(18, params.fieldCount * 2)));
  }
  const lineHeightPx = 22;
  const overheadPx = params.includeHeader ? 92 : 68;
  const measuredHeight =
    typeof params.columnsPanelHeightPx === 'number' && params.columnsPanelHeightPx > 180
      ? params.columnsPanelHeightPx
      : Math.max(360, Math.min(520, params.fieldCount * 88 + 90));
  const rowsToMatchHeight = Math.ceil(Math.max(180, measuredHeight - overheadPx) / lineHeightPx);
  return Math.max(10, Math.min(25, rowsToMatchHeight));
}

/**
 * Generates an instantaneous approximate output preview synchronized with the vertical
 * column order and technical annex format settings (separator, header, decimals, etc.).
 */
export function buildWizardLiveOutputPreview(params: {
  fields: StructureField[];
  family: TechnicalFamily;
  settings: WizardOutputFormatSettings;
  outputName?: string;
  sampleRowCount?: number;
  sectionFilter?: string;
}): WizardLivePreviewResult {
  const { fields, family, settings, sectionFilter } = params;
  const sampleRowCount = Math.max(1, Math.min(25, params.sampleRowCount ?? 12));
  const allOrdered = [...fields].sort((a, b) => a.order - b.order);

  const sectionCountsMap = new Map<
    StructureField['recordSection'],
    { count: number; recordTypeCode?: string }
  >();
  for (const f of allOrdered) {
    const sec = f.recordSection || 'Detalle';
    const current = sectionCountsMap.get(sec);
    if (current) {
      current.count += 1;
      if (!current.recordTypeCode && f.recordTypeCode) {
        current.recordTypeCode = f.recordTypeCode;
      }
    } else {
      sectionCountsMap.set(sec, { count: 1, recordTypeCode: f.recordTypeCode });
    }
  }
  const availableSections: WizardPreviewSectionSummary[] = Array.from(
    sectionCountsMap.entries()
  ).map(([section, meta]) => ({
    section,
    count: meta.count,
    recordTypeCode: meta.recordTypeCode,
  }));

  const ordered =
    sectionFilter && sectionFilter !== 'ALL'
      ? allOrdered.filter((f) => (f.recordSection || 'Detalle') === sectionFilter)
      : allOrdered;

  const isFixedWidth =
    (family === 'TXT' || family === 'CSV') && settings.delimiter === 'Ancho fijo';
  const mode: WizardLivePreviewResult['mode'] =
    family === 'XML' || family === 'XBRL'
      ? 'xml'
      : family === 'XLSX' || family === 'PDF'
      ? 'tabular'
      : family === 'AVRO'
      ? 'structured'
      : isFixedWidth
      ? 'fixed-width'
      : 'delimited';

  const sepMeta = getSeparatorMetadata(settings.delimiter);
  const effectiveSep =
    settings.delimiter === 'Ancho fijo' ? '' : settings.delimiter;

  let runningPos = 1;
  const headerTokens: WizardPreviewHeaderToken[] = ordered.map((f, idx) => {
    const width = Math.max(1, Math.min(60, f.length || 12));
    const startPosition =
      typeof f.startPosition === 'number' && f.startPosition > 0 ? f.startPosition : runningPos;
    const endPosition =
      typeof f.endPosition === 'number' && f.endPosition >= startPosition
        ? f.endPosition
        : startPosition + width - 1;
    runningPos = endPosition + 1;

    const headerText = isFixedWidth
      ? f.technicalName.slice(0, width).padEnd(width, ' ')
      : f.technicalName;

    const quality = evaluateColumnPreviewQuality(f, { isFixedWidth });

    return {
      fieldId: f.id,
      order: f.order || idx + 1,
      technicalName: f.technicalName,
      label: f.label,
      text: headerText,
      width,
      startPosition,
      endPosition,
      required: f.required,
      dataType: f.dataType,
      recordSection: f.recordSection,
      recordTypeCode: f.recordTypeCode,
      formatMask: f.formatMask,
      scale: f.scale,
      evidenceLevel: f.evidenceLevel,
      qualityStatus: quality.status,
      qualityLabel: quality.label,
      qualityReason: quality.reason,
      allowedValuesCount: Array.isArray(f.allowedValues) ? f.allowedValues.length : 0,
      defaultValue: f.defaultValue,
    };
  });

  const totalFixedWidth = ordered.reduce((acc, f) => acc + Math.max(1, f.length || 1), 0);
  const previewRulerWidth = headerTokens.reduce((acc, t) => acc + t.width, 0);

  let headerLine: string | undefined;
  if (settings.includeHeader && ordered.length > 0 && (mode === 'delimited' || mode === 'fixed-width')) {
    if (mode === 'fixed-width') {
      headerLine = headerTokens.map((t) => t.text).join('');
    } else {
      headerLine = headerTokens
        .map((t) =>
          family === 'CSV'
            ? escapeCsvCell(t.technicalName, effectiveSep, settings.quoteChar)
            : t.technicalName
        )
        .join(effectiveSep);
    }
  }

  const rows: WizardPreviewRow[] = [];
  if (ordered.length > 0) {
    for (let r = 0; r < sampleRowCount; r++) {
      let rowPos = 1;
      const cells: WizardPreviewCell[] = ordered.map((f) => {
        const width = Math.max(1, Math.min(60, f.length || 12));
        const rawValue = generateSyntheticCellValue(f, r, settings.decimalSeparator);
        const startPosition =
          typeof f.startPosition === 'number' && f.startPosition > 0 ? f.startPosition : rowPos;
        const endPosition =
          typeof f.endPosition === 'number' && f.endPosition >= startPosition
            ? f.endPosition
            : startPosition + width - 1;
        rowPos = endPosition + 1;

        let formattedValue = rawValue;
        if (mode === 'fixed-width') {
          formattedValue = formatFixedWidthCell(rawValue, f, width);
        } else if (mode === 'delimited' && family === 'CSV') {
          formattedValue = escapeCsvCell(rawValue, effectiveSep, settings.quoteChar);
        }

        return {
          fieldId: f.id,
          technicalName: f.technicalName,
          rawValue,
          formattedValue,
          width,
          startPosition,
          endPosition,
        };
      });

      let serializedLine = '';
      if (mode === 'xml') {
        const tag = family === 'XBRL' ? 'xbrli:fact' : 'Registro';
        const inner = cells
          .map(
            (c) => `<${c.technicalName}>${escapeXmlSampleText(c.rawValue)}</${c.technicalName}>`
          )
          .join('');
        serializedLine = `<${tag}>${inner}</${tag}>`;
      } else if (mode === 'structured') {
        const obj: Record<string, string> = {};
        for (const c of cells) {
          obj[c.technicalName] = c.rawValue;
        }
        serializedLine = JSON.stringify(obj);
      } else if (mode === 'fixed-width') {
        serializedLine = cells.map((c) => c.formattedValue).join('');
      } else {
        serializedLine = cells.map((c) => c.formattedValue).join(effectiveSep);
      }

      rows.push({
        rowNumber: r + 1,
        section: ordered[0]?.recordSection || 'Detalle',
        cells,
        serializedLine,
      });
    }
  }

  const serializedLines: string[] = [];
  if (headerLine) serializedLines.push(headerLine);
  for (const row of rows) {
    serializedLines.push(row.serializedLine);
  }

  const sectionsSet = new Set(allOrdered.map((f) => f.recordSection));
  const requiredCount = ordered.filter((f) => f.required).length;
  const completeColumnsCount = headerTokens.filter(
    (t) => t.qualityStatus === 'complete'
  ).length;
  const pendingOrWarningColumnsCount = headerTokens.length - completeColumnsCount;

  return {
    mode,
    family,
    delimiter: settings.delimiter,
    separatorDisplayLabel:
      mode === 'xml'
        ? family === 'XBRL'
          ? 'Taxonomía XBRL'
          : 'Etiquetas XML'
        : mode === 'tabular'
        ? family === 'XLSX'
          ? 'Columnas hoja XLSX'
          : 'Tabla estructurada PDF'
        : mode === 'structured'
        ? 'Esquema AVRO (JSON)'
        : sepMeta.label,
    separatorTokenSymbol: sepMeta.symbol,
    includeHeader: settings.includeHeader,
    headerTokens,
    headerLine,
    rows,
    serializedLines,
    serializedText: serializedLines.join(settings.lineEnding === 'CRLF' ? '\r\n' : '\n'),
    totalFixedWidth,
    characterRuler: mode === 'fixed-width' ? buildCharacterRuler(previewRulerWidth) : '',
    availableSections,
    summaryStats: {
      fieldCount: ordered.length,
      totalFieldCount: allOrdered.length,
      requiredCount,
      optionalCount: ordered.length - requiredCount,
      sectionsCount: sectionsSet.size,
      totalFixedWidth,
      completeColumnsCount,
      pendingOrWarningColumnsCount,
    },
  };
}

export type WizardPreviewExportKind = 'sample-file' | 'visual-reference-html';

export interface WizardPreviewExportPayload {
  fileName: string;
  mimeType: string;
  content: string;
  rowCount: number;
}

function sanitizeExportSlug(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'salida_regulatoria';
}

/**
 * Builds an exportable sample file or a self-contained visual reference HTML sheet
 * directly from the assistant's live structure and format settings.
 */
export function buildWizardPreviewExportPayload(params: {
  fields: StructureField[];
  family: TechnicalFamily;
  settings: WizardOutputFormatSettings;
  outputName: string;
  outputCode?: string;
  jurisdiction?: string;
  regulator?: string;
  kind: WizardPreviewExportKind;
  sampleRowCount?: number;
}): WizardPreviewExportPayload {
  const { fields, family, settings, outputName, outputCode, jurisdiction, regulator, kind } = params;
  const slug = sanitizeExportSlug(outputCode || outputName);
  const preview = buildWizardLiveOutputPreview({
    fields,
    family,
    settings,
    outputName,
    sampleRowCount: Math.max(10, Math.min(25, params.sampleRowCount ?? 15)),
  });

  if (kind === 'sample-file') {
    const eol = settings.lineEnding === 'CRLF' ? '\r\n' : '\n';
    const bomPrefix = settings.encoding === 'UTF-8 con BOM' ? '\uFEFF' : '';

    if (family === 'XML' || family === 'XBRL') {
      const rootTag = family === 'XBRL' ? 'xbrli:xbrl' : 'ReporteRegulatorio';
      const body = preview.rows.map((r) => `  ${r.serializedLine}`).join(eol);
      const xmlDoc = `<?xml version="1.0" encoding="${
        settings.encoding === 'ISO-8859-1' ? 'ISO-8859-1' : 'UTF-8'
      }"?>${eol}<${rootTag} codigo="${escapeXmlSampleText(outputCode || slug)}">${eol}${body}${eol}</${rootTag}>${eol}`;
      return {
        fileName: `${slug}_muestra.${family.toLowerCase()}`,
        mimeType: 'application/xml;charset=utf-8',
        content: bomPrefix + xmlDoc,
        rowCount: preview.rows.length,
      };
    }

    if (family === 'AVRO') {
      const jsonDoc = JSON.stringify(
        {
          outputCode: outputCode || slug,
          outputName,
          family: 'AVRO',
          sampleRecords: preview.rows.map((r) => JSON.parse(r.serializedLine)),
        },
        null,
        2
      );
      return {
        fileName: `${slug}_muestra.avro.json`,
        mimeType: 'application/json;charset=utf-8',
        content: jsonDoc,
        rowCount: preview.rows.length,
      };
    }

    if (family === 'XLSX' || family === 'PDF') {
      // Tabular CSV representation compatible with Excel for instant inspection
      const header = preview.headerTokens.map((t) => escapeCsvCell(t.technicalName, ';', '"')).join(';');
      const dataLines = preview.rows.map((r) =>
        r.cells.map((c) => escapeCsvCell(c.rawValue, ';', '"')).join(';')
      );
      const lines = settings.includeHeader ? [header, ...dataLines] : dataLines;
      return {
        fileName: `${slug}_muestra_${family.toLowerCase()}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        content: '\uFEFF' + lines.join(eol) + eol,
        rowCount: preview.rows.length,
      };
    }

    const ext =
      settings.delimiter === 'Ancho fijo'
        ? 'txt'
        : settings.delimiter === '\t'
        ? 'tsv'
        : family === 'TXT'
        ? 'txt'
        : 'csv';
    const mimeType = ext === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
    return {
      fileName: `${slug}_muestra.${ext}`,
      mimeType,
      content: bomPrefix + preview.serializedText + eol,
      rowCount: preview.rows.length,
    };
  }

  // Self-contained printable visual reference HTML sheet
  const ordered = [...fields].sort((a, b) => a.order - b.order);
  const columnsRowsHtml = ordered
    .map((f, idx) => {
      const posLabel =
        preview.mode === 'fixed-width' && f.startPosition && f.endPosition
          ? `${f.startPosition}–${f.endPosition}`
          : '—';
      const formatExtras = [
        f.formatMask ? `Máscara: ${f.formatMask}` : '',
        f.dataType === 'Decimal' && typeof f.scale === 'number' ? `Escala: ${f.scale}` : '',
        preview.mode === 'fixed-width'
          ? `Alineación: ${f.alignment || 'Auto'} · Relleno: ${
              f.paddingChar === '0' ? 'Cero (0)' : 'Espacio'
            }`
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return `<tr>
        <td class="mono num">${String(idx + 1).padStart(2, '0')}</td>
        <td><strong>${escapeHtmlText(f.label)}</strong><div class="sub mono">${escapeHtmlText(
        f.technicalName
      )}</div></td>
        <td>${escapeHtmlText(f.dataType)}</td>
        <td class="mono num">${f.length}</td>
        <td class="mono num">${escapeHtmlText(posLabel)}</td>
        <td>${f.required ? 'Sí' : 'Opcional'}</td>
        <td class="sub">${escapeHtmlText(formatExtras || 'Estándar')}</td>
      </tr>`;
    })
    .join('\n');

  const previewLinesHtml = preview.serializedLines
    .map((line, idx) => {
      const tag =
        preview.includeHeader && idx === 0 && (preview.mode === 'delimited' || preview.mode === 'fixed-width')
          ? 'ENC'
          : String(preview.includeHeader && (preview.mode === 'delimited' || preview.mode === 'fixed-width') ? idx : idx + 1).padStart(2, '0');
      return `<div class="code-line"><span class="ln">${tag}</span><span>${escapeHtmlText(line)}</span></div>`;
    })
    .join('\n');

  const rulerHtml =
    preview.mode === 'fixed-width' && preview.characterRuler
      ? `<div class="code-line ruler"><span class="ln">POS</span><span>${escapeHtmlText(
          preview.characterRuler
        )}</span></div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Referencia visual — ${escapeHtmlText(outputName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 28px; }
    .sheet { max-width: 1120px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
    .hdr { background: #0f1f38; color: #ffffff; padding: 18px 24px; display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .hdr h1 { margin: 0; font-size: 17px; font-weight: 700; }
    .hdr .meta { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #cbd5e1; }
    .sec { padding: 18px 24px; border-bottom: 1px solid #e2e8f0; }
    .sec h2 { margin: 0 0 12px 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; font-size: 12px; }
    .kv dt { color: #64748b; font-size: 11px; margin-bottom: 2px; }
    .kv dd { margin: 0; font-weight: 600; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; font-size: 11px; color: #475569; border-bottom: 1px solid #cbd5e1; padding: 7px 8px; background: #f8fafc; }
    td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .num { font-variant-numeric: tabular-nums; text-align: right; }
    .sub { font-size: 11px; color: #64748b; }
    .code { background: #0f172a; color: #f1f5f9; border-radius: 6px; padding: 14px 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; line-height: 1.55; overflow-x: auto; }
    .code-line { display: flex; gap: 12px; white-space: pre; }
    .code-line.ruler { color: #94a3b8; border-bottom: 1px solid #1e293b; padding-bottom: 6px; margin-bottom: 6px; }
    .ln { color: #64748b; width: 30px; text-align: right; flex-shrink: 0; user-select: none; }
    .ft { padding: 12px 24px; background: #f8fafc; color: #64748b; font-size: 11px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div>
        <h1>${escapeHtmlText(outputName)}</h1>
        <div class="meta" style="margin-top:4px;">Referencia visual aproximada de estructura y formato de salida</div>
      </div>
      <div class="meta">${escapeHtmlText(outputCode || slug)} · ${escapeHtmlText(family)}</div>
    </div>
    <div class="sec">
      <h2>Parámetros de serialización</h2>
      <dl class="grid">
        <div class="kv"><dt>Familia / Formato</dt><dd class="mono">${escapeHtmlText(family)}</dd></div>
        <div class="kv"><dt>Separador</dt><dd>${escapeHtmlText(preview.separatorDisplayLabel)}</dd></div>
        <div class="kv"><dt>Codificación / Fin línea</dt><dd class="mono">${escapeHtmlText(settings.encoding)} · ${escapeHtmlText(settings.lineEnding)}</dd></div>
        <div class="kv"><dt>Decimal / Encabezados</dt><dd>Decimal "${escapeHtmlText(settings.decimalSeparator)}" · ${settings.includeHeader ? 'Con encabezado' : 'Sin encabezado'}</dd></div>
        <div class="kv"><dt>Jurisdicción</dt><dd>${escapeHtmlText(jurisdiction || 'No especificada')}</dd></div>
        <div class="kv"><dt>Entidad receptora</dt><dd>${escapeHtmlText(regulator || 'Sin entidad reguladora')}</dd></div>
        <div class="kv"><dt>Total columnas</dt><dd class="mono">${ordered.length} (${preview.summaryStats.requiredCount} oblig.)</dd></div>
        <div class="kv"><dt>Ancho total posicional</dt><dd class="mono">${preview.totalFixedWidth} car.</dd></div>
      </dl>
    </div>
    <div class="sec">
      <h2>Estructura de columnas (orden vertical → izquierda a derecha)</h2>
      <table>
        <thead>
          <tr>
            <th style="width:36px;">#</th>
            <th>Columna / Nombre técnico</th>
            <th>Tipo</th>
            <th style="text-align:right;">Long.</th>
            <th style="text-align:right;">Posición</th>
            <th>Oblig.</th>
            <th>Ajustes de formato</th>
          </tr>
        </thead>
        <tbody>
          ${columnsRowsHtml}
        </tbody>
      </table>
    </div>
    <div class="sec">
      <h2>Muestra aproximada del formato de salida (${preview.rows.length} filas sintéticas)</h2>
      <div class="code">
        ${rulerHtml}
        ${previewLinesHtml}
      </div>
    </div>
    <div class="ft">
      <span>Generado desde el Asistente de configuración de salidas · Datos sintéticos de referencia</span>
      <span class="mono">${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
    </div>
  </div>
</body>
</html>`;

  return {
    fileName: `${slug}_referencia_visual.html`,
    mimeType: 'text/html;charset=utf-8',
    content: html,
    rowCount: preview.rows.length,
  };
}

