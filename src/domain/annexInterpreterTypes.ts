import type {
  ConfiguredOutput,
  CsvParameters,
  DeliveryChannel,
  EmptyDatasetPolicy,
  EvidenceSupportState,
  FieldConfirmationState,
  FieldEvidenceEntry,
  NormativeDocumentRole,
  NormativeSourceDoc,
  OutputSectionDefinition,
  OutputType,
  OutputValidationRule,
  PackageMemberRole,
  PdfParameters,
  RegulatoryFormat,
  StructureField,
  TechnicalFamily,
  TxtParameters,
  ValidationLayer,
  XmlParameters,
} from './types.ts';
import {
  buildAutoOutputCode,
  buildAutoTechnicalName,
  buildQuickOutputDefaults,
  buildSmartStructureField,
  recalculateStructureFieldsForFamily,
} from './engine.ts';
import {
  AMERICAS_AND_EUROPE_COUNTRIES,
  normalizeSearchText,
} from './jurisdictionsCatalog.ts';
import {
  classifyIntegrityHash,
  computeCanonicalOutputFingerprint,
} from './cryptoIntegrity.ts';
import { reconcileAnnexOutputCoherence } from './annexCoherence.ts';

export const ACCEPTED_ANNEX_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.doc',
  '.xlsx',
  '.xls',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.csv',
  '.xml',
  '.xsd',
  '.json',
  '.md',
] as const;

export const ACCEPTED_ANNEX_INPUT_ATTR =
  '.pdf,.docx,.doc,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.txt,.csv,.xml,.xsd,.json,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,image/png,image/jpeg,image/webp,text/plain,text/csv,application/xml,text/xml,application/json,text/markdown';

export const MAX_ANNEX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export type AnnexUploadKind =
  | 'pdf'
  | 'word_docx'
  | 'word_doc'
  | 'excel'
  | 'image'
  | 'text_spec'
  | 'written_notes';

export type AnnexPackageDocumentRole =
  | 'Anexo normativo oficial'
  | 'Documento técnico / especificación'
  | 'Análisis regulatorio interno'
  | 'Circular / instructivo'
  | 'Plantilla / archivo de ejemplo';

export interface AnnexSourceDocumentSummary {
  fileName: string;
  role: AnnexPackageDocumentRole;
  kind: AnnexUploadKind;
  sha256?: string;
  sizeBytes?: number;
}

export type AnnexSufficiencyStatus = 'Suficiente' | 'Parcial' | 'Insuficiente';

export interface AnnexFoundItem {
  area: string;
  detail: string;
  sourceRef?: string;
}

export interface AnnexMissingRequirement {
  area: string;
  detail: string;
  impact: 'Bloqueante' | 'Recomendado';
  suggestedInput: string;
}

export interface AnnexSufficiencyAssessment {
  status: AnnexSufficiencyStatus;
  summaryHeadline: string;
  formatRationale: string;
  coherenceSummary: string;
  coherenceIssues: string[];
  foundItems: AnnexFoundItem[];
  missingRequirements: AnnexMissingRequirement[];
}

export interface AnnexFileValidationResult {
  ok: boolean;
  kind?: AnnexUploadKind;
  normalizedMimeType?: string;
  extension?: string;
  error?: string;
}

export function validateAnnexUploadFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): AnnexFileValidationResult {
  const cleanName = (fileName || '').trim();
  const dotIdx = cleanName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? cleanName.slice(dotIdx).toLowerCase() : '';

  if (sizeBytes <= 0) {
    return {
      ok: false,
      error: 'El archivo seleccionado está vacío o no contiene bytes válidos.',
    };
  }

  if (sizeBytes > MAX_ANNEX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `El archivo supera el límite máximo permitido de ${Math.round(
        MAX_ANNEX_FILE_SIZE_BYTES / (1024 * 1024)
      )} MB.`,
    };
  }

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    return { ok: true, kind: 'pdf', extension: '.pdf', normalizedMimeType: 'application/pdf' };
  }
  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return {
      ok: true,
      kind: 'word_docx',
      extension: '.docx',
      normalizedMimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (ext === '.doc' || mimeType === 'application/msword') {
    return {
      ok: true,
      kind: 'word_doc',
      extension: '.doc',
      normalizedMimeType: 'application/msword',
    };
  }
  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel'
  ) {
    return {
      ok: true,
      kind: 'excel',
      extension: ext === '.xls' ? '.xls' : '.xlsx',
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
    const resolvedMime =
      ext === '.png' || mimeType === 'image/png'
        ? 'image/png'
        : ext === '.webp' || mimeType === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
    return { ok: true, kind: 'image', extension: ext || '.png', normalizedMimeType: resolvedMime };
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
    const resolvedMime =
      ext === '.csv'
        ? 'text/csv'
        : ext === '.xml' || ext === '.xsd'
        ? 'application/xml'
        : ext === '.json'
        ? 'application/json'
        : 'text/plain';
    return {
      ok: true,
      kind: 'text_spec',
      extension: ext || '.txt',
      normalizedMimeType: resolvedMime,
    };
  }

  return {
    ok: false,
    error:
      'Tipo de archivo no admitido. Cargue PDF (.pdf), Word (.docx / .doc), Excel (.xlsx / .xls), texto técnico (.txt, .csv, .xml, .xsd, .json, .md) o imagen (.png, .jpg, .webp).',
  };
}

export type EvidenceClassificationLevel =
  | 'Explícito'
  | 'Inferido'
  | 'Contradictorio'
  | 'Pendiente';

export type InterpretationSourceOrigin =
  | 'Anexo oficial'
  | 'Análisis interno complementario'
  | 'Ambos (coincidente)'
  | 'En conflicto (Oficial vs. Interno)';

export interface InterpretedSectionProposal {
  recordSection: 'Cabecera' | 'Detalle' | 'Cierre / Totales' | 'Nodo raíz / Hecho';
  recordTypeCode?: string;
  name: string;
  description?: string;
  evidenceLevel?: EvidenceClassificationLevel;
  documentLocation?: string;
}

export interface DocumentaryContradictionItem {
  elementType: 'Campo' | 'Validación' | 'Estructura' | 'Entrega' | 'Metadato';
  elementKey: string;
  attribute: string;
  officialAnnexValue: string;
  internalAnalysisValue: string;
  officialLocation?: string;
  internalLocation?: string;
  severity: 'Alta' | 'Media';
  resolutionGuidance: string;
}

export interface InterpretedFieldProposal {
  normativeOrder?: number;
  technicalName: string;
  label: string;
  description: string;
  recordSection: 'Cabecera' | 'Detalle' | 'Cierre / Totales' | 'Nodo raíz / Hecho';
  recordTypeCode?: string;
  dataType: 'Texto' | 'Entero' | 'Decimal' | 'Fecha' | 'Booleano' | 'Catálogo' | 'Registro / Grupo';
  length: number;
  precision?: number;
  scale?: number;
  startPosition?: number;
  endPosition?: number;
  formatMask: string;
  allowedValues?: string[];
  allowedValuesNote?: string;
  paddingChar: ' ' | '0' | 'Ninguno';
  alignment: 'Izquierda' | 'Derecha';
  required: boolean;
  requiredSpecified?: boolean;
  defaultValue: string;
  evidenceLevel?: EvidenceClassificationLevel;
  documentLocation?: string;
  evidenceNote: string;
  pendingAttributes?: string[];
  normativeProtected?: boolean;
  normativeProtectionReason?: string;
  sourceOrigin?: InterpretationSourceOrigin;
}

export interface InterpretedValidationProposal {
  name: string;
  layer: ValidationLayer;
  targetFieldTechnicalName: string;
  conditionExpression: string;
  severity: 'Bloqueante' | 'Advertencia';
  diagnosticMessage: string;
  evidenceLevel?: EvidenceClassificationLevel;
  documentLocation?: string;
  evidenceNote: string;
  normativeProtected?: boolean;
  normativeProtectionReason?: string;
  sourceOrigin?: InterpretationSourceOrigin;
}

export interface InterpretedPackageFileProposal {
  role: PackageMemberRole['role'];
  cardinality: PackageMemberRole['cardinality'];
  fileNamePattern: string;
  description: string;
  includeInRegulatoryDelivery: boolean;
  evidenceNote: string;
}

export interface InterpretedDeliveryRequirements {
  isMultiFile: boolean;
  packageFiles: InterpretedPackageFileProposal[];
  packaging: 'Sin empaquetar' | 'ZIP' | 'GZIP';
  maxPackageSizeMb?: number;
  digitalSignatureRequired: boolean;
  digitalSignatureStandard?: string;
  encryptionRequired: boolean;
  encryptionPolicy?: ConfiguredOutput['encryptionPolicy'];
  encryptionDetail?: string;
  transmissionChannel?: string;
  namingConventionNotes?: string;
  particularRestrictions?: string[];
  evidenceLevel?: EvidenceClassificationLevel;
  documentLocation?: string;
  evidenceNote?: string;
}

export interface UninterpretedAnnexItem {
  category:
    | 'Identificación y país'
    | 'Tipo de archivo y codificación'
    | 'Campos y longitudes'
    | 'Tipos de dato y máscaras'
    | 'Validaciones y reglas DAQUE'
    | 'Transmisión y nomenclatura'
    | 'Legibilidad o formato del documento';
  aspect: string;
  reason: string;
  recommendedAction: string;
}

export interface NormativeAnnexInterpretation {
  interpretationScenario?: 'A_ANEXO_OFICIAL' | 'B_ANEXO_Y_ANALISIS_INTERNO';
  sourceRole?: NormativeDocumentRole;
  sourceFileName: string;
  sourceKind: AnnexUploadKind;
  sourceSha256?: string;
  complementarySourceFileName?: string;
  complementarySourceKind?: AnnexUploadKind;
  complementarySourceSha256?: string;
  additionalSources?: AnnexSourceDocumentSummary[];
  writtenContextProvided?: boolean;
  writtenContextExcerpt?: string;
  sufficiencyAssessment?: AnnexSufficiencyAssessment;
  summary: string;
  confidenceLevel: 'Alta' | 'Media' | 'Baja';
  detectedDocumentMeta: {
    documentTitle: string;
    normativeReference: string;
    documentVersion?: string;
    publicationDate?: string;
    country: string;
    regulatorShortOrName: string;
    formatCode: string;
    formatName: string;
    periodicity: string;
    reportingModality: 'Periódico' | 'Por evento' | 'No especificado';
    applicableEntityTypes: string[];
  };
  suggestedOutputConfig: {
    outputName: string;
    outputCode: string;
    description: string;
    recommendedFamily: TechnicalFamily;
    encoding: 'UTF-8' | 'UTF-8 con BOM' | 'ISO-8859-1' | 'ASCII' | 'Binario';
    fileNamePattern: string;
    delimiter: ';' | ',' | '|' | '\t' | 'Ancho fijo' | 'N/A';
    decimalSeparator: ',' | '.';
    includeHeader: boolean;
    includeFooter: boolean;
    includeControlTotals: boolean;
    emptyDatasetPolicy: EmptyDatasetPolicy;
    xmlRootElement: string;
    xmlNamespace: string;
    hasHeaderRecord: boolean;
    hasFooterControlRecord: boolean;
  };
  suggestedSections?: InterpretedSectionProposal[];
  suggestedFields: InterpretedFieldProposal[];
  suggestedValidations: InterpretedValidationProposal[];
  deliveryRequirements?: InterpretedDeliveryRequirements;
  documentaryContradictions?: DocumentaryContradictionItem[];
  uninterpretedItems: UninterpretedAnnexItem[];
}

export interface NormativeFieldOverride {
  label?: string;
  description?: string;
  dataType?: InterpretedFieldProposal['dataType'];
  length?: number;
  precision?: number;
  scale?: number;
  startPosition?: number;
  endPosition?: number;
  required?: boolean;
  recordSection?: InterpretedFieldProposal['recordSection'];
  formatMask?: string;
  allowedValues?: string[];
  confirmationState?: FieldConfirmationState;
}

export interface NormativeValidationOverride {
  name?: string;
  severity?: 'Bloqueante' | 'Advertencia';
  conditionExpression?: string;
  diagnosticMessage?: string;
}

export interface GranularAnnexSelection {
  acceptedFieldIndices?: number[];
  acceptedValidationIndices?: number[];
  fieldOverrides?: Record<number, NormativeFieldOverride>;
  validationOverrides?: Record<number, NormativeValidationOverride>;
  applyDeliveryRequirements?: boolean;
  overrideCountry?: string;
  overrideRegulator?: string;
  overrideOutputName?: string;
  overrideOutputCode?: string;
  overrideFileNamePattern?: string;
}

export type NormativeDiffCategory =
  | 'field_added'
  | 'field_removed'
  | 'field_modified'
  | 'structure_changed'
  | 'validation_added'
  | 'validation_removed'
  | 'delivery_changed';

export interface NormativeDiffItem {
  id: string;
  category: NormativeDiffCategory;
  categoryLabel: string;
  elementKey: string;
  title: string;
  beforeValue: string;
  afterValue: string;
  evidenceLevel: EvidenceClassificationLevel;
  evidenceState: EvidenceSupportState;
  documentLocation: string;
  evidenceNote: string;
  suggestedFieldIndex?: number;
  suggestedValidationIndex?: number;
  existingFieldId?: string;
  existingRuleId?: string;
  structuralProperty?:
    | 'family'
    | 'encoding'
    | 'delimiter'
    | 'decimalSeparator'
    | 'includeHeader'
    | 'includeFooter'
    | 'includeControlTotals'
    | 'fileNamePattern';
  deliveryProperty?:
    | 'packaging'
    | 'maxPackageBytes'
    | 'packageMembers'
    | 'signatureServiceRef'
    | 'encryptionPolicy'
    | 'defaultDeliveryChannelId'
    | 'deliveryConditionsNote';
}

export interface NormativeComparisonReport {
  targetOutputId: string;
  targetOutputCode: string;
  targetOutputVersion: string;
  diffs: NormativeDiffItem[];
  summaryCounts: {
    fieldsAdded: number;
    fieldsRemoved: number;
    fieldsModified: number;
    structureChanges: number;
    validationsAdded: number;
    validationsRemoved: number;
    deliveryChanges: number;
  };
}

export interface AppliedAnnexInterpretationResult {
  draft: ConfiguredOutput;
  normativeSourceDoc?: NormativeSourceDoc;
  complementarySourceDoc?: NormativeSourceDoc;
  matchedCountry: string;
  matchedRegulatorName: string;
  matchedOutputTypeId: string;
  matchedFormats: RegulatoryFormat[];
  uninterpretedCount: number;
}

/**
 * Resolves the canonical country name in AMERICAS_AND_EUROPE_COUNTRIES from an arbitrary AI-extracted string.
 */
export function resolveCanonicalCountry(rawCountry: string): string {
  const norm = normalizeSearchText(rawCountry);
  if (!norm) return '';
  const direct = AMERICAS_AND_EUROPE_COUNTRIES.find(
    (c) => normalizeSearchText(c.country) === norm
  );
  if (direct) return direct.country;

  // Common English/alias country names
  const aliasMap: Record<string, string> = {
    usa: 'Estados Unidos',
    'united states': 'Estados Unidos',
    'ee.uu.': 'Estados Unidos',
    eeuu: 'Estados Unidos',
    mexico: 'México',
    peru: 'Perú',
    brazil: 'Brasil',
    spain: 'España',
    uk: 'Reino Unido',
    'united kingdom': 'Reino Unido',
    germany: 'Alemania',
    france: 'Francia',
    italy: 'Italia',
    switzerland: 'Suiza',
    netherlands: 'Países Bajos',
    luxembourg: 'Luxemburgo',
    ireland: 'Irlanda',
    canada: 'Canadá',
    dominican: 'República Dominicana',
    'european union': 'Unión Europea (Supranacional)',
    eu: 'Unión Europea (Supranacional)',
  };
  for (const [k, v] of Object.entries(aliasMap)) {
    if (norm === k || norm.includes(k)) return v;
  }

  const partial = AMERICAS_AND_EUROPE_COUNTRIES.find(
    (c) =>
      normalizeSearchText(c.country).includes(norm) ||
      norm.includes(normalizeSearchText(c.country))
  );
  return partial ? partial.country : '';
}

/**
 * Finds candidate RegulatoryFormat records matching an annex interpretation.
 */
export function matchCatalogFormatsForInterpretation(
  interpretation: NormativeAnnexInterpretation,
  formats: RegulatoryFormat[],
  resolvedCountry: string
): RegulatoryFormat[] {
  const meta = interpretation.detectedDocumentMeta;
  const normCode = normalizeSearchText(meta.formatCode);
  const normName = normalizeSearchText(meta.formatName);
  const normReg = normalizeSearchText(meta.regulatorShortOrName);

  // Resolve regulator alias names (shortName <-> full name) within resolvedCountry
  const regulatorAliases = new Set<string>();
  if (normReg) regulatorAliases.add(normReg);
  const jurEntry = resolvedCountry
    ? AMERICAS_AND_EUROPE_COUNTRIES.find((c) => c.country === resolvedCountry)
    : undefined;
  if (jurEntry && normReg) {
    for (const r of jurEntry.regulators) {
      const nShort = normalizeSearchText(r.shortName);
      const nName = normalizeSearchText(r.name);
      if (nShort === normReg || nName === normReg || nName.includes(normReg) || normReg.includes(nShort)) {
        regulatorAliases.add(nShort);
        regulatorAliases.add(nName);
      }
    }
  }

  const codeTokens = normCode
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !['serie', 'formato', 'anexo', 'form'].includes(t));

  const scored = formats
    .filter((f) => f.lifecycleStatus !== 'Inactivo')
    .map((f) => {
      let score = 0;
      const fmtCountry = f.country || f.jurisdiction;
      if (resolvedCountry && fmtCountry === resolvedCountry) {
        score += 30;
      } else if (resolvedCountry && fmtCountry !== resolvedCountry) {
        return { format: f, score: 0 };
      }

      const fmtRegNorm = normalizeSearchText(f.regulator);
      const regMatched = Array.from(regulatorAliases).some(
        (alias) =>
          alias.length >= 2 &&
          (fmtRegNorm.includes(alias) ||
            alias.includes(fmtRegNorm) ||
            normalizeSearchText(f.regulator.split(' - ')[0]) === alias)
      );
      if (regMatched) {
        score += 25;
      }

      const fmtCodeNorm = normalizeSearchText(f.code);
      if (normCode && fmtCodeNorm) {
        if (
          fmtCodeNorm === normCode ||
          fmtCodeNorm.includes(normCode) ||
          normCode.includes(fmtCodeNorm)
        ) {
          score += 40;
        } else if (codeTokens.some((tok) => fmtCodeNorm.includes(tok))) {
          score += 25;
        }
      }

      if (
        normName &&
        normName.length >= 4 &&
        (normalizeSearchText(f.name).includes(normName) ||
          normName.includes(normalizeSearchText(f.name)))
      ) {
        score += 20;
      }

      return { format: f, score };
    })
    .filter((item) => item.score >= 50)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 5).map((s) => s.format);
}

/**
 * Maps fine-grained AI evidence levels (Explícito / Inferido / Contradictorio / Pendiente)
 * onto the canonical domain EvidenceSupportState used throughout ConfiguredOutput.
 */
export function mapEvidenceLevelToSupportState(
  level?: EvidenceClassificationLevel,
  evidenceNote?: string
): EvidenceSupportState {
  if (level === 'Explícito') return 'Sustento explícito';
  if (level === 'Contradictorio') return 'Fuentes en conflicto';
  if (level === 'Inferido' || level === 'Pendiente') return 'Requiere confirmación';
  if (evidenceNote && /contradic|conflicto|incompatib/i.test(evidenceNote)) {
    return 'Fuentes en conflicto';
  }
  const isExplicit =
    Boolean(evidenceNote) && !/infer|pendiente|no especific/i.test(evidenceNote || '');
  return isExplicit ? 'Sustento explícito' : 'Requiere confirmación';
}

export function inferEvidenceLevel(
  level?: EvidenceClassificationLevel,
  evidenceNote?: string
): EvidenceClassificationLevel {
  if (level) return level;
  if (evidenceNote && /contradic|conflicto/i.test(evidenceNote)) return 'Contradictorio';
  if (evidenceNote && /pendiente|no especific/i.test(evidenceNote)) return 'Pendiente';
  if (evidenceNote && /infer|sugerido/i.test(evidenceNote)) return 'Inferido';
  return evidenceNote && evidenceNote.trim() ? 'Explícito' : 'Pendiente';
}

export function formatEvidenceSourceRef(
  sourceFileName: string,
  documentLocation?: string,
  evidenceNote?: string
): string {
  const loc = (documentLocation || '').trim();
  const note = (evidenceNote || '').trim();
  const locPart =
    loc && !/^no especificad/i.test(loc) ? `[${loc}] ` : '';
  return `TOTALiA® (${sourceFileName}): ${locPart}${note || 'Extraído de anexo normativo'}`.trim();
}

export function buildStableSectionId(
  recordSection: StructureField['recordSection'],
  recordTypeCode?: string
): string {
  const baseMap: Record<StructureField['recordSection'], string> = {
    Cabecera: 'SEC-CABECERA',
    Detalle: 'SEC-DETALLE',
    'Cierre / Totales': 'SEC-CIERRE',
    'Nodo raíz / Hecho': 'SEC-RAIZ',
  };
  const base = baseMap[recordSection] || 'SEC-DETALLE';
  const cleanCode = (recordTypeCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return cleanCode ? `${base}-${cleanCode}` : base;
}

function buildFunctionalDocIdHex(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

export function buildStableNormalizedFieldId(
  sectionId: string,
  technicalName: string
): string {
  const hex = buildFunctionalDocIdHex(`${sectionId.toLowerCase()}|${technicalName.toLowerCase()}`);
  return `FLD-NORM-${hex.slice(0, 8).toUpperCase()}`;
}

export function buildStableNormalizedRuleId(
  targetFieldOrRole: string,
  name: string,
  conditionExpression: string
): string {
  const hex = buildFunctionalDocIdHex(
    `${targetFieldOrRole.toLowerCase()}|${name.toLowerCase()}|${conditionExpression.toLowerCase()}`
  );
  return `VAL-NORM-${hex.slice(0, 8).toUpperCase()}`;
}

/**
 * Determines which technical properties could not be determined from the normative annex
 * so they remain explicitly pending instead of being silently fabricated.
 */
export function detectFieldPendingAttributes(
  pf: InterpretedFieldProposal,
  family: TechnicalFamily
): string[] {
  const pending = new Set<string>(
    (pf.pendingAttributes || []).map((p) => p.trim()).filter(Boolean)
  );

  const hasExplicitPosLength =
    typeof pf.startPosition === 'number' &&
    pf.startPosition > 0 &&
    typeof pf.endPosition === 'number' &&
    pf.endPosition >= pf.startPosition;

  if ((!pf.length || pf.length <= 0) && !hasExplicitPosLength) {
    pending.add('length');
  }
  if (pf.dataType === 'Decimal') {
    if (!pf.precision || pf.precision <= 0) {
      pending.add('precision');
    }
    if (pf.scale === undefined || pf.scale < 0) {
      pending.add('scale');
    }
  }
  if (pf.requiredSpecified === false) {
    pending.add('required');
  }
  if (pf.dataType === 'Fecha' && !(pf.formatMask || '').trim()) {
    pending.add('formatMask');
  }
  if (
    pf.dataType === 'Catálogo' &&
    (!Array.isArray(pf.allowedValues) || pf.allowedValues.length === 0)
  ) {
    pending.add('allowedValues');
  }
  if (family === 'TXT' && (!pf.startPosition || pf.startPosition <= 0) && (!pf.length || pf.length <= 0)) {
    pending.add('startPosition');
    pending.add('endPosition');
  }

  return Array.from(pending);
}

export function deriveProtectedFieldAttributes(
  pf: InterpretedFieldProposal,
  evidenceLevel: EvidenceClassificationLevel,
  pendingAttributes: string[]
): {
  protectionClass: StructureField['protectionClass'];
  protectedAttributes: string[];
  normativeProtectionReason?: string;
} {
  const isProtected =
    pf.normativeProtected === true ||
    (evidenceLevel === 'Explícito' && pf.sourceOrigin !== 'Análisis interno complementario');

  if (!isProtected) {
    return {
      protectionClass:
        pendingAttributes.length > 0 || evidenceLevel === 'Pendiente' || evidenceLevel === 'Inferido'
          ? 'Inferida pendiente'
          : 'Parametrizable',
      protectedAttributes: [],
      normativeProtectionReason: pf.normativeProtectionReason?.trim() || undefined,
    };
  }

  const protectedAttrs = ['technicalName', 'order', 'recordSection', 'dataType', 'required'];
  if (!pendingAttributes.includes('length')) protectedAttrs.push('length');
  if (pf.dataType === 'Decimal' && !pendingAttributes.includes('precision')) {
    protectedAttrs.push('precision');
  }
  if (pf.dataType === 'Decimal' && !pendingAttributes.includes('scale')) {
    protectedAttrs.push('scale');
  }
  if (pf.startPosition && pf.startPosition > 0) {
    protectedAttrs.push('startPosition', 'endPosition');
  }
  if (pf.formatMask?.trim()) protectedAttrs.push('formatMask');
  if (pf.allowedValues && pf.allowedValues.length > 0) protectedAttrs.push('allowedValues');

  return {
    protectionClass: 'Normativa protegida',
    protectedAttributes: Array.from(new Set(protectedAttrs)),
    normativeProtectionReason:
      pf.normativeProtectionReason?.trim() ||
      `Atributos protegidos por sustento explícito en el anexo normativo (${
        pf.documentLocation || 'especificación oficial'
      }).`,
  };
}

/**
 * Validates the runtime structure of a parsed JSON payload returned by Gemini before
 * normalizing or applying it to the application state. Rejects malformed/corrupt payloads.
 */
export function validateAnnexInterpretationPayload(raw: unknown): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['La respuesta del modelo no es un objeto JSON válido.'],
    };
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.summary !== 'string' || !obj.summary.trim()) {
    errors.push('Falta el campo obligatorio "summary" (texto no vacío).');
  }

  if (
    obj.confidenceLevel !== undefined &&
    !['Alta', 'Media', 'Baja'].includes(String(obj.confidenceLevel))
  ) {
    errors.push(`"confidenceLevel" inválido: "${String(obj.confidenceLevel)}".`);
  }

  if (
    !obj.detectedDocumentMeta ||
    typeof obj.detectedDocumentMeta !== 'object' ||
    Array.isArray(obj.detectedDocumentMeta)
  ) {
    errors.push('Falta el objeto obligatorio "detectedDocumentMeta".');
  } else {
    const meta = obj.detectedDocumentMeta as Record<string, unknown>;
    if (typeof meta.documentTitle !== 'string') {
      errors.push('detectedDocumentMeta.documentTitle debe ser texto.');
    }
    if (typeof meta.country !== 'string') {
      errors.push('detectedDocumentMeta.country debe ser texto.');
    }
  }

  if (
    !obj.suggestedOutputConfig ||
    typeof obj.suggestedOutputConfig !== 'object' ||
    Array.isArray(obj.suggestedOutputConfig)
  ) {
    errors.push('Falta el objeto obligatorio "suggestedOutputConfig".');
  } else {
    const cfg = obj.suggestedOutputConfig as Record<string, unknown>;
    const allowedFamilies = new Set(['CSV', 'TXT', 'XML', 'AVRO', 'XBRL', 'PDF', 'XLSX']);
    if (typeof cfg.recommendedFamily !== 'string' || !allowedFamilies.has(cfg.recommendedFamily)) {
      errors.push(
        `suggestedOutputConfig.recommendedFamily inválido: "${String(cfg.recommendedFamily)}".`
      );
    }
    const allowedEncodings = new Set(['UTF-8', 'UTF-8 con BOM', 'ISO-8859-1', 'ASCII', 'Binario']);
    if (
      cfg.encoding !== undefined &&
      (typeof cfg.encoding !== 'string' || !allowedEncodings.has(cfg.encoding))
    ) {
      errors.push(`suggestedOutputConfig.encoding inválido: "${String(cfg.encoding)}".`);
    }
  }

  if (!Array.isArray(obj.suggestedFields)) {
    errors.push('El campo "suggestedFields" debe ser un arreglo.');
  } else {
    const allowedTypes = new Set([
      'Texto',
      'Entero',
      'Decimal',
      'Fecha',
      'Booleano',
      'Catálogo',
      'Registro / Grupo',
    ]);
    obj.suggestedFields.forEach((f, idx) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) {
        errors.push(`suggestedFields[${idx}] no es un objeto válido.`);
        return;
      }
      const field = f as Record<string, unknown>;
      if (typeof field.technicalName !== 'string' || typeof field.label !== 'string') {
        errors.push(`suggestedFields[${idx}] requiere "technicalName" y "label" de tipo texto.`);
      }
      if (
        field.dataType !== undefined &&
        (typeof field.dataType !== 'string' || !allowedTypes.has(field.dataType))
      ) {
        errors.push(`suggestedFields[${idx}].dataType inválido: "${String(field.dataType)}".`);
      }
    });
  }

  if (obj.suggestedValidations !== undefined && !Array.isArray(obj.suggestedValidations)) {
    errors.push('El campo "suggestedValidations" debe ser un arreglo cuando está presente.');
  }
  if (obj.uninterpretedItems !== undefined && !Array.isArray(obj.uninterpretedItems)) {
    errors.push('El campo "uninterpretedItems" debe ser un arreglo cuando está presente.');
  }
  if (
    obj.deliveryRequirements !== undefined &&
    (typeof obj.deliveryRequirements !== 'object' ||
      obj.deliveryRequirements === null ||
      Array.isArray(obj.deliveryRequirements))
  ) {
    errors.push('El campo "deliveryRequirements" debe ser un objeto cuando está presente.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Builds a traceable NormativeSourceDoc record from an interpreted normative annex.
 * Separates functional document IDs from cryptographic SHA-256 digests and never fabricates
 * a fake sha256 hash when the original binary file hash is unavailable.
 */
export function createNormativeSourceDocFromInterpretation(
  interpretation: NormativeAnnexInterpretation,
  overrides?: {
    id?: string;
    title?: string;
    issuer?: string;
    jurisdiction?: string;
    versionDeclared?: string;
    publicationDate?: string;
    status?: NormativeSourceDoc['status'];
    registeredBy?: string;
    nowDate?: string;
    sourceRole?: NormativeDocumentRole;
    complementaryOfDocId?: string;
  }
): NormativeSourceDoc {
  const meta = interpretation.detectedDocumentMeta;
  const nowDate = overrides?.nowDate || new Date().toISOString().slice(0, 10);
  const functionalSeedHex = buildFunctionalDocIdHex(
    `${interpretation.sourceFileName}|${meta.normativeReference}|${meta.formatCode}|${interpretation.suggestedFields.length}`
  );
  const rawProvidedHash = (interpretation.sourceSha256 || '').trim();
  const sha256 = rawProvidedHash || 'No disponible (sin archivo binario verificado)';
  const hashInspection = classifyIntegrityHash(rawProvidedHash);
  const docId =
    overrides?.id ||
    `DOC-NORM-${functionalSeedHex.slice(0, 8).toUpperCase()}`;

  const kind: NormativeSourceDoc['kind'] =
    interpretation.sourceKind === 'pdf'
      ? 'Instructivo oficial'
      : interpretation.sourceKind === 'excel'
      ? 'Esquema / Taxonomía'
      : 'Instructivo oficial';

  const resolvedCountry =
    overrides?.jurisdiction ||
    resolveCanonicalCountry(meta.country) ||
    meta.country ||
    'Internacional';

  return {
    id: docId,
    title:
      (overrides?.title || meta.documentTitle || interpretation.sourceFileName).trim(),
    issuer:
      (overrides?.issuer || meta.regulatorShortOrName || 'Emisor normativo sin especificar').trim(),
    jurisdiction: resolvedCountry,
    versionDeclared:
      (overrides?.versionDeclared || meta.documentVersion || meta.normativeReference || 'v1.0').trim(),
    publicationDate:
      (overrides?.publicationDate || meta.publicationDate || nowDate).trim(),
    sha256,
    hashVerificationStatus: hashInspection.status,
    locator: `${interpretation.sourceFileName}${
      meta.normativeReference ? ` · ${meta.normativeReference}` : ''
    }`,
    kind,
    status: overrides?.status || 'Vigente',
    fileName: interpretation.sourceFileName,
    sourceKind: interpretation.sourceKind,
    normativeReference: meta.normativeReference || '',
    registeredAt: nowDate,
    registeredBy: overrides?.registeredBy || 'Implementador técnico / regulatorio',
    sourceRole:
      overrides?.sourceRole || interpretation.sourceRole || 'Anexo normativo oficial',
    complementaryOfDocId: overrides?.complementaryOfDocId,
  };
}

/**
 * Builds an independent NormativeSourceDoc record for the complementary internal regulatory
 * analysis document (Scenario B), keeping its SHA-256 and provenance separate from the official annex.
 */
export function createComplementarySourceDocFromInterpretation(
  interpretation: NormativeAnnexInterpretation,
  officialDocId: string,
  overrides?: {
    jurisdiction?: string;
    registeredBy?: string;
    nowDate?: string;
  }
): NormativeSourceDoc | undefined {
  if (!interpretation.complementarySourceFileName) return undefined;
  const meta = interpretation.detectedDocumentMeta;
  const nowDate = overrides?.nowDate || new Date().toISOString().slice(0, 10);
  const seedHex = buildFunctionalDocIdHex(
    `INTERNAL|${interpretation.complementarySourceFileName}|${officialDocId}`
  );
  const rawHash = (interpretation.complementarySourceSha256 || '').trim();
  const sha256 = rawHash || 'No disponible (sin archivo binario verificado)';
  const hashInspection = classifyIntegrityHash(rawHash);
  const resolvedCountry =
    overrides?.jurisdiction ||
    resolveCanonicalCountry(meta.country) ||
    meta.country ||
    'Internacional';

  return {
    id: `DOC-INT-${seedHex.slice(0, 8).toUpperCase()}`,
    title: `Análisis regulatorio interno: ${interpretation.complementarySourceFileName}`,
    issuer: 'Análisis regulatorio interno (complementario)',
    jurisdiction: resolvedCountry,
    versionDeclared: meta.documentVersion || 'Complemento interno',
    publicationDate: nowDate,
    sha256,
    hashVerificationStatus: hashInspection.status,
    locator: `${interpretation.complementarySourceFileName} · Complemento de ${officialDocId}`,
    kind:
      interpretation.complementarySourceKind === 'excel'
        ? 'Esquema / Taxonomía'
        : 'Instructivo oficial',
    status: 'Vigente',
    fileName: interpretation.complementarySourceFileName,
    sourceKind: interpretation.complementarySourceKind || 'word_docx',
    normativeReference: `Complementario a ${meta.normativeReference || officialDocId}`,
    registeredAt: nowDate,
    registeredBy: overrides?.registeredBy || 'Implementador técnico / regulatorio',
    sourceRole: 'Análisis regulatorio interno',
    complementaryOfDocId: officialDocId,
  };
}

/**
 * Resolves the closest matching DeliveryChannel id from natural-language channel text extracted from an annex.
 */
export function resolveDeliveryChannelIdFromText(
  channelText: string | undefined,
  deliveryChannels: DeliveryChannel[] | undefined,
  fallbackChannelId: string
): string {
  const clean = normalizeSearchText(channelText || '');
  if (!clean || !deliveryChannels || deliveryChannels.length === 0) {
    return fallbackChannelId;
  }
  const direct = deliveryChannels.find((ch) => {
    const nName = normalizeSearchText(ch.name);
    const nProto = normalizeSearchText(ch.protocol);
    return (
      nName.includes(clean) ||
      clean.includes(nProto) ||
      (clean.includes('sftp') && nProto.includes('sftp')) ||
      (clean.includes('api') && nProto.includes('api')) ||
      ((clean.includes('portal') || clean.includes('web')) &&
        (nProto.includes('https') || nName.includes('portal')))
    );
  });
  return direct ? direct.id : fallbackChannelId;
}

/**
 * Converts interpreted multi-file delivery definitions into PackageMemberRole entries.
 */
export function buildPackageMembersFromDelivery(
  delivery: InterpretedDeliveryRequirements | undefined,
  outputId: string,
  outputVersion: string
): PackageMemberRole[] {
  if (!delivery || !delivery.isMultiFile || !delivery.packageFiles?.length) {
    return [];
  }
  return delivery.packageFiles.map((pf, idx) => ({
    id: `PKG-AI-${idx + 1}-${pf.role.slice(0, 3).toUpperCase()}`,
    role: pf.role || (idx === 0 ? 'Principal' : 'Detalle'),
    cardinality: pf.cardinality || '1..1 (Obligatorio)',
    outputDefinitionId: outputId,
    outputVersion,
    fileNamePattern:
      (pf.fileNamePattern || '').trim() ||
      `{entidad}_{formato}_{periodo}_${idx + 1}.{ext}`,
    includeInRegulatoryDelivery: pf.includeInRegulatoryDelivery !== false,
    allowRoleMappingOverride: false,
  }));
}

/**
 * Builds a concise human-readable note summarizing delivery restrictions extracted from an annex.
 */
export function buildDeliveryConditionsNote(
  delivery: InterpretedDeliveryRequirements | undefined
): string | undefined {
  if (!delivery) return undefined;
  const parts: string[] = [];
  if (delivery.isMultiFile && delivery.packageFiles.length > 0) {
    parts.push(
      `Entrega multiarchivo (${delivery.packageFiles.length} archivo(s): ${delivery.packageFiles
        .map((f) => f.role)
        .join(', ')})`
    );
  }
  if (delivery.packaging && delivery.packaging !== 'Sin empaquetar') {
    parts.push(
      `Empaquetado: ${delivery.packaging}${
        delivery.maxPackageSizeMb && delivery.maxPackageSizeMb > 0
          ? ` (máx. ${delivery.maxPackageSizeMb} MB)`
          : ''
      }`
    );
  }
  if (delivery.digitalSignatureRequired) {
    parts.push(
      `Firma digital: ${delivery.digitalSignatureStandard || 'Requerida según anexo'}`
    );
  }
  if (delivery.encryptionRequired) {
    parts.push(
      `Cifrado: ${delivery.encryptionDetail || delivery.encryptionPolicy || 'Requerido'}`
    );
  }
  if (delivery.transmissionChannel?.trim()) {
    parts.push(`Canal documentado: ${delivery.transmissionChannel.trim()}`);
  }
  if (delivery.namingConventionNotes?.trim()) {
    parts.push(`Convención de nombrado: ${delivery.namingConventionNotes.trim()}`);
  }
  if (delivery.particularRestrictions && delivery.particularRestrictions.length > 0) {
    parts.push(`Restricciones: ${delivery.particularRestrictions.join('; ')}`);
  }
  if (delivery.documentLocation?.trim() && !/^no especificad/i.test(delivery.documentLocation)) {
    parts.push(`Ubicación: ${delivery.documentLocation.trim()}`);
  }
  return parts.length > 0 ? parts.join(' | ') : undefined;
}

function resolveDeliverySignatureAndEncryption(
  delivery: InterpretedDeliveryRequirements | undefined,
  fallbackSignature: string,
  fallbackEncryption: ConfiguredOutput['encryptionPolicy']
): {
  signatureServiceRef: string;
  encryptionPolicy: ConfiguredOutput['encryptionPolicy'];
} {
  if (!delivery) {
    return {
      signatureServiceRef: fallbackSignature,
      encryptionPolicy: fallbackEncryption,
    };
  }
  const signatureServiceRef = delivery.digitalSignatureRequired
    ? (delivery.digitalSignatureStandard || '').trim() ||
      'Servicio de firma digital institucional (Requerida por norma)'
    : fallbackSignature;

  let encryptionPolicy: ConfiguredOutput['encryptionPolicy'] = fallbackEncryption;
  if (delivery.encryptionPolicy) {
    encryptionPolicy = delivery.encryptionPolicy;
  } else if (delivery.encryptionRequired) {
    encryptionPolicy = /xades|cms/i.test(delivery.encryptionDetail || '')
      ? 'Firma XAdES / CMS'
      : 'PGP / KMS institucional';
  } else if (delivery.digitalSignatureRequired && /xades|cms/i.test(delivery.digitalSignatureStandard || '')) {
    encryptionPolicy = 'Firma XAdES / CMS';
  }

  return { signatureServiceRef, encryptionPolicy };
}

/**
 * Pure conversion from a Gemini NormativeAnnexInterpretation into a complete ConfiguredOutput draft,
 * preserving uninterpreted points transparently, granular user accept/reject selections,
 * full normative evidence traceability (fields + rules + sourceDocIds), and multi-file/delivery requirements.
 */
export function buildConfiguredOutputFromInterpretation(params: {
  interpretation: NormativeAnnexInterpretation;
  outputTypes: OutputType[];
  regulatoryFormats: RegulatoryFormat[];
  existingCodes: string[];
  responsibleUser: string;
  defaultContractId?: string;
  defaultChannelId?: string;
  fallbackJurisdiction?: string;
  fallbackRegulator?: string;
  nowDate?: string;
  nowDateTime?: string;
  normativeSourceDoc?: NormativeSourceDoc;
  deliveryChannels?: DeliveryChannel[];
  selection?: GranularAnnexSelection;
}): AppliedAnnexInterpretationResult {
  const {
    interpretation,
    outputTypes,
    regulatoryFormats,
    existingCodes,
    responsibleUser,
    defaultContractId = 'DC-CARTERA-01',
    defaultChannelId = 'CHAN-MANUAL-01',
    fallbackJurisdiction = 'Colombia',
    fallbackRegulator = 'Sin entidad reguladora específica (Formato personalizado)',
    nowDate = '2026-11-12',
    nowDateTime = '2026-11-12 09:00',
    normativeSourceDoc: providedSourceDoc,
    deliveryChannels,
    selection,
  } = params;

  const { interpretation: coherentInterpretation } =
    reconcileAnnexOutputCoherence(interpretation);

  const meta = coherentInterpretation.detectedDocumentMeta;
  const cfg = coherentInterpretation.suggestedOutputConfig;

  const matchedCountry =
    selection?.overrideCountry?.trim() ||
    resolveCanonicalCountry(meta.country) ||
    fallbackJurisdiction ||
    'Colombia';

  const resolvedRegulatorName =
    selection?.overrideRegulator?.trim() ||
    meta.regulatorShortOrName.trim() ||
    fallbackRegulator;

  const normativeSourceDoc =
    providedSourceDoc ||
    createNormativeSourceDocFromInterpretation(interpretation, {
      jurisdiction: matchedCountry,
      issuer: resolvedRegulatorName,
      registeredBy: responsibleUser,
      nowDate,
    });

  const complementarySourceDoc = createComplementarySourceDocFromInterpretation(
    interpretation,
    normativeSourceDoc.id,
    {
      jurisdiction: matchedCountry,
      registeredBy: responsibleUser,
      nowDate,
    }
  );

  const outputType =
    outputTypes.find((t) => t.family === cfg.recommendedFamily) || outputTypes[0];

  const acceptedFieldSet = selection?.acceptedFieldIndices
    ? new Set(selection.acceptedFieldIndices)
    : null;
  const acceptedValidationSet = selection?.acceptedValidationIndices
    ? new Set(selection.acceptedValidationIndices)
    : null;

  const filteredFieldEntries = coherentInterpretation.suggestedFields
    .map((pf, originalIndex) => {
      const override = selection?.fieldOverrides?.[originalIndex];
      const merged: InterpretedFieldProposal = override
        ? {
            ...pf,
            label: override.label ?? pf.label,
            description: override.description ?? pf.description,
            dataType: override.dataType ?? pf.dataType,
            length: override.length ?? pf.length,
            precision: override.precision ?? pf.precision,
            scale: override.scale ?? pf.scale,
            startPosition: override.startPosition ?? pf.startPosition,
            endPosition: override.endPosition ?? pf.endPosition,
            required: override.required ?? pf.required,
            requiredSpecified:
              override.required !== undefined ? true : pf.requiredSpecified,
            recordSection: override.recordSection ?? pf.recordSection,
            formatMask: override.formatMask ?? pf.formatMask,
            allowedValues: override.allowedValues ?? pf.allowedValues,
          }
        : pf;
      return { proposal: merged, originalIndex, override };
    })
    .filter(({ originalIndex }) =>
      acceptedFieldSet ? acceptedFieldSet.has(originalIndex) : true
    )
    .sort((a, b) => {
      const orderA =
        typeof a.proposal.normativeOrder === 'number' && a.proposal.normativeOrder > 0
          ? a.proposal.normativeOrder
          : a.originalIndex + 1;
      const orderB =
        typeof b.proposal.normativeOrder === 'number' && b.proposal.normativeOrder > 0
          ? b.proposal.normativeOrder
          : b.originalIndex + 1;
      return orderA - orderB || a.originalIndex - b.originalIndex;
    });

  const usedTechNames: string[] = [];
  const sourceFieldEntries: Array<{
    proposal: InterpretedFieldProposal;
    originalIndex: number;
    override?: NormativeFieldOverride;
  }> = filteredFieldEntries;

  const proposedFields: StructureField[] = sourceFieldEntries.map(
    ({ proposal: pf, originalIndex, override }, idx) => {
      const cleanTech = buildAutoTechnicalName(
        pf.technicalName || pf.label || `campo_${idx + 1}`,
        usedTechNames
      );
      usedTechNames.push(cleanTech);

      const section = pf.recordSection || 'Detalle';
      const sectionId = buildStableSectionId(section, pf.recordTypeCode);
      const pendingAttributes = detectFieldPendingAttributes(pf, outputType.family);
      const hasDerivedPosLength =
        typeof pf.startPosition === 'number' &&
        pf.startPosition > 0 &&
        typeof pf.endPosition === 'number' &&
        pf.endPosition >= pf.startPosition;
      const resolvedLength = pendingAttributes.includes('length')
        ? 0
        : pf.length > 0
        ? pf.length
        : hasDerivedPosLength
        ? pf.endPosition! - pf.startPosition! + 1
        : 0;

      const baseField = buildSmartStructureField({
        label: pf.label || cleanTech,
        dataType: pf.dataType || 'Texto',
        family: outputType.family,
        existingFields: [],
        sourceContractId: defaultContractId,
        required: pf.required,
        customLength: resolvedLength > 0 ? resolvedLength : undefined,
      });

      const resolvedEvidenceLevel = inferEvidenceLevel(
        pf.evidenceLevel || (pendingAttributes.length > 0 ? 'Pendiente' : undefined),
        pf.evidenceNote
      );
      const evidenceState = mapEvidenceLevelToSupportState(
        resolvedEvidenceLevel,
        pf.evidenceNote
      );

      const protection = deriveProtectedFieldAttributes(
        pf,
        resolvedEvidenceLevel,
        pendingAttributes
      );

      const resolvedSourceRole: NormativeDocumentRole =
        pf.sourceOrigin === 'Análisis interno complementario'
          ? 'Análisis regulatorio interno'
          : normativeSourceDoc.sourceRole || 'Anexo normativo oficial';
      const resolvedSourceDocId =
        resolvedSourceRole === 'Análisis regulatorio interno' && complementarySourceDoc
          ? complementarySourceDoc.id
          : normativeSourceDoc.id;
      const resolvedSourceFileName =
        resolvedSourceRole === 'Análisis regulatorio interno' &&
        interpretation.complementarySourceFileName
          ? interpretation.complementarySourceFileName
          : interpretation.sourceFileName;

      const evidenceSources: FieldEvidenceEntry[] = [
        {
          sourceDocId: resolvedSourceDocId,
          sourceFileName: resolvedSourceFileName,
          sourceRole: resolvedSourceRole,
          evidenceLevel: resolvedEvidenceLevel,
          documentLocation: pf.documentLocation || undefined,
          evidenceNote: pf.evidenceNote || 'Extraído de documento normativo.',
        },
      ];
      if (
        complementarySourceDoc &&
        (pf.sourceOrigin === 'Ambos (coincidente)' ||
          pf.sourceOrigin === 'En conflicto (Oficial vs. Interno)')
      ) {
        evidenceSources.push({
          sourceDocId: complementarySourceDoc.id,
          sourceFileName:
            interpretation.complementarySourceFileName || complementarySourceDoc.fileName || '',
          sourceRole: 'Análisis regulatorio interno',
          evidenceLevel:
            pf.sourceOrigin === 'En conflicto (Oficial vs. Interno)'
              ? 'Contradictorio'
              : resolvedEvidenceLevel,
          documentLocation: pf.documentLocation || undefined,
          evidenceNote:
            pf.sourceOrigin === 'En conflicto (Oficial vs. Interno)'
              ? `Contradicción detectada frente al análisis interno complementario: ${pf.evidenceNote}`
              : `Respaldado también por análisis regulatorio interno complementario.`,
        });
      }

      const confirmationState: FieldConfirmationState =
        override?.confirmationState ||
        (pendingAttributes.length > 0 || resolvedEvidenceLevel === 'Pendiente'
          ? 'Pendiente de definición'
          : resolvedEvidenceLevel === 'Contradictorio' || resolvedEvidenceLevel === 'Inferido'
          ? 'Pendiente de confirmación'
          : acceptedFieldSet && acceptedFieldSet.has(originalIndex)
          ? 'Confirmado'
          : 'Pendiente de confirmación');

      const resolvedStart =
        pf.startPosition && pf.startPosition > 0 ? pf.startPosition : undefined;
      const resolvedEnd =
        pf.endPosition && pf.endPosition > 0
          ? pf.endPosition
          : resolvedStart && resolvedLength > 0
          ? resolvedStart + resolvedLength - 1
          : undefined;

      const cleanAllowedValues = Array.isArray(pf.allowedValues)
        ? pf.allowedValues.map((v) => String(v).trim()).filter(Boolean)
        : [];

      const resolvedPrecision =
        pf.dataType === 'Decimal'
          ? pf.precision && pf.precision > 0
            ? pf.precision
            : pendingAttributes.includes('precision')
            ? undefined
            : resolvedLength || baseField.precision
          : undefined;
      const resolvedScale =
        pf.dataType === 'Decimal'
          ? pf.scale !== undefined && pf.scale >= 0
            ? pf.scale
            : pendingAttributes.includes('scale')
            ? undefined
            : baseField.scale
          : undefined;

      const resolvedMask =
        (pf.formatMask || '').trim() ||
        (pendingAttributes.includes('formatMask') ? '' : baseField.formatMask);

      return {
        ...baseField,
        id: buildStableNormalizedFieldId(sectionId, cleanTech),
        technicalName: cleanTech,
        label: pf.label || cleanTech,
        description: pf.description || baseField.description,
        recordSection: section,
        sectionId,
        recordTypeCode: pf.recordTypeCode?.trim() || undefined,
        order: idx + 1,
        normativeOrder:
          typeof pf.normativeOrder === 'number' && pf.normativeOrder > 0
            ? pf.normativeOrder
            : idx + 1,
        dataType: pf.dataType || baseField.dataType,
        length: resolvedLength,
        precision: resolvedPrecision,
        scale: resolvedScale,
        startPosition: resolvedStart,
        endPosition: resolvedEnd,
        formatMask: resolvedMask,
        allowedValues: cleanAllowedValues.length > 0 ? cleanAllowedValues : undefined,
        allowedValuesNote: pf.allowedValuesNote?.trim() || undefined,
        paddingChar: pf.paddingChar || baseField.paddingChar,
        alignment: pf.alignment || baseField.alignment,
        required: Boolean(pf.required),
        nullable: !pf.required,
        defaultValue: pf.defaultValue || '',
        protectionClass: protection.protectionClass,
        protectedAttributes:
          protection.protectedAttributes.length > 0
            ? protection.protectedAttributes
            : undefined,
        normativeProtectionReason: protection.normativeProtectionReason,
        evidenceState,
        evidenceLevel: resolvedEvidenceLevel,
        sourceDocId: resolvedSourceDocId,
        sourceRole: resolvedSourceRole,
        documentLocation: pf.documentLocation || undefined,
        evidenceSources,
        confirmationState,
        pendingAttributes: pendingAttributes.length > 0 ? pendingAttributes : undefined,
        evidenceSourceRef: formatEvidenceSourceRef(
          resolvedSourceFileName,
          pf.documentLocation,
          pf.evidenceNote
        ),
      };
    }
  );

  // Preserve explicit start/end positions when provided in the annex; otherwise recalculate cleanly
  const hasExplicitAnnexPositions = proposedFields.some(
    (f) => f.startPosition !== undefined && f.endPosition !== undefined
  );
  const normalizedFields = hasExplicitAnnexPositions
    ? proposedFields.map((f, idx) => ({
        ...f,
        order: idx + 1,
      }))
    : recalculateStructureFieldsForFamily(proposedFields, outputType.family);

  // Build normalized section definitions (reusable by future visual diagrammer)
  const sectionMap = new Map<string, OutputSectionDefinition>();
  for (const sec of coherentInterpretation.suggestedSections || []) {
    const sid = buildStableSectionId(sec.recordSection, sec.recordTypeCode);
    if (!sectionMap.has(sid)) {
      sectionMap.set(sid, {
        id: sid,
        recordSection: sec.recordSection,
        recordTypeCode: sec.recordTypeCode?.trim() || undefined,
        name: sec.name?.trim() || sec.recordSection,
        order: sectionMap.size + 1,
        description: sec.description?.trim() || undefined,
        isNormativeProtected: sec.evidenceLevel === 'Explícito',
      });
    }
  }
  for (const field of normalizedFields) {
    const sid = field.sectionId || buildStableSectionId(field.recordSection, field.recordTypeCode);
    if (!sectionMap.has(sid)) {
      sectionMap.set(sid, {
        id: sid,
        recordSection: field.recordSection,
        recordTypeCode: field.recordTypeCode,
        name: field.recordTypeCode
          ? `${field.recordSection} (${field.recordTypeCode})`
          : field.recordSection,
        order: sectionMap.size + 1,
        isNormativeProtected: field.protectionClass === 'Normativa protegida',
      });
    }
  }
  const normalizedSections = Array.from(sectionMap.values());

  const outputName =
    selection?.overrideOutputName?.trim() ||
    cfg.outputName.trim() ||
    meta.formatName.trim() ||
    `Salida ${interpretation.sourceFileName.replace(/\.[^.]+$/, '')}`;

  const rawSuggestedCode = (
    selection?.overrideOutputCode?.trim() ||
    cfg.outputCode ||
    ''
  )
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-');

  const finalCode =
    rawSuggestedCode &&
    !existingCodes.some((c) => c.toUpperCase() === rawSuggestedCode)
      ? rawSuggestedCode
      : buildAutoOutputCode(outputName, existingCodes);

  const applyDelivery =
    selection?.applyDeliveryRequirements !== false &&
    Boolean(interpretation.deliveryRequirements);
  const delivery = applyDelivery ? interpretation.deliveryRequirements : undefined;

  const resolvedChannelId = resolveDeliveryChannelIdFromText(
    delivery?.transmissionChannel,
    deliveryChannels,
    defaultChannelId
  );

  const baseDraft = buildQuickOutputDefaults({
    name: outputName,
    outputType,
    existingCodes,
    overrideCode: finalCode,
    regulator: resolvedRegulatorName,
    jurisdiction: matchedCountry,
    starterMode: 'empty',
    preserveExplicitPositions: true,
    customFields: normalizedFields,
    responsibleUser,
    defaultContractId,
    defaultChannelId: resolvedChannelId,
    nowDate,
    nowDateTime,
  });

  // Apply family-specific parameters extracted from the normative annex
  const csvOverride: Partial<CsvParameters> | undefined =
    outputType.family === 'CSV'
      ? {
          delimiter:
            cfg.delimiter === ',' || cfg.delimiter === '|' || cfg.delimiter === '\t'
              ? cfg.delimiter
              : ';',
          decimalSeparator: cfg.decimalSeparator === '.' ? '.' : ',',
          includeHeader: Boolean(cfg.includeHeader),
          bom: cfg.encoding === 'UTF-8 con BOM',
        }
      : undefined;

  const txtOverride: Partial<TxtParameters> | undefined =
    outputType.family === 'TXT'
      ? {
          mode: cfg.delimiter === 'Ancho fijo' || !cfg.delimiter ? 'Ancho fijo' : 'Delimitado',
          hasHeaderRecord: Boolean(cfg.hasHeaderRecord),
          hasFooterControlRecord: Boolean(cfg.hasFooterControlRecord),
        }
      : undefined;

  const xmlOverride: Partial<XmlParameters> | undefined =
    outputType.family === 'XML'
      ? {
          rootElement: cfg.xmlRootElement.trim() || 'EntregaRegulatoriaXML',
          targetNamespace: cfg.xmlNamespace.trim() || 'urn:regulatorio:anexo:v1',
        }
      : undefined;

  const pdfOverride: Partial<PdfParameters> | undefined =
    outputType.family === 'PDF' ? {} : undefined;

  const filteredValidationEntries = interpretation.suggestedValidations
    .map((v, originalIndex) => {
      const override = selection?.validationOverrides?.[originalIndex];
      const merged: InterpretedValidationProposal = override
        ? {
            ...v,
            name: override.name ?? v.name,
            severity: override.severity ?? v.severity,
            conditionExpression: override.conditionExpression ?? v.conditionExpression,
            diagnosticMessage: override.diagnosticMessage ?? v.diagnosticMessage,
          }
        : v;
      return { proposal: merged, originalIndex };
    })
    .filter(({ originalIndex }) =>
      acceptedValidationSet ? acceptedValidationSet.has(originalIndex) : true
    );

  const validationRules: OutputValidationRule[] = filteredValidationEntries.map(
    ({ proposal: v, originalIndex }, idx) => {
      const resolvedRuleEvLevel = inferEvidenceLevel(v.evidenceLevel, v.evidenceNote);
      const ruleEvidenceState = mapEvidenceLevelToSupportState(
        resolvedRuleEvLevel,
        v.evidenceNote
      );
      const ruleSourceRole: NormativeDocumentRole =
        v.sourceOrigin === 'Análisis interno complementario'
          ? 'Análisis regulatorio interno'
          : normativeSourceDoc.sourceRole || 'Anexo normativo oficial';
      const ruleSourceDocId =
        ruleSourceRole === 'Análisis regulatorio interno' && complementarySourceDoc
          ? complementarySourceDoc.id
          : normativeSourceDoc.id;
      const ruleSourceFileName =
        ruleSourceRole === 'Análisis regulatorio interno' &&
        interpretation.complementarySourceFileName
          ? interpretation.complementarySourceFileName
          : interpretation.sourceFileName;
      const isProtectedRule =
        v.normativeProtected === true ||
        (ruleEvidenceState === 'Sustento explícito' &&
          ruleSourceRole === 'Anexo normativo oficial');

      return {
        id: buildStableNormalizedRuleId(
          v.targetFieldTechnicalName || '*',
          v.name || `Validación normativa ${idx + 1}`,
          v.conditionExpression || 'NO_NULO'
        ),
        code: `REG-AI-${String(idx + 1).padStart(2, '0')}`,
        name: v.name || `Validación normativa ${idx + 1}`,
        layer: v.layer || 'Diseño y estructura',
        targetFieldOrRole: v.targetFieldTechnicalName || '*',
        conditionExpression: v.conditionExpression || 'NO_NULO',
        severity: v.severity || 'Advertencia',
        isNormativeProtected: isProtectedRule,
        normativeProtectionReason:
          v.normativeProtectionReason?.trim() ||
          (isProtectedRule
            ? `Regla respaldada explícitamente por el anexo normativo (${
                v.documentLocation || 'especificación oficial'
              }).`
            : undefined),
        owner: 'Política de salida y entrega',
        diagnosticMessage: v.diagnosticMessage || v.name,
        enabled: true,
        evidenceState: ruleEvidenceState,
        evidenceLevel: resolvedRuleEvLevel,
        sourceDocId: ruleSourceDocId,
        sourceRole: ruleSourceRole,
        documentLocation: v.documentLocation || undefined,
        confirmationState:
          resolvedRuleEvLevel === 'Pendiente'
            ? 'Pendiente de definición'
            : resolvedRuleEvLevel === 'Explícito' &&
              acceptedValidationSet &&
              acceptedValidationSet.has(originalIndex)
            ? 'Confirmado'
            : 'Pendiente de confirmación',
        evidenceSourceRef: formatEvidenceSourceRef(
          ruleSourceFileName,
          v.documentLocation,
          v.evidenceNote
        ),
      };
    }
  );

  const uninterpretedNotes =
    interpretation.uninterpretedItems.length > 0
      ? ` | Puntos por confirmar (${interpretation.uninterpretedItems.length}): ${interpretation.uninterpretedItems
          .map((u) => u.aspect)
          .slice(0, 4)
          .join(', ')}`
      : '';

  const resolvedEncoding: ConfiguredOutput['composition']['encoding'] =
    cfg.encoding === 'ASCII'
      ? 'UTF-8'
      : cfg.encoding || baseDraft.composition.encoding;

  const packageMembers = buildPackageMembersFromDelivery(
    delivery,
    baseDraft.id,
    baseDraft.version
  );

  const resolvedPackaging =
    delivery?.packaging || baseDraft.composition.packaging;
  const resolvedMaxPackageBytes =
    delivery?.maxPackageSizeMb && delivery.maxPackageSizeMb > 0
      ? Math.round(delivery.maxPackageSizeMb * 1024 * 1024)
      : baseDraft.composition.maxPackageBytes;

  const { signatureServiceRef, encryptionPolicy } =
    resolveDeliverySignatureAndEncryption(
      delivery,
      baseDraft.signatureServiceRef,
      baseDraft.encryptionPolicy
    );

  const deliveryConditionsNote = buildDeliveryConditionsNote(delivery);

  const resolvedCompositionDelimiter: ConfiguredOutput['composition']['delimiter'] =
    outputType.family === 'CSV'
      ? csvOverride?.delimiter || ';'
      : outputType.family === 'TXT'
      ? txtOverride?.mode === 'Ancho fijo'
        ? 'Ancho fijo'
        : cfg.delimiter && cfg.delimiter !== 'N/A'
        ? cfg.delimiter
        : '|'
      : 'N/A';

  const draft: ConfiguredOutput = {
    ...baseDraft,
    status: 'Borrador',
    description:
      (cfg.description || coherentInterpretation.summary || baseDraft.description) +
      uninterpretedNotes,
    composition: {
      ...baseDraft.composition,
      fileNamePattern:
        selection?.overrideFileNamePattern?.trim() ||
        cfg.fileNamePattern.trim() ||
        baseDraft.composition.fileNamePattern,
      encoding: resolvedEncoding,
      delimiter: resolvedCompositionDelimiter,
      decimalSeparator: cfg.decimalSeparator || baseDraft.composition.decimalSeparator,
      includeHeader: cfg.includeHeader,
      includeFooter: cfg.includeFooter,
      includeControlTotals: cfg.includeControlTotals,
      packaging: resolvedPackaging,
      maxPackageBytes: resolvedMaxPackageBytes,
      emptyDatasetPolicy:
        cfg.emptyDatasetPolicy || baseDraft.composition.emptyDatasetPolicy,
      packageMembers:
        packageMembers.length > 0
          ? packageMembers
          : baseDraft.composition.packageMembers,
    },
    csvParamsOverride: csvOverride,
    txtParamsOverride: txtOverride,
    xmlParamsOverride: xmlOverride,
    pdfParamsOverride: pdfOverride,
    sections: normalizedSections,
    validationRules,
    defaultDeliveryChannelId: resolvedChannelId,
    signatureServiceRef,
    encryptionPolicy,
    deliveryConditionsNote,
    sourceDocIds: complementarySourceDoc
      ? [normativeSourceDoc.id, complementarySourceDoc.id]
      : [normativeSourceDoc.id],
    versionHistory: [],
  };

  const canonicalFingerprint = computeCanonicalOutputFingerprint(draft);
  draft.fingerprint = canonicalFingerprint;
  draft.versionHistory = [
    {
      version: '1.0',
      status: 'Borrador',
      createdAt: nowDateTime,
      createdBy: responsibleUser,
      justification: `Estructura inicial sugerida por TOTALiA® desde anexo "${interpretation.sourceFileName}" (${
        meta.normativeReference || 'Referencia documental adjunta'
      }).`,
      changesSummary: [
        `Interpretados y confirmados ${normalizedFields.length} campo(s) y ${validationRules.length} validación(es) en familia ${outputType.family}.`,
        ...(packageMembers.length > 0
          ? [
              `Entrega multiarchivo configurada con ${packageMembers.length} archivo(s) y empaquetado ${resolvedPackaging}.`,
            ]
          : []),
        ...(interpretation.uninterpretedItems.length > 0
          ? [
              `${interpretation.uninterpretedItems.length} elemento(s) marcados para confirmación manual por ausencia o ambigüedad en el anexo.`,
            ]
          : []),
      ],
      fingerprint: canonicalFingerprint,
      derivationKind: 'Creación inicial',
    },
  ];

  const matchedFormats = matchCatalogFormatsForInterpretation(
    interpretation,
    regulatoryFormats,
    matchedCountry
  );

  return {
    draft,
    normativeSourceDoc,
    complementarySourceDoc,
    matchedCountry,
    matchedRegulatorName: resolvedRegulatorName,
    matchedOutputTypeId: outputType.id,
    matchedFormats,
    uninterpretedCount: interpretation.uninterpretedItems.length,
  };
}

/**
 * Compares a newly interpreted normative annex against an existing ConfiguredOutput (Scenario B: Normative Update)
 * and produces a structured before/after diff list with evidence classification and document locations.
 */
export function compareInterpretationWithExistingOutput(params: {
  interpretation: NormativeAnnexInterpretation;
  existingOutput: ConfiguredOutput;
  outputTypes: OutputType[];
  deliveryChannels?: DeliveryChannel[];
}): NormativeComparisonReport {
  const { interpretation, existingOutput, outputTypes, deliveryChannels } = params;
  const diffs: NormativeDiffItem[] = [];

  const existingByTech = new Map<string, StructureField>(
    existingOutput.fields.map((f) => [f.technicalName.toLowerCase(), f])
  );
  const incomingTechSet = new Set<string>();

  // 1. Compare fields (added & modified)
  interpretation.suggestedFields.forEach((pf, idx) => {
    const cleanTech = buildAutoTechnicalName(pf.technicalName || pf.label || `campo_${idx + 1}`, []);
    const key = cleanTech.toLowerCase();
    incomingTechSet.add(key);

    const evLevel = inferEvidenceLevel(pf.evidenceLevel, pf.evidenceNote);
    const evState = mapEvidenceLevelToSupportState(evLevel, pf.evidenceNote);
    const docLoc = (pf.documentLocation || '').trim() || 'No especificada en el documento';
    const existing = existingByTech.get(key);

    if (!existing) {
      diffs.push({
        id: `DIFF-FLD-ADD-${idx}`,
        category: 'field_added',
        categoryLabel: 'Campo agregado',
        elementKey: cleanTech,
        title: `Agregar campo "${pf.label || cleanTech}" (${cleanTech})`,
        beforeValue: 'No existe en la versión vigente',
        afterValue: `${pf.dataType} · long. ${pf.length} · ${
          pf.required ? 'Obligatorio' : 'Opcional'
        } · sección ${pf.recordSection}`,
        evidenceLevel: evLevel,
        evidenceState: evState,
        documentLocation: docLoc,
        evidenceNote: pf.evidenceNote || 'Campo detectado en el nuevo anexo normativo.',
        suggestedFieldIndex: idx,
      });
    } else {
      const changePartsBefore: string[] = [];
      const changePartsAfter: string[] = [];

      if (existing.dataType !== pf.dataType) {
        changePartsBefore.push(`Tipo: ${existing.dataType}`);
        changePartsAfter.push(`Tipo: ${pf.dataType}`);
      }
      if (existing.length !== pf.length) {
        changePartsBefore.push(`Long.: ${existing.length}`);
        changePartsAfter.push(`Long.: ${pf.length}`);
      }
      if (Boolean(existing.required) !== Boolean(pf.required)) {
        changePartsBefore.push(existing.required ? 'Obligatorio' : 'Opcional');
        changePartsAfter.push(pf.required ? 'Obligatorio' : 'Opcional');
      }
      if (existing.recordSection !== pf.recordSection) {
        changePartsBefore.push(`Sección: ${existing.recordSection}`);
        changePartsAfter.push(`Sección: ${pf.recordSection}`);
      }
      if (
        pf.dataType === 'Decimal' &&
        pf.scale !== undefined &&
        existing.scale !== undefined &&
        existing.scale !== pf.scale
      ) {
        changePartsBefore.push(`Decimales: ${existing.scale}`);
        changePartsAfter.push(`Decimales: ${pf.scale}`);
      }
      if (
        pf.formatMask &&
        existing.formatMask &&
        pf.formatMask.trim().toLowerCase() !== existing.formatMask.trim().toLowerCase()
      ) {
        changePartsBefore.push(`Máscara: ${existing.formatMask}`);
        changePartsAfter.push(`Máscara: ${pf.formatMask}`);
      }

      if (changePartsBefore.length > 0) {
        diffs.push({
          id: `DIFF-FLD-MOD-${idx}`,
          category: 'field_modified',
          categoryLabel: 'Campo modificado',
          elementKey: existing.technicalName,
          title: `Modificar campo "${existing.label}" (${existing.technicalName})`,
          beforeValue: changePartsBefore.join(' · '),
          afterValue: changePartsAfter.join(' · '),
          evidenceLevel: evLevel,
          evidenceState: evState,
          documentLocation: docLoc,
          evidenceNote: pf.evidenceNote || 'Cambio de especificación detectado en el anexo.',
          suggestedFieldIndex: idx,
          existingFieldId: existing.id,
        });
      }
    }
  });

  // 2. Removed fields (present in existing, absent from new annex)
  existingOutput.fields.forEach((existing) => {
    if (!incomingTechSet.has(existing.technicalName.toLowerCase())) {
      diffs.push({
        id: `DIFF-FLD-REM-${existing.id}`,
        category: 'field_removed',
        categoryLabel: 'Campo eliminado',
        elementKey: existing.technicalName,
        title: `Retirar campo "${existing.label}" (${existing.technicalName})`,
        beforeValue: `${existing.dataType} · long. ${existing.length} · ${
          existing.required ? 'Obligatorio' : 'Opcional'
        }`,
        afterValue: 'No figura en el anexo normativo actualizado',
        evidenceLevel: 'Inferido',
        evidenceState: 'Requiere confirmación',
        documentLocation: 'Ausente en la tabla de estructura del nuevo anexo',
        evidenceNote:
          'El campo existía en la versión anterior pero no fue encontrado en la especificación nueva. Confirme si debe retirarse.',
        existingFieldId: existing.id,
      });
    }
  });

  // 3. Structural / composition changes
  const cfg = interpretation.suggestedOutputConfig;
  const currentType = outputTypes.find((t) => t.id === existingOutput.outputTypeId);
  const structLoc =
    interpretation.detectedDocumentMeta.normativeReference || interpretation.sourceFileName;

  if (currentType && cfg.recommendedFamily && currentType.family !== cfg.recommendedFamily) {
    diffs.push({
      id: 'DIFF-STRUCT-FAMILY',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'recommendedFamily',
      title: 'Cambio de familia de archivo',
      beforeValue: currentType.family,
      afterValue: cfg.recommendedFamily,
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: `El anexo especifica familia ${cfg.recommendedFamily}.`,
      structuralProperty: 'family',
    });
  }

  const normalizedIncomingEncoding: ConfiguredOutput['composition']['encoding'] =
    cfg.encoding === 'ASCII' ? 'UTF-8' : cfg.encoding;
  if (
    normalizedIncomingEncoding &&
    normalizedIncomingEncoding !== existingOutput.composition.encoding
  ) {
    diffs.push({
      id: 'DIFF-STRUCT-ENCODING',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'encoding',
      title: 'Cambio de codificación de caracteres',
      beforeValue: existingOutput.composition.encoding,
      afterValue: normalizedIncomingEncoding,
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: `Codificación detectada en el anexo: ${normalizedIncomingEncoding}.`,
      structuralProperty: 'encoding',
    });
  }

  if (cfg.delimiter && cfg.delimiter !== existingOutput.composition.delimiter) {
    diffs.push({
      id: 'DIFF-STRUCT-DELIMITER',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'delimiter',
      title: 'Cambio de delimitador / modo de registro',
      beforeValue: existingOutput.composition.delimiter,
      afterValue: cfg.delimiter,
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: `Delimitador documentado: ${cfg.delimiter}.`,
      structuralProperty: 'delimiter',
    });
  }

  if (
    cfg.decimalSeparator &&
    cfg.decimalSeparator !== existingOutput.composition.decimalSeparator
  ) {
    diffs.push({
      id: 'DIFF-STRUCT-DECSEP',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'decimalSeparator',
      title: 'Cambio de separador decimal',
      beforeValue: existingOutput.composition.decimalSeparator,
      afterValue: cfg.decimalSeparator,
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: `Separador decimal especificado: "${cfg.decimalSeparator}".`,
      structuralProperty: 'decimalSeparator',
    });
  }

  if (Boolean(cfg.includeHeader) !== Boolean(existingOutput.composition.includeHeader)) {
    diffs.push({
      id: 'DIFF-STRUCT-HEADER',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'includeHeader',
      title: 'Cambio en inclusión de cabecera',
      beforeValue: existingOutput.composition.includeHeader ? 'Incluye cabecera' : 'Sin cabecera',
      afterValue: cfg.includeHeader ? 'Incluye cabecera' : 'Sin cabecera',
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: 'Indicador de fila/registro de cabecera en el anexo.',
      structuralProperty: 'includeHeader',
    });
  }

  if (
    Boolean(cfg.includeControlTotals) !==
    Boolean(existingOutput.composition.includeControlTotals)
  ) {
    diffs.push({
      id: 'DIFF-STRUCT-TOTALS',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'includeControlTotals',
      title: 'Cambio en totales de control / cierre',
      beforeValue: existingOutput.composition.includeControlTotals
        ? 'Incluye totales de control'
        : 'Sin totales de control',
      afterValue: cfg.includeControlTotals
        ? 'Incluye totales de control'
        : 'Sin totales de control',
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: 'Indicador de registro de totales de control en el anexo.',
      structuralProperty: 'includeControlTotals',
    });
  }

  if (
    cfg.fileNamePattern?.trim() &&
    cfg.fileNamePattern.trim() !== existingOutput.composition.fileNamePattern
  ) {
    diffs.push({
      id: 'DIFF-STRUCT-FILENAME',
      category: 'structure_changed',
      categoryLabel: 'Cambio estructural',
      elementKey: 'fileNamePattern',
      title: 'Cambio en convención de nombre de archivo',
      beforeValue: existingOutput.composition.fileNamePattern,
      afterValue: cfg.fileNamePattern.trim(),
      evidenceLevel: 'Explícito',
      evidenceState: 'Sustento explícito',
      documentLocation: structLoc,
      evidenceNote: 'Nuevo patrón oficial de nombrado detectado en el anexo.',
      structuralProperty: 'fileNamePattern',
    });
  }

  // 4. Validations comparison
  const existingRuleKeys = new Set(
    existingOutput.validationRules.map((r) =>
      `${r.targetFieldOrRole.toLowerCase()}|${normalizeSearchText(r.name)}|${r.conditionExpression.toLowerCase()}`
    )
  );
  const existingRuleByNameTarget = new Map(
    existingOutput.validationRules.map((r) => [
      `${r.targetFieldOrRole.toLowerCase()}|${normalizeSearchText(r.name)}`,
      r,
    ])
  );

  const matchedExistingRuleIds = new Set<string>();
  interpretation.suggestedValidations.forEach((v, idx) => {
    const exactKey = `${(v.targetFieldTechnicalName || '*').toLowerCase()}|${normalizeSearchText(
      v.name
    )}|${(v.conditionExpression || '').toLowerCase()}`;
    const nameKey = `${(v.targetFieldTechnicalName || '*').toLowerCase()}|${normalizeSearchText(
      v.name
    )}`;
    const matched = existingRuleByNameTarget.get(nameKey);
    if (matched) {
      matchedExistingRuleIds.add(matched.id);
    }
    if (!existingRuleKeys.has(exactKey) && !matched) {
      const evLevel = inferEvidenceLevel(v.evidenceLevel, v.evidenceNote);
      diffs.push({
        id: `DIFF-VAL-ADD-${idx}`,
        category: 'validation_added',
        categoryLabel: 'Nueva validación',
        elementKey: v.targetFieldTechnicalName || '*',
        title: `Agregar validación "${v.name}"`,
        beforeValue: 'No existe en la versión vigente',
        afterValue: `${v.severity} · ${v.layer} · ${v.conditionExpression}`,
        evidenceLevel: evLevel,
        evidenceState: mapEvidenceLevelToSupportState(evLevel, v.evidenceNote),
        documentLocation:
          (v.documentLocation || '').trim() || 'No especificada en el documento',
        evidenceNote: v.evidenceNote || 'Regla de validación detectada en el anexo.',
        suggestedValidationIndex: idx,
      });
    }
  });

  // 5. Delivery requirements comparison
  const del = interpretation.deliveryRequirements;
  if (del) {
    const delEvLevel = inferEvidenceLevel(del.evidenceLevel, del.evidenceNote);
    const delEvState = mapEvidenceLevelToSupportState(delEvLevel, del.evidenceNote);
    const delLoc =
      (del.documentLocation || '').trim() || 'Sección de entrega del anexo';

    if (del.packaging && del.packaging !== existingOutput.composition.packaging) {
      diffs.push({
        id: 'DIFF-DEL-PACKAGING',
        category: 'delivery_changed',
        categoryLabel: 'Condición de entrega',
        elementKey: 'packaging',
        title: 'Cambio de empaquetado de entrega',
        beforeValue: existingOutput.composition.packaging,
        afterValue: del.packaging,
        evidenceLevel: delEvLevel,
        evidenceState: delEvState,
        documentLocation: delLoc,
        evidenceNote:
          del.evidenceNote || `Empaquetado requerido en el anexo: ${del.packaging}.`,
        deliveryProperty: 'packaging',
      });
    }

    if (del.maxPackageSizeMb && del.maxPackageSizeMb > 0) {
      const targetBytes = Math.round(del.maxPackageSizeMb * 1024 * 1024);
      if (targetBytes !== existingOutput.composition.maxPackageBytes) {
        diffs.push({
          id: 'DIFF-DEL-MAXSIZE',
          category: 'delivery_changed',
          categoryLabel: 'Condición de entrega',
          elementKey: 'maxPackageBytes',
          title: 'Cambio de tamaño máximo de paquete',
          beforeValue: `${Math.round(existingOutput.composition.maxPackageBytes / (1024 * 1024))} MB`,
          afterValue: `${del.maxPackageSizeMb} MB`,
          evidenceLevel: delEvLevel,
          evidenceState: delEvState,
          documentLocation: delLoc,
          evidenceNote: del.evidenceNote || 'Tamaño máximo documentado en el anexo.',
          deliveryProperty: 'maxPackageBytes',
        });
      }
    }

    if (del.isMultiFile && del.packageFiles.length > 0) {
      const beforeSummary =
        existingOutput.composition.packageMembers.length > 0
          ? existingOutput.composition.packageMembers
              .map((m) => `${m.role} (${m.fileNamePattern})`)
              .join(', ')
          : 'Archivo único sin composición multiarchivo';
      const afterSummary = del.packageFiles
        .map((m) => `${m.role} (${m.fileNamePattern})`)
        .join(', ');
      if (beforeSummary !== afterSummary) {
        diffs.push({
          id: 'DIFF-DEL-MULTIFILE',
          category: 'delivery_changed',
          categoryLabel: 'Entrega multiarchivo',
          elementKey: 'packageMembers',
          title: `Composición multiarchivo (${del.packageFiles.length} archivo(s))`,
          beforeValue: beforeSummary,
          afterValue: afterSummary,
          evidenceLevel: delEvLevel,
          evidenceState: delEvState,
          documentLocation: delLoc,
          evidenceNote:
            del.evidenceNote ||
            'El anexo documenta entrega compuesta por múltiples archivos.',
          deliveryProperty: 'packageMembers',
        });
      }
    }

    const { signatureServiceRef, encryptionPolicy } =
      resolveDeliverySignatureAndEncryption(
        del,
        existingOutput.signatureServiceRef,
        existingOutput.encryptionPolicy
      );

    if (
      del.digitalSignatureRequired &&
      signatureServiceRef !== existingOutput.signatureServiceRef
    ) {
      diffs.push({
        id: 'DIFF-DEL-SIGNATURE',
        category: 'delivery_changed',
        categoryLabel: 'Condición de entrega',
        elementKey: 'signatureServiceRef',
        title: 'Requisito de firma digital',
        beforeValue: existingOutput.signatureServiceRef || 'Sin firma configurada',
        afterValue: signatureServiceRef,
        evidenceLevel: delEvLevel,
        evidenceState: delEvState,
        documentLocation: delLoc,
        evidenceNote:
          del.digitalSignatureStandard || del.evidenceNote || 'Firma digital exigida por norma.',
        deliveryProperty: 'signatureServiceRef',
      });
    }

    if (
      (del.encryptionRequired || del.encryptionPolicy) &&
      encryptionPolicy !== existingOutput.encryptionPolicy
    ) {
      diffs.push({
        id: 'DIFF-DEL-ENCRYPTION',
        category: 'delivery_changed',
        categoryLabel: 'Condición de entrega',
        elementKey: 'encryptionPolicy',
        title: 'Política de cifrado de entrega',
        beforeValue: existingOutput.encryptionPolicy,
        afterValue: `${encryptionPolicy}${
          del.encryptionDetail ? ` (${del.encryptionDetail})` : ''
        }`,
        evidenceLevel: delEvLevel,
        evidenceState: delEvState,
        documentLocation: delLoc,
        evidenceNote: del.encryptionDetail || del.evidenceNote || 'Cifrado exigido en el anexo.',
        deliveryProperty: 'encryptionPolicy',
      });
    }

    if (del.transmissionChannel?.trim()) {
      const nextChanId = resolveDeliveryChannelIdFromText(
        del.transmissionChannel,
        deliveryChannels,
        existingOutput.defaultDeliveryChannelId
      );
      if (nextChanId !== existingOutput.defaultDeliveryChannelId) {
        const beforeChan =
          deliveryChannels?.find((c) => c.id === existingOutput.defaultDeliveryChannelId)
            ?.name || existingOutput.defaultDeliveryChannelId;
        const afterChan =
          deliveryChannels?.find((c) => c.id === nextChanId)?.name ||
          del.transmissionChannel;
        diffs.push({
          id: 'DIFF-DEL-CHANNEL',
          category: 'delivery_changed',
          categoryLabel: 'Condición de entrega',
          elementKey: 'defaultDeliveryChannelId',
          title: 'Canal de transmisión documentado',
          beforeValue: beforeChan,
          afterValue: afterChan,
          evidenceLevel: delEvLevel,
          evidenceState: delEvState,
          documentLocation: delLoc,
          evidenceNote: del.evidenceNote || `Canal mencionado: ${del.transmissionChannel}`,
          deliveryProperty: 'defaultDeliveryChannelId',
        });
      }
    }

    const nextDelNote = buildDeliveryConditionsNote(del);
    if (nextDelNote && nextDelNote !== existingOutput.deliveryConditionsNote) {
      diffs.push({
        id: 'DIFF-DEL-NOTES',
        category: 'delivery_changed',
        categoryLabel: 'Condición de entrega',
        elementKey: 'deliveryConditionsNote',
        title: 'Restricciones y condiciones particulares de entrega',
        beforeValue: existingOutput.deliveryConditionsNote || 'Sin notas particulares',
        afterValue: nextDelNote,
        evidenceLevel: delEvLevel,
        evidenceState: delEvState,
        documentLocation: delLoc,
        evidenceNote: del.evidenceNote || 'Condiciones de entrega documentadas en el anexo.',
        deliveryProperty: 'deliveryConditionsNote',
      });
    }
  }

  return {
    targetOutputId: existingOutput.id,
    targetOutputCode: existingOutput.code,
    targetOutputVersion: existingOutput.version,
    diffs,
    summaryCounts: {
      fieldsAdded: diffs.filter((d) => d.category === 'field_added').length,
      fieldsRemoved: diffs.filter((d) => d.category === 'field_removed').length,
      fieldsModified: diffs.filter((d) => d.category === 'field_modified').length,
      structureChanges: diffs.filter((d) => d.category === 'structure_changed').length,
      validationsAdded: diffs.filter((d) => d.category === 'validation_added').length,
      validationsRemoved: diffs.filter((d) => d.category === 'validation_removed').length,
      deliveryChanges: diffs.filter((d) => d.category === 'delivery_changed').length,
    },
  };
}

/**
 * Applies ONLY the user-accepted diff items onto a newly created Borrador revision,
 * preserving all prior sourceDocIds and evidence on untouched items, and never mutating the published output.
 */
export function applyAcceptedNormativeDiffToRevision(params: {
  baseRevisionDraft: ConfiguredOutput;
  interpretation: NormativeAnnexInterpretation;
  comparison: NormativeComparisonReport;
  acceptedDiffIds: string[];
  normativeSourceDoc: NormativeSourceDoc;
  outputTypes: OutputType[];
  deliveryChannels?: DeliveryChannel[];
  fieldOverrides?: Record<number, NormativeFieldOverride>;
  validationOverrides?: Record<number, NormativeValidationOverride>;
}): {
  updatedRevision: ConfiguredOutput;
  appliedCount: number;
  appliedSummary: string[];
} {
  const {
    baseRevisionDraft,
    interpretation,
    comparison,
    acceptedDiffIds,
    normativeSourceDoc,
    outputTypes,
    deliveryChannels,
    fieldOverrides,
    validationOverrides,
  } = params;

  const acceptedSet = new Set(acceptedDiffIds);
  const acceptedDiffs = comparison.diffs.filter((d) => acceptedSet.has(d.id));

  let nextOutputTypeId = baseRevisionDraft.outputTypeId;
  let nextComposition = {
    ...baseRevisionDraft.composition,
    packageMembers: [...baseRevisionDraft.composition.packageMembers],
  };
  let nextFields = baseRevisionDraft.fields.map((f) => ({ ...f, mapping: { ...f.mapping } }));
  let nextRules = baseRevisionDraft.validationRules.map((r) => ({ ...r }));
  let nextSignatureRef = baseRevisionDraft.signatureServiceRef;
  let nextEncryptionPolicy = baseRevisionDraft.encryptionPolicy;
  let nextChannelId = baseRevisionDraft.defaultDeliveryChannelId;
  let nextDeliveryNote = baseRevisionDraft.deliveryConditionsNote;

  const cfg = interpretation.suggestedOutputConfig;
  const del = interpretation.deliveryRequirements;
  const appliedSummary: string[] = [];

  // Structural changes first (family affects field normalization)
  for (const diff of acceptedDiffs.filter((d) => d.category === 'structure_changed')) {
    if (diff.structuralProperty === 'family') {
      const targetType = outputTypes.find((t) => t.family === cfg.recommendedFamily);
      if (targetType) {
        nextOutputTypeId = targetType.id;
        appliedSummary.push(`Familia técnica actualizada a ${targetType.family}.`);
      }
    } else if (diff.structuralProperty === 'encoding') {
      nextComposition.encoding = cfg.encoding === 'ASCII' ? 'UTF-8' : cfg.encoding;
      appliedSummary.push(`Codificación actualizada a ${nextComposition.encoding}.`);
    } else if (diff.structuralProperty === 'delimiter') {
      nextComposition.delimiter = cfg.delimiter;
      appliedSummary.push(`Delimitador actualizado a ${cfg.delimiter}.`);
    } else if (diff.structuralProperty === 'decimalSeparator') {
      nextComposition.decimalSeparator = cfg.decimalSeparator;
      appliedSummary.push(`Separador decimal actualizado a "${cfg.decimalSeparator}".`);
    } else if (diff.structuralProperty === 'includeHeader') {
      nextComposition.includeHeader = Boolean(cfg.includeHeader);
      appliedSummary.push(
        `Cabecera: ${nextComposition.includeHeader ? 'habilitada' : 'deshabilitada'}.`
      );
    } else if (diff.structuralProperty === 'includeControlTotals') {
      nextComposition.includeControlTotals = Boolean(cfg.includeControlTotals);
      appliedSummary.push(
        `Totales de control: ${
          nextComposition.includeControlTotals ? 'habilitados' : 'deshabilitados'
        }.`
      );
    } else if (diff.structuralProperty === 'fileNamePattern' && cfg.fileNamePattern?.trim()) {
      nextComposition.fileNamePattern = cfg.fileNamePattern.trim();
      appliedSummary.push(`Patrón de archivo actualizado a ${nextComposition.fileNamePattern}.`);
    }
  }

  const activeFamily =
    outputTypes.find((t) => t.id === nextOutputTypeId)?.family || 'CSV';

  // Field removals
  const removedFieldIds = new Set(
    acceptedDiffs
      .filter((d) => d.category === 'field_removed' && d.existingFieldId)
      .map((d) => d.existingFieldId as string)
  );
  if (removedFieldIds.size > 0) {
    nextFields = nextFields.filter((f) => {
      if (removedFieldIds.has(f.id)) {
        appliedSummary.push(`Campo eliminado: ${f.technicalName}.`);
        return false;
      }
      return true;
    });
  }

  // Field modifications
  for (const diff of acceptedDiffs.filter(
    (d) =>
      d.category === 'field_modified' &&
      d.existingFieldId !== undefined &&
      d.suggestedFieldIndex !== undefined
  )) {
    const rawProposal = interpretation.suggestedFields[diff.suggestedFieldIndex!];
    if (!rawProposal) continue;
    const ov = fieldOverrides?.[diff.suggestedFieldIndex!];
    const pf: InterpretedFieldProposal = ov ? { ...rawProposal, ...ov } : rawProposal;
    const evState = mapEvidenceLevelToSupportState(pf.evidenceLevel, pf.evidenceNote);

    nextFields = nextFields.map((f) => {
      if (f.id !== diff.existingFieldId) return f;
      appliedSummary.push(
        `Campo modificado: ${f.technicalName} (${diff.beforeValue} -> ${diff.afterValue}).`
      );
      return {
        ...f,
        label: pf.label || f.label,
        dataType: pf.dataType || f.dataType,
        length: Math.max(1, pf.length || f.length),
        precision:
          pf.dataType === 'Decimal' ? pf.precision || pf.length || 18 : f.precision,
        scale: pf.dataType === 'Decimal' ? (pf.scale ?? 2) : f.scale,
        required: Boolean(pf.required),
        nullable: !pf.required,
        recordSection: pf.recordSection || f.recordSection,
        formatMask: pf.formatMask || f.formatMask,
        evidenceState: evState,
        sourceDocId: normativeSourceDoc.id,
        documentLocation: pf.documentLocation || diff.documentLocation,
        evidenceSourceRef: formatEvidenceSourceRef(
          interpretation.sourceFileName,
          pf.documentLocation || diff.documentLocation,
          pf.evidenceNote
        ),
      };
    });
  }

  // Field additions
  const existingTechNames = nextFields.map((f) => f.technicalName);
  for (const diff of acceptedDiffs.filter(
    (d) => d.category === 'field_added' && d.suggestedFieldIndex !== undefined
  )) {
    const rawProposal = interpretation.suggestedFields[diff.suggestedFieldIndex!];
    if (!rawProposal) continue;
    const ov = fieldOverrides?.[diff.suggestedFieldIndex!];
    const pf: InterpretedFieldProposal = ov ? { ...rawProposal, ...ov } : rawProposal;
    const cleanTech = buildAutoTechnicalName(
      pf.technicalName || pf.label,
      existingTechNames
    );
    existingTechNames.push(cleanTech);

    const smart = buildSmartStructureField({
      label: pf.label || cleanTech,
      dataType: pf.dataType || 'Texto',
      family: activeFamily,
      existingFields: nextFields,
      sourceContractId: baseRevisionDraft.dataContractId,
      required: pf.required,
      customLength: Math.max(1, pf.length || 20),
    });

    const evState = mapEvidenceLevelToSupportState(pf.evidenceLevel, pf.evidenceNote);
    nextFields.push({
      ...smart,
      id: `FLD-UPD-${Date.now().toString().slice(-4)}-${nextFields.length + 1}`,
      technicalName: cleanTech,
      label: pf.label || cleanTech,
      description: pf.description || smart.description,
      recordSection: pf.recordSection || 'Detalle',
      order: nextFields.length + 1,
      dataType: pf.dataType || smart.dataType,
      length: Math.max(1, pf.length || smart.length),
      precision:
        pf.dataType === 'Decimal' ? pf.precision || pf.length || 18 : smart.precision,
      scale: pf.dataType === 'Decimal' ? (pf.scale ?? 2) : smart.scale,
      formatMask: pf.formatMask || smart.formatMask,
      paddingChar: pf.paddingChar || smart.paddingChar,
      alignment: pf.alignment || smart.alignment,
      required: Boolean(pf.required),
      nullable: !pf.required,
      defaultValue: pf.defaultValue || '',
      protectionClass:
        evState === 'Sustento explícito' ? 'Normativa protegida' : 'Inferida pendiente',
      evidenceState: evState,
      sourceDocId: normativeSourceDoc.id,
      documentLocation: pf.documentLocation || diff.documentLocation,
      evidenceSourceRef: formatEvidenceSourceRef(
        interpretation.sourceFileName,
        pf.documentLocation || diff.documentLocation,
        pf.evidenceNote
      ),
    });
    appliedSummary.push(`Campo agregado: ${cleanTech} (${pf.dataType}, long. ${pf.length}).`);
  }

  // Validation additions
  for (const diff of acceptedDiffs.filter(
    (d) => d.category === 'validation_added' && d.suggestedValidationIndex !== undefined
  )) {
    const rawVal = interpretation.suggestedValidations[diff.suggestedValidationIndex!];
    if (!rawVal) continue;
    const ov = validationOverrides?.[diff.suggestedValidationIndex!];
    const v: InterpretedValidationProposal = ov ? { ...rawVal, ...ov } : rawVal;
    const evState = mapEvidenceLevelToSupportState(v.evidenceLevel, v.evidenceNote);

    nextRules.push({
      id: `VAL-UPD-${Date.now().toString().slice(-4)}-${nextRules.length + 1}`,
      code: `REG-UPD-${String(nextRules.length + 1).padStart(2, '0')}`,
      name: v.name,
      layer: v.layer || 'Diseño y estructura',
      targetFieldOrRole: v.targetFieldTechnicalName || '*',
      conditionExpression: v.conditionExpression || 'NO_NULO',
      severity: v.severity || 'Advertencia',
      isNormativeProtected: evState === 'Sustento explícito',
      owner: 'Política de salida y entrega',
      diagnosticMessage: v.diagnosticMessage || v.name,
      enabled: true,
      evidenceState: evState,
      sourceDocId: normativeSourceDoc.id,
      documentLocation: v.documentLocation || diff.documentLocation,
      evidenceSourceRef: formatEvidenceSourceRef(
        interpretation.sourceFileName,
        v.documentLocation || diff.documentLocation,
        v.evidenceNote
      ),
    });
    appliedSummary.push(`Validación agregada: ${v.name} (${v.severity}).`);
  }

  // Delivery changes
  if (del) {
    for (const diff of acceptedDiffs.filter((d) => d.category === 'delivery_changed')) {
      if (diff.deliveryProperty === 'packaging') {
        nextComposition.packaging = del.packaging;
        appliedSummary.push(`Empaquetado actualizado a ${del.packaging}.`);
      } else if (
        diff.deliveryProperty === 'maxPackageBytes' &&
        del.maxPackageSizeMb &&
        del.maxPackageSizeMb > 0
      ) {
        nextComposition.maxPackageBytes = Math.round(del.maxPackageSizeMb * 1024 * 1024);
        appliedSummary.push(`Tamaño máximo de paquete actualizado a ${del.maxPackageSizeMb} MB.`);
      } else if (diff.deliveryProperty === 'packageMembers') {
        nextComposition.packageMembers = buildPackageMembersFromDelivery(
          del,
          baseRevisionDraft.id,
          baseRevisionDraft.version
        );
        appliedSummary.push(
          `Entrega multiarchivo actualizada (${nextComposition.packageMembers.length} archivo(s)).`
        );
      } else if (diff.deliveryProperty === 'signatureServiceRef') {
        const res = resolveDeliverySignatureAndEncryption(
          del,
          nextSignatureRef,
          nextEncryptionPolicy
        );
        nextSignatureRef = res.signatureServiceRef;
        appliedSummary.push(`Firma digital actualizada: ${nextSignatureRef}.`);
      } else if (diff.deliveryProperty === 'encryptionPolicy') {
        const res = resolveDeliverySignatureAndEncryption(
          del,
          nextSignatureRef,
          nextEncryptionPolicy
        );
        nextEncryptionPolicy = res.encryptionPolicy;
        appliedSummary.push(`Política de cifrado actualizada: ${nextEncryptionPolicy}.`);
      } else if (diff.deliveryProperty === 'defaultDeliveryChannelId') {
        nextChannelId = resolveDeliveryChannelIdFromText(
          del.transmissionChannel,
          deliveryChannels,
          nextChannelId
        );
        appliedSummary.push(`Canal de entrega actualizado (${del.transmissionChannel}).`);
      } else if (diff.deliveryProperty === 'deliveryConditionsNote') {
        nextDeliveryNote = buildDeliveryConditionsNote(del);
        appliedSummary.push('Condiciones particulares de entrega actualizadas.');
      }
    }
  }

  const recalculatedFields = recalculateStructureFieldsForFamily(
    nextFields.map((f, idx) => ({ ...f, order: idx + 1 })),
    activeFamily
  );

  // Preserve ALL prior sourceDocIds and append the new normativeSourceDoc.id (deduplicated)
  const mergedSourceDocIds = Array.from(
    new Set([...(baseRevisionDraft.sourceDocIds || []), normativeSourceDoc.id])
  );

  const updatedHistory = [...baseRevisionDraft.versionHistory];
  if (updatedHistory.length > 0) {
    const lastIdx = updatedHistory.length - 1;
    updatedHistory[lastIdx] = {
      ...updatedHistory[lastIdx],
      justification:
        updatedHistory[lastIdx].justification ||
        `Actualización normativa aplicada desde "${interpretation.sourceFileName}" con confirmación granular (${acceptedDiffs.length} cambio(s)).`,
      changesSummary: [
        ...updatedHistory[lastIdx].changesSummary,
        ...appliedSummary,
      ],
    };
  }

  const updatedRevision: ConfiguredOutput = {
    ...baseRevisionDraft,
    status: 'Borrador',
    outputTypeId: nextOutputTypeId,
    composition: nextComposition,
    fields: recalculatedFields,
    validationRules: nextRules,
    signatureServiceRef: nextSignatureRef,
    encryptionPolicy: nextEncryptionPolicy,
    defaultDeliveryChannelId: nextChannelId,
    deliveryConditionsNote: nextDeliveryNote,
    sourceDocIds: mergedSourceDocIds,
    versionHistory: updatedHistory,
  };

  return {
    updatedRevision,
    appliedCount: acceptedDiffs.length,
    appliedSummary,
  };
}
