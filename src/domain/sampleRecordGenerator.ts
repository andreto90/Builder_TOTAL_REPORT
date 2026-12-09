import type {
  ConfiguredOutput,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import {
  applyDateMask,
  escapeCsvCell,
  measureFieldLength,
} from './engine.ts';

export interface SampleRecordAssumption {
  fieldTechnicalName: string;
  attribute: string;
  assumptionApplied: string;
  isDemonstrativeFallback: boolean;
}

export interface SampleValidationIssue {
  recordIndex: number;
  section: StructureField['recordSection'];
  fieldTechnicalName: string;
  severity: 'Bloqueante' | 'Advertencia';
  code:
    | 'REQUIRED_MISSING'
    | 'LENGTH_EXCEEDED'
    | 'FIXED_WIDTH_MISMATCH'
    | 'ALLOWED_VALUE_MISMATCH'
    | 'DECIMAL_FORMAT_INVALID'
    | 'PENDING_DEFINITION';
  message: string;
}

export interface GeneratedSampleRecord {
  recordIndex: number;
  section: StructureField['recordSection'];
  sectionId?: string;
  recordTypeCode?: string;
  values: Record<string, string>;
  formattedValues: Record<string, string>;
  serializedLine: string;
  isDemonstrative: true;
}

export interface SampleRecordBatchResult {
  artifactKind: 'DEMO_SAMPLE_RECORD';
  isRegulatoryDeliveryFile: false;
  disclaimer: string;
  seed: number;
  family: TechnicalFamily;
  delimiter: string;
  decimalSeparator: ',' | '.';
  records: GeneratedSampleRecord[];
  headerLine?: string;
  footerLine?: string;
  serializedPreviewLines: string[];
  serializedPreviewText: string;
  assumptions: SampleRecordAssumption[];
  validationSummary: {
    allValid: boolean;
    blockingCount: number;
    warningCount: number;
    issues: SampleValidationIssue[];
  };
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) seeded from a numeric or string seed.
 * Guarantees 100% reproducible sample records across executions.
 */
function normalizeSeed(seed?: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.floor(seed) >>> 0) || 20260501;
  }
  if (typeof seed === 'string' && seed.trim().length > 0) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 20260501;
  }
  return 20260501;
}

function createDeterministicRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYNTHETIC_DEMO_DATES = [
  '2026-03-31',
  '2026-04-30',
  '2026-05-31',
  '2026-06-30',
  '2026-07-31',
];

const SYNTHETIC_DEMO_WORDS = [
  'DEMO',
  'MUESTRA',
  'PRUEBA',
  'ENTIDAD',
  'OPERACION',
  'CARTERA',
  'REGISTRO',
];

/**
 * Extracts explicit IN(...) allowed values from a validation rule if the field itself
 * does not list allowedValues directly.
 */
function extractAllowedValuesFromRules(
  fieldTechnicalName: string,
  rules: OutputValidationRule[]
): string[] {
  const found: string[] = [];
  for (const r of rules) {
    if (!r.enabled) continue;
    if (
      r.targetFieldOrRole.toLowerCase() !== fieldTechnicalName.toLowerCase() &&
      r.targetFieldOrRole !== '*'
    ) {
      continue;
    }
    const inMatch = r.conditionExpression.match(/\bIN\s*\(([^)]+)\)/i);
    if (inMatch) {
      const items = inMatch[1]
        .split(/[,;|]/)
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
      for (const item of items) {
        if (!found.includes(item)) found.push(item);
      }
    }
  }
  return found;
}

function hasPositiveRuleForField(
  fieldTechnicalName: string,
  rules: OutputValidationRule[]
): boolean {
  return rules.some(
    (r) =>
      r.enabled &&
      (r.targetFieldOrRole.toLowerCase() === fieldTechnicalName.toLowerCase() ||
        r.targetFieldOrRole === '*') &&
      />\s*0|\bPOSITIVO\b|\bMAYOR_QUE_CERO\b/i.test(r.conditionExpression)
  );
}

function buildDeterministicFieldValue(params: {
  field: StructureField;
  rowIdx: number;
  rng: () => number;
  decimalSeparator: ',' | '.';
  rules: OutputValidationRule[];
  assumptions: SampleRecordAssumption[];
  recordedAssumptionKeys: Set<string>;
}): { raw: string; effectiveLength: number } {
  const {
    field,
    rowIdx,
    rng,
    decimalSeparator,
    rules,
    assumptions,
    recordedAssumptionKeys,
  } = params;

  const recordAssumption = (attribute: string, assumptionApplied: string) => {
    const key = `${field.technicalName}|${attribute}`;
    if (!recordedAssumptionKeys.has(key)) {
      recordedAssumptionKeys.add(key);
      assumptions.push({
        fieldTechnicalName: field.technicalName,
        attribute,
        assumptionApplied,
        isDemonstrativeFallback: true,
      });
    }
  };

  const isLengthPending =
    !field.length || field.length <= 0 || Boolean(field.pendingAttributes?.includes('length'));
  const effectiveLength = isLengthPending
    ? field.dataType === 'Fecha'
      ? 10
      : field.dataType === 'Booleano'
      ? 1
      : field.dataType === 'Entero'
      ? 6
      : field.dataType === 'Decimal'
      ? 12
      : 12
    : field.length;

  if (isLengthPending) {
    recordAssumption(
      'length',
      `Longitud pendiente en la norma; se aplicó longitud demostrativa temporal de ${effectiveLength} caracteres solo para vista previa.`
    );
  }

  // Optional fields: leave empty on the 3rd row (index 2) to demonstrate optionality cleanly
  if (!field.required && rowIdx === 2 && !field.defaultValue) {
    return { raw: '', effectiveLength };
  }

  // Explicit default value if non-empty and within length
  if (field.defaultValue && field.defaultValue.trim().length > 0) {
    return {
      raw: field.defaultValue.trim().slice(0, effectiveLength),
      effectiveLength,
    };
  }

  // Explicit allowedValues on field or extracted from validation rules
  const fieldAllowed =
    field.allowedValues && field.allowedValues.length > 0
      ? field.allowedValues
      : extractAllowedValuesFromRules(field.technicalName, rules);

  if (fieldAllowed.length > 0) {
    const chosen = fieldAllowed[rowIdx % fieldAllowed.length];
    return {
      raw: chosen.slice(0, effectiveLength),
      effectiveLength,
    };
  }

  const techLower = field.technicalName.toLowerCase();

  if (field.dataType === 'Catálogo') {
    recordAssumption(
      'allowedValues',
      'Catálogo sin lista de valores permitidos documentada; se generó código demostrativo sintético.'
    );
    const code = `C${String((rowIdx + 1) * 10).padStart(2, '0')}`;
    return { raw: code.slice(0, effectiveLength), effectiveLength };
  }

  if (field.dataType === 'Fecha') {
    const baseIsoDate =
      SYNTHETIC_DEMO_DATES[(rowIdx + Math.floor(rng() * SYNTHETIC_DEMO_DATES.length)) % SYNTHETIC_DEMO_DATES.length];
    const mask = (field.formatMask || '').trim();
    if (!mask) {
      recordAssumption(
        'formatMask',
        'Máscara de fecha no especificada en la norma; se utilizó formato ISO demostrativo YYYY-MM-DD.'
      );
      return { raw: baseIsoDate.slice(0, effectiveLength), effectiveLength };
    }
    const masked = applyDateMask(baseIsoDate, mask);
    return { raw: masked.slice(0, effectiveLength), effectiveLength };
  }

  if (field.dataType === 'Booleano') {
    const maskUpper = (field.formatMask || '').toUpperCase();
    const truthy = rowIdx % 2 === 0;
    let val = truthy ? 'S' : 'N';
    if (maskUpper.includes('1/0') || maskUpper.includes('0/1')) {
      val = truthy ? '1' : '0';
    } else if (maskUpper.includes('TRUE')) {
      val = truthy ? 'true' : 'false';
    }
    return { raw: val.slice(0, effectiveLength), effectiveLength };
  }

  if (field.dataType === 'Entero') {
    const mustBePositive = hasPositiveRuleForField(field.technicalName, rules);
    const maxDigits = Math.max(1, Math.min(9, effectiveLength));
    const maxVal = Math.pow(10, maxDigits) - 1;
    const minVal = mustBePositive ? 1 : 0;
    const sampleInt =
      techLower.includes('tipo_reg') || techLower.includes('registro')
        ? Math.min(maxVal, rowIdx + 1)
        : Math.min(
            maxVal,
            Math.max(minVal, Math.floor(rng() * Math.min(maxVal, 9999)) + rowIdx + 1)
          );
    return { raw: String(sampleInt).slice(0, effectiveLength), effectiveLength };
  }

  if (field.dataType === 'Decimal') {
    const scalePending =
      field.scale === undefined || Boolean(field.pendingAttributes?.includes('scale'));
    const precisionPending =
      !field.precision ||
      field.precision <= 0 ||
      Boolean(field.pendingAttributes?.includes('precision'));

    const scale = scalePending ? 2 : Math.max(0, Math.min(6, field.scale!));
    if (scalePending) {
      recordAssumption(
        'scale',
        'Escala decimal no documentada en la norma; se usaron 2 decimales demostrativos.'
      );
    }
    const maxTotalChars = Math.max(scale + 2, effectiveLength);
    const precision = precisionPending
      ? Math.max(scale + 1, Math.min(12, maxTotalChars - (scale > 0 ? 1 : 0)))
      : field.precision!;
    if (precisionPending) {
      recordAssumption(
        'precision',
        `Precisión decimal no documentada en la norma; se asumió precisión demostrativa de ${precision} dígitos.`
      );
    }

    const intDigitsAllowed = Math.max(
      1,
      Math.min(7, precision - scale, maxTotalChars - (scale > 0 ? scale + 1 : 0))
    );
    const maxIntPart = Math.pow(10, intDigitsAllowed) - 1;
    const baseInt = Math.max(
      1,
      Math.min(maxIntPart, Math.floor(rng() * Math.min(maxIntPart, 50000)) + (rowIdx + 1) * 100)
    );
    const fracPart =
      scale > 0
        ? String(Math.floor(rng() * Math.pow(10, scale))).padStart(scale, '0')
        : '';
    const rawNum =
      scale > 0 ? `${baseInt}${decimalSeparator}${fracPart}` : String(baseInt);
    return { raw: rawNum.slice(0, effectiveLength), effectiveLength };
  }

  // Texto or Registro / Grupo (strictly synthetic non-confidential values)
  if (techLower.includes('nit') || techLower.includes('ruc') || techLower.includes('ident')) {
    const idBase = `900000${String(101 + rowIdx).padStart(3, '0')}`;
    return { raw: idBase.slice(0, effectiveLength), effectiveLength };
  }
  if (techLower.includes('entidad') || techLower.includes('codigo')) {
    const entCode = `ENT${String(rowIdx + 1).padStart(3, '0')}`;
    return { raw: entCode.slice(0, effectiveLength), effectiveLength };
  }
  if (techLower.includes('moneda') || techLower.includes('divisa')) {
    const currencies = ['COP', 'USD', 'PEN', 'EUR'];
    return { raw: currencies[rowIdx % currencies.length].slice(0, effectiveLength), effectiveLength };
  }

  const word = SYNTHETIC_DEMO_WORDS[rowIdx % SYNTHETIC_DEMO_WORDS.length];
  const synthetic = `${word}_${String(rowIdx + 1).padStart(2, '0')}`;
  return { raw: synthetic.slice(0, effectiveLength), effectiveLength };
}

function formatFieldForFamily(
  rawValue: string,
  field: StructureField,
  effectiveLength: number,
  family: TechnicalFamily,
  isFixedWidth: boolean
): string {
  if (!isFixedWidth && family !== 'TXT') {
    return rawValue;
  }
  if (!isFixedWidth) {
    return rawValue;
  }
  const pad = field.paddingChar === '0' ? '0' : ' ';
  const trimmed = rawValue.slice(0, effectiveLength);
  if (field.alignment === 'Derecha') {
    return trimmed.padStart(effectiveLength, pad);
  }
  return trimmed.padEnd(effectiveLength, pad);
}

/**
 * Generates deterministic demonstrative sample records directly from a normalized
 * ConfiguredOutput so the user (and future visual diagrammer) can inspect concrete
 * examples without ever producing or confusing them with real regulatory files.
 */
export function generateDeterministicSampleRecords(params: {
  output: ConfiguredOutput;
  family: TechnicalFamily;
  seed?: number | string;
  detailRowCount?: number;
}): SampleRecordBatchResult {
  const { output, family, detailRowCount = 3 } = params;
  const seed = normalizeSeed(params.seed);
  const rng = createDeterministicRng(seed);

  const count = Math.max(1, Math.min(10, Math.floor(detailRowCount)));
  const delimiter = output.composition.delimiter || ';';
  const decimalSeparator = output.composition.decimalSeparator || '.';
  const isFixedWidth =
    family === 'TXT' &&
    (delimiter === 'Ancho fijo' || output.txtParamsOverride?.mode === 'Ancho fijo');

  const sortedFields = [...output.fields].sort((a, b) => a.order - b.order);
  const headerFields = sortedFields.filter((f) => f.recordSection === 'Cabecera');
  const detailFields = sortedFields.filter(
    (f) => f.recordSection === 'Detalle' || f.recordSection === 'Nodo raíz / Hecho'
  );
  const footerFields = sortedFields.filter(
    (f) => f.recordSection === 'Cierre / Totales'
  );

  const assumptions: SampleRecordAssumption[] = [];
  const recordedAssumptionKeys = new Set<string>();
  const issues: SampleValidationIssue[] = [];
  const records: GeneratedSampleRecord[] = [];

  const serializeRow = (
    sectionFields: StructureField[],
    formattedValues: Record<string, string>
  ): string => {
    if (family === 'XML') {
      const rootTag = sectionFields[0]?.recordSection === 'Cabecera'
        ? 'CabeceraDemo'
        : sectionFields[0]?.recordSection === 'Cierre / Totales'
        ? 'CierreDemo'
        : 'RegistroDemo';
      const inner = sectionFields
        .map((f) => `<${f.technicalName}>${formattedValues[f.technicalName] ?? ''}</${f.technicalName}>`)
        .join('');
      return `<${rootTag}>${inner}</${rootTag}>`;
    }
    if (isFixedWidth) {
      return sectionFields.map((f) => formattedValues[f.technicalName] ?? '').join('');
    }
    const sep = delimiter === 'N/A' || delimiter === 'Ancho fijo' ? ';' : delimiter;
    const quoteChar = output.csvParamsOverride?.quoteChar || '"';
    return sectionFields
      .map((f) =>
        family === 'CSV'
          ? escapeCsvCell(formattedValues[f.technicalName] ?? '', sep, quoteChar)
          : formattedValues[f.technicalName] ?? ''
      )
      .join(sep);
  };

  const buildSectionRecord = (
    sectionFields: StructureField[],
    section: StructureField['recordSection'],
    rowIdx: number,
    recordIndex: number
  ): GeneratedSampleRecord => {
    const values: Record<string, string> = {};
    const formattedValues: Record<string, string> = {};

    for (const f of sectionFields) {
      const { raw, effectiveLength } = buildDeterministicFieldValue({
        field: f,
        rowIdx,
        rng,
        decimalSeparator,
        rules: output.validationRules,
        assumptions,
        recordedAssumptionKeys,
      });

      const formatted = formatFieldForFamily(
        raw,
        f,
        effectiveLength,
        family,
        isFixedWidth
      );
      values[f.technicalName] = raw;
      formattedValues[f.technicalName] = formatted;

      // Validate length, requiredness, allowed values & pending definitions on the generated record
      if (f.pendingAttributes && f.pendingAttributes.length > 0) {
        issues.push({
          recordIndex,
          section,
          fieldTechnicalName: f.technicalName,
          severity: 'Advertencia',
          code: 'PENDING_DEFINITION',
          message: `Campo "${f.technicalName}" tiene propiedades pendientes (${f.pendingAttributes.join(', ')}); el valor mostrado es demostrativo.`,
        });
      }

      if (f.required && raw.trim().length === 0) {
        issues.push({
          recordIndex,
          section,
          fieldTechnicalName: f.technicalName,
          severity: 'Bloqueante',
          code: 'REQUIRED_MISSING',
          message: `Campo obligatorio "${f.technicalName}" vacío en registro demostrativo #${recordIndex}.`,
        });
      }

      if (f.length > 0) {
        const actualLen = measureFieldLength(formatted, f.lengthUnit || 'Caracteres');
        if (isFixedWidth && actualLen !== f.length) {
          issues.push({
            recordIndex,
            section,
            fieldTechnicalName: f.technicalName,
            severity: 'Bloqueante',
            code: 'FIXED_WIDTH_MISMATCH',
            message: `Campo posicional "${f.technicalName}" produjo longitud ${actualLen}, distinta de la longitud normativa ${f.length}.`,
          });
        } else if (!isFixedWidth && actualLen > f.length) {
          issues.push({
            recordIndex,
            section,
            fieldTechnicalName: f.technicalName,
            severity: 'Bloqueante',
            code: 'LENGTH_EXCEEDED',
            message: `Campo "${f.technicalName}" excedió la longitud máxima permitida (${actualLen} > ${f.length}).`,
          });
        }
      }

      if (f.allowedValues && f.allowedValues.length > 0 && raw.trim().length > 0) {
        if (!f.allowedValues.includes(raw.trim())) {
          issues.push({
            recordIndex,
            section,
            fieldTechnicalName: f.technicalName,
            severity: 'Bloqueante',
            code: 'ALLOWED_VALUE_MISMATCH',
            message: `Valor "${raw}" fuera del dominio permitido [${f.allowedValues.join(', ')}] en "${f.technicalName}".`,
          });
        }
      }
    }

    return {
      recordIndex,
      section,
      sectionId: sectionFields[0]?.sectionId,
      recordTypeCode: sectionFields[0]?.recordTypeCode,
      values,
      formattedValues,
      serializedLine: serializeRow(sectionFields, formattedValues),
      isDemonstrative: true,
    };
  };

  let runningIndex = 1;

  if (headerFields.length > 0) {
    records.push(buildSectionRecord(headerFields, 'Cabecera', 0, runningIndex++));
  }

  const activeDetailFields = detailFields.length > 0 ? detailFields : sortedFields;
  if (activeDetailFields.length > 0) {
    const targetSection = activeDetailFields[0].recordSection;
    for (let i = 0; i < count; i++) {
      records.push(buildSectionRecord(activeDetailFields, targetSection, i, runningIndex++));
    }
  }

  if (footerFields.length > 0) {
    records.push(buildSectionRecord(footerFields, 'Cierre / Totales', 0, runningIndex++));
  }

  let headerLine: string | undefined;
  if (
    output.composition.includeHeader &&
    (family === 'CSV' || (family === 'TXT' && !isFixedWidth)) &&
    activeDetailFields.length > 0
  ) {
    const sep = delimiter === 'N/A' || delimiter === 'Ancho fijo' ? ';' : delimiter;
    headerLine = activeDetailFields.map((f) => f.technicalName).join(sep);
  }

  let footerLine: string | undefined;
  if (output.composition.includeControlTotals && footerFields.length === 0) {
    footerLine = `# DEMO_TOTAL_REGISTROS=${count}`;
  }

  const serializedPreviewLines: string[] = [];
  if (headerLine) serializedPreviewLines.push(headerLine);
  for (const rec of records) {
    serializedPreviewLines.push(rec.serializedLine);
  }
  if (footerLine) serializedPreviewLines.push(footerLine);

  const blockingCount = issues.filter((i) => i.severity === 'Bloqueante').length;
  const warningCount = issues.filter((i) => i.severity === 'Advertencia').length;

  return {
    artifactKind: 'DEMO_SAMPLE_RECORD',
    isRegulatoryDeliveryFile: false,
    disclaimer:
      'Registro de muestra sintético generado de forma determinista con fines demostrativos y de validación estructural. No contiene datos reales ni corresponde a un archivo regulatorio oficial.',
    seed,
    family,
    delimiter: isFixedWidth ? 'Ancho fijo' : delimiter,
    decimalSeparator,
    records,
    headerLine,
    footerLine,
    serializedPreviewLines,
    serializedPreviewText: serializedPreviewLines.join('\n'),
    assumptions,
    validationSummary: {
      allValid: blockingCount === 0,
      blockingCount,
      warningCount,
      issues,
    },
  };
}
