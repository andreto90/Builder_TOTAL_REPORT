import type {
  ConfiguredOutput,
  DataContract,
  FieldConfirmationState,
  FieldEvidenceLevel,
  NormativeSourceDoc,
  OutputSectionDefinition,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import { buildStableSectionId } from './annexInterpreterTypes.ts';
import {
  canEditFieldProperty,
  confirmNormalizedField,
  groupFieldsBySection,
} from './normativeNormalization.ts';
import { computeCanonicalOutputFingerprint } from './cryptoIntegrity.ts';
import { isRegulatoryConfiguredOutput } from './engine.ts';

export type EditableFieldProperty =
  | 'technicalName'
  | 'label'
  | 'description'
  | 'dataType'
  | 'length'
  | 'precision'
  | 'scale'
  | 'required'
  | 'nullable'
  | 'formatMask'
  | 'defaultValue'
  | 'startPosition'
  | 'endPosition'
  | 'allowedValues'
  | 'paddingChar'
  | 'alignment'
  | 'xmlNodeKind'
  | 'confirmationState';

export interface DiagrammerLibraryField {
  id: string;
  sourceKind: 'Contrato de datos' | 'Plantilla regulatoria';
  technicalName: string;
  label: string;
  description: string;
  dataType: StructureField['dataType'];
  length: number;
  precision?: number;
  scale?: number;
  required: boolean;
  formatMask: string;
  defaultSection: StructureField['recordSection'];
  sourceContractId?: string;
  sourceField?: string;
}

export interface VisualDiagrammerSessionInput {
  sourceOutput: ConfiguredOutput;
  family: TechnicalFamily;
  normativeSourceDocs: NormativeSourceDoc[];
  libraryFields: DiagrammerLibraryField[];
  readOnlyPublished: boolean;
  enforceNormativeProtection: boolean;
}

export interface FieldAttributeDiff {
  attribute: string;
  label: string;
  baselineValue: string;
  proposedValue: string;
  changed: boolean;
}

export interface FieldPendingChangeSummary {
  fieldId: string;
  technicalName: string;
  changeKind: 'Agregado' | 'Modificado' | 'Reordenado' | 'Movido de sección' | 'Eliminado';
  details: string[];
}

export interface PositionalFieldSlot {
  fieldId: string;
  technicalName: string;
  section: StructureField['recordSection'];
  startPosition: number;
  endPosition: number;
  length: number;
  hasOverlap: boolean;
  overlapWith: string[];
}

export interface PositionalOverlapIssue {
  fieldA: string;
  fieldB: string;
  startPosition: number;
  endPosition: number;
  message: string;
}

export interface PositionalGap {
  section: StructureField['recordSection'];
  startPosition: number;
  endPosition: number;
  length: number;
}

export interface PositionalSectionDiagnostics {
  section: StructureField['recordSection'];
  totalRecordLength: number;
  occupiedLength: number;
  slots: PositionalFieldSlot[];
  overlaps: PositionalOverlapIssue[];
  gaps: PositionalGap[];
  hasIssues: boolean;
}

export type DiagrammerIssueCategory =
  | 'Estructura'
  | 'Posicional'
  | 'Evidencia'
  | 'Protección'
  | 'Validación';

export interface DiagrammerValidationIssue {
  id: string;
  severity: 'Bloqueante' | 'Advertencia';
  category: DiagrammerIssueCategory;
  fieldId?: string;
  fieldTechnicalName?: string;
  message: string;
  suggestion: string;
}

export type NormativeComparisonStatus =
  | 'Coincide'
  | 'Ajustado por usuario'
  | 'Requiere revisión'
  | 'Nuevo en sesión';

export interface FieldNormativeComparisonRow {
  fieldId: string;
  technicalName: string;
  matchStatus: NormativeComparisonStatus;
  normativeAnnex: {
    presentInBaseline: boolean;
    description: string | null;
    dataType: string | null;
    length: number | null;
    precision: number | null;
    scale: number | null;
    positionRange: string | null;
    required: boolean | null;
    formatMask: string | null;
    allowedValues: string[] | null;
    evidenceLevel: FieldEvidenceLevel | null;
    evidenceSourceRef: string | null;
    documentTitle: string | null;
    documentLocation: string | null;
    applicableRules: string[];
  };
  proposedConfig: {
    description: string;
    dataType: StructureField['dataType'];
    length: number;
    precision?: number;
    scale?: number;
    positionRange: string | null;
    required: boolean;
    formatMask: string;
    allowedValues: string[];
    confirmationState: FieldConfirmationState;
    protectionClass: StructureField['protectionClass'];
    pendingAttributes: string[];
  };
  attributeDiffs: FieldAttributeDiff[];
}

export interface VisualDiagrammerSessionOutput {
  workingDraft: ConfiguredOutput;
  initialBaseline: ConfiguredOutput;
  pendingChanges: FieldPendingChangeSummary[];
  hasUnconfirmedChanges: boolean;
  validationIssues: DiagrammerValidationIssue[];
  blockingCount: number;
  warningCount: number;
  positionalDiagnostics: PositionalSectionDiagnostics[];
  readyForConfirmation: boolean;
  readOnlyPublished: boolean;
}

export interface DiagrammerHistoryState {
  baseline: ConfiguredOutput;
  past: ConfiguredOutput[];
  present: ConfiguredOutput;
  future: ConfiguredOutput[];
  lastActionLabel?: string;
}

export interface DiagrammerMutationResult {
  allowed: boolean;
  draft: ConfiguredOutput;
  reason?: string;
  blockedByProtection?: boolean;
  affectedFieldId?: string;
}

const SECTION_CANONICAL_ORDER: StructureField['recordSection'][] = [
  'Cabecera',
  'Detalle',
  'Nodo raíz / Hecho',
  'Cierre / Totales',
];

const MAX_HISTORY_ENTRIES = 50;

/**
 * Deeply clones a ConfiguredOutput so the visual diagrammer always works
 * on an isolated temporary working copy without mutating the source or baseline.
 */
export function cloneConfiguredOutput(output: ConfiguredOutput): ConfiguredOutput {
  return JSON.parse(JSON.stringify(output)) as ConfiguredOutput;
}

export function createDiagrammerHistory(
  sourceOutput: ConfiguredOutput
): DiagrammerHistoryState {
  const baseline = cloneConfiguredOutput(sourceOutput);
  return {
    baseline,
    past: [],
    present: cloneConfiguredOutput(sourceOutput),
    future: [],
    lastActionLabel: 'Sesión inicializada desde configuración actual',
  };
}

export function commitDiagrammerAction(
  history: DiagrammerHistoryState,
  nextDraft: ConfiguredOutput,
  actionLabel: string
): DiagrammerHistoryState {
  const snapshot = cloneConfiguredOutput(nextDraft);
  snapshot.fingerprint = computeCanonicalOutputFingerprint(snapshot);
  const nextPast = [...history.past, cloneConfiguredOutput(history.present)].slice(
    -MAX_HISTORY_ENTRIES
  );
  return {
    baseline: history.baseline,
    past: nextPast,
    present: snapshot,
    future: [],
    lastActionLabel: actionLabel,
  };
}

export function undoDiagrammerHistory(
  history: DiagrammerHistoryState
): DiagrammerHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  return {
    baseline: history.baseline,
    past: nextPast,
    present: cloneConfiguredOutput(previous),
    future: [cloneConfiguredOutput(history.present), ...history.future].slice(
      0,
      MAX_HISTORY_ENTRIES
    ),
    lastActionLabel: 'Cambio deshecho',
  };
}

export function redoDiagrammerHistory(
  history: DiagrammerHistoryState
): DiagrammerHistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  return {
    baseline: history.baseline,
    past: [...history.past, cloneConfiguredOutput(history.present)].slice(
      -MAX_HISTORY_ENTRIES
    ),
    present: cloneConfiguredOutput(next),
    future: nextFuture,
    lastActionLabel: 'Cambio rehecho',
  };
}

export function resetDiagrammerToBaseline(
  history: DiagrammerHistoryState
): DiagrammerHistoryState {
  return commitDiagrammerAction(
    history,
    cloneConfiguredOutput(history.baseline),
    'Restaurado al estado base de la sesión'
  );
}

/**
 * Determines whether a ConfiguredOutput + TechnicalFamily uses positional fixed-width spans.
 */
export function isFixedWidthStructure(
  draft: ConfiguredOutput,
  family: TechnicalFamily
): boolean {
  return (
    family === 'TXT' &&
    (draft.composition.delimiter === 'Ancho fijo' ||
      draft.txtParamsOverride?.mode === 'Ancho fijo' ||
      draft.fields.some((f) => typeof f.startPosition === 'number'))
  );
}

/**
 * Returns the compatible record sections allowed by the technical family contract.
 */
export function getAllowedSectionsForFamily(
  family: TechnicalFamily
): StructureField['recordSection'][] {
  switch (family) {
    case 'XBRL':
      return ['Nodo raíz / Hecho', 'Detalle'];
    case 'AVRO':
      return ['Detalle', 'Nodo raíz / Hecho'];
    case 'XML':
      return ['Cabecera', 'Detalle', 'Nodo raíz / Hecho', 'Cierre / Totales'];
    case 'TXT':
    case 'CSV':
    case 'XLSX':
    case 'PDF':
    default:
      return ['Cabecera', 'Detalle', 'Cierre / Totales'];
  }
}

/**
 * Evaluates whether moving a field to a target section is technically and normatively allowed.
 */
export function evaluateSectionMoveCompatibility(params: {
  field: StructureField;
  targetSection: StructureField['recordSection'];
  family: TechnicalFamily;
  isRegulatory: boolean;
  enforceNormativeProtection: boolean;
}): { allowed: boolean; reason: string } {
  const { field, targetSection, family, isRegulatory, enforceNormativeProtection } = params;
  const allowedSections = getAllowedSectionsForFamily(family);

  if (!allowedSections.includes(targetSection)) {
    return {
      allowed: false,
      reason: `La familia técnica ${family} no admite la sección "${targetSection}". Secciones compatibles: ${allowedSections.join(', ')}.`,
    };
  }

  if (field.recordSection !== targetSection && enforceNormativeProtection) {
    const perm = canEditFieldProperty(field, 'recordSection', isRegulatory);
    if (!perm.editable) {
      return {
        allowed: false,
        reason: `Movimiento bloqueado por protección normativa: "${field.technicalName}" no puede trasladarse de "${field.recordSection}" a "${targetSection}". ${perm.reason}`,
      };
    }
  }

  return {
    allowed: true,
    reason: `Sección "${targetSection}" compatible con la familia ${family}.`,
  };
}

function ensureSectionDefinition(
  sections: OutputSectionDefinition[] | undefined,
  recordSection: StructureField['recordSection'],
  recordTypeCode?: string
): OutputSectionDefinition[] {
  const list = [...(sections || [])];
  const sid = buildStableSectionId(recordSection, recordTypeCode);
  if (!list.some((s) => s.id === sid || s.recordSection === recordSection)) {
    list.push({
      id: sid,
      recordSection,
      recordTypeCode,
      name: recordTypeCode ? `${recordSection} (${recordTypeCode})` : recordSection,
      order:
        SECTION_CANONICAL_ORDER.indexOf(recordSection) >= 0
          ? SECTION_CANONICAL_ORDER.indexOf(recordSection) + 1
          : list.length + 1,
    });
  }
  return list.sort((a, b) => a.order - b.order);
}

/**
 * Rebuilds sequential `order` (1..N) across sections and performs controlled per-section
 * fixed-width position recalculation when requested. Preserves all unedited properties.
 */
export function recalculatePositionalLayoutForDraft(
  draft: ConfiguredOutput,
  family: TechnicalFamily
): ConfiguredOutput {
  const fixedWidth = isFixedWidthStructure(draft, family);
  const grouped = groupFieldsBySection(draft);
  const orderedFields: StructureField[] = [];
  let globalOrder = 1;

  for (const group of grouped) {
    let cursor = 1;
    for (const field of group.fields) {
      const safeLen = Math.max(1, field.length || 1);
      if (fixedWidth) {
        const startPosition = cursor;
        const endPosition = startPosition + safeLen - 1;
        cursor = endPosition + 1;
        orderedFields.push({
          ...field,
          order: globalOrder++,
          startPosition,
          endPosition,
        });
      } else {
        orderedFields.push({
          ...field,
          order: globalOrder++,
        });
      }
    }
  }

  return {
    ...draft,
    fields: orderedFields,
    fingerprint: computeCanonicalOutputFingerprint({ ...draft, fields: orderedFields }),
  };
}

/**
 * Performs real Drag and Drop reordering within a section or movement across compatible sections.
 * Enforces normative protection and family constraints; recalculates order and fixed-width
 * positions without dropping any unedited field attributes.
 */
export function moveFieldByDragDrop(params: {
  draft: ConfiguredOutput;
  fieldId: string;
  targetSection: StructureField['recordSection'];
  targetIndexInSection: number;
  family: TechnicalFamily;
  enforceNormativeProtection: boolean;
}): DiagrammerMutationResult {
  const {
    draft,
    fieldId,
    targetSection,
    targetIndexInSection,
    family,
    enforceNormativeProtection,
  } = params;

  const movingField = draft.fields.find((f) => f.id === fieldId);
  if (!movingField) {
    return {
      allowed: false,
      draft,
      reason: 'No se encontró el campo seleccionado para mover.',
    };
  }

  const isRegulatory = isRegulatoryConfiguredOutput(draft);
  const isCrossSection = movingField.recordSection !== targetSection;

  if (isCrossSection) {
    const compat = evaluateSectionMoveCompatibility({
      field: movingField,
      targetSection,
      family,
      isRegulatory,
      enforceNormativeProtection,
    });
    if (!compat.allowed) {
      return {
        allowed: false,
        draft,
        reason: compat.reason,
        blockedByProtection: compat.reason.includes('protección normativa'),
        affectedFieldId: fieldId,
      };
    }
  } else if (enforceNormativeProtection) {
    const orderPerm = canEditFieldProperty(movingField, 'order', isRegulatory);
    if (!orderPerm.editable) {
      return {
        allowed: false,
        draft,
        reason: `Reordenamiento bloqueado por protección normativa: "${movingField.technicalName}" tiene orden protegido. ${orderPerm.reason}`,
        blockedByProtection: true,
        affectedFieldId: fieldId,
      };
    }
  }

  // Group current fields by recordSection preserving current order within each section
  const buckets = new Map<StructureField['recordSection'], StructureField[]>();
  for (const sec of SECTION_CANONICAL_ORDER) {
    buckets.set(sec, []);
  }
  const sorted = [...draft.fields].sort((a, b) => a.order - b.order);
  for (const f of sorted) {
    const arr = buckets.get(f.recordSection) || [];
    arr.push(f);
    buckets.set(f.recordSection, arr);
  }

  const sourceList = buckets.get(movingField.recordSection) || [];
  const sourceIdx = sourceList.findIndex((f) => f.id === fieldId);
  if (sourceIdx < 0) {
    return { allowed: false, draft, reason: 'Campo no localizado en su sección origen.' };
  }

  // Remove from source bucket
  const [extracted] = sourceList.splice(sourceIdx, 1);

  const targetList = buckets.get(targetSection) || [];
  let clampedIdx = Math.max(0, Math.min(targetList.length, targetIndexInSection));

  // No-op check for exact same position in same section
  if (!isCrossSection && clampedIdx === sourceIdx) {
    sourceList.splice(sourceIdx, 0, extracted);
    return {
      allowed: true,
      draft,
      affectedFieldId: fieldId,
      reason: 'El campo ya se encontraba en la posición indicada.',
    };
  }

  // Update only section metadata if moved across sections; keep ALL other attributes intact
  const updatedField: StructureField = isCrossSection
    ? {
        ...extracted,
        recordSection: targetSection,
        sectionId: buildStableSectionId(targetSection, extracted.recordTypeCode),
      }
    : extracted;

  targetList.splice(clampedIdx, 0, updatedField);
  buckets.set(targetSection, targetList);

  // Flatten buckets in canonical section order while recalculating order + controlled TXT positions
  const fixedWidth = isFixedWidthStructure(draft, family);
  const nextFields: StructureField[] = [];
  let globalOrder = 1;

  for (const sec of SECTION_CANONICAL_ORDER) {
    const list = buckets.get(sec) || [];
    let posCursor = 1;
    for (const f of list) {
      const safeLen = Math.max(1, f.length || 1);
      if (fixedWidth) {
        const startPosition = posCursor;
        const endPosition = startPosition + safeLen - 1;
        posCursor = endPosition + 1;
        nextFields.push({
          ...f,
          order: globalOrder++,
          startPosition,
          endPosition,
        });
      } else {
        nextFields.push({
          ...f,
          order: globalOrder++,
        });
      }
    }
  }

  const nextSections = ensureSectionDefinition(
    draft.sections,
    targetSection,
    updatedField.recordTypeCode
  );

  const nextDraft: ConfiguredOutput = {
    ...draft,
    sections: nextSections,
    fields: nextFields,
  };
  nextDraft.fingerprint = computeCanonicalOutputFingerprint(nextDraft);

  return {
    allowed: true,
    draft: nextDraft,
    affectedFieldId: fieldId,
    reason: isCrossSection
      ? `Campo "${movingField.technicalName}" movido a "${targetSection}" (posición #${clampedIdx + 1} de la sección).`
      : `Campo "${movingField.technicalName}" reordenado a la posición #${clampedIdx + 1} en "${targetSection}".`,
  };
}

/**
 * Inserts a field from the reusable field library into a compatible section at the chosen index.
 */
export function insertFieldFromLibrary(params: {
  draft: ConfiguredOutput;
  libraryItem: DiagrammerLibraryField;
  targetSection: StructureField['recordSection'];
  targetIndexInSection?: number;
  family: TechnicalFamily;
}): DiagrammerMutationResult {
  const { draft, libraryItem, targetSection, targetIndexInSection, family } = params;
  const allowedSections = getAllowedSectionsForFamily(family);
  if (!allowedSections.includes(targetSection)) {
    return {
      allowed: false,
      draft,
      reason: `No se puede insertar "${libraryItem.technicalName}" en "${targetSection}": la familia ${family} solo admite ${allowedSections.join(', ')}.`,
    };
  }

  // Ensure deterministic unique technicalName
  const existingNames = new Set(draft.fields.map((f) => f.technicalName.toLowerCase()));
  let uniqueTechName = libraryItem.technicalName;
  let suffix = 2;
  while (existingNames.has(uniqueTechName.toLowerCase())) {
    uniqueTechName = `${libraryItem.technicalName}_${suffix++}`;
  }

  const existingIds = new Set(draft.fields.map((f) => f.id));
  let newId = `fld-diag-${uniqueTechName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  let idSeq = 2;
  while (existingIds.has(newId)) {
    newId = `fld-diag-${uniqueTechName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idSeq++}`;
  }

  const fixedWidth = isFixedWidthStructure(draft, family);
  const safeLen = Math.max(1, libraryItem.length || 12);
  const newField: StructureField = {
    id: newId,
    technicalName: uniqueTechName,
    label: libraryItem.label,
    description: libraryItem.description,
    recordSection: targetSection,
    sectionId: buildStableSectionId(targetSection),
    order: draft.fields.length + 1,
    dataType: libraryItem.dataType,
    physicalType:
      libraryItem.dataType === 'Decimal'
        ? `DECIMAL(${libraryItem.precision || 18},${libraryItem.scale ?? 2})`
        : libraryItem.dataType === 'Entero'
        ? `INTEGER(${safeLen})`
        : libraryItem.dataType === 'Fecha'
        ? `DATE(${safeLen})`
        : `VARCHAR(${safeLen})`,
    length: safeLen,
    lengthUnit: draft.fields[0]?.lengthUnit || 'Caracteres',
    precision: libraryItem.dataType === 'Decimal' ? libraryItem.precision ?? 18 : undefined,
    scale: libraryItem.dataType === 'Decimal' ? libraryItem.scale ?? 2 : undefined,
    required: libraryItem.required,
    nullable: !libraryItem.required,
    startPosition: fixedWidth ? 1 : undefined,
    endPosition: fixedWidth ? safeLen : undefined,
    formatMask: libraryItem.formatMask || '',
    defaultValue: '',
    paddingChar:
      fixedWidth && (libraryItem.dataType === 'Entero' || libraryItem.dataType === 'Decimal')
        ? '0'
        : fixedWidth
        ? ' '
        : 'Ninguno',
    alignment:
      libraryItem.dataType === 'Entero' || libraryItem.dataType === 'Decimal'
        ? 'Derecha'
        : 'Izquierda',
    overflowRule: 'Bloquear con error',
    protectionClass: 'Parametrizable',
    evidenceState: 'Requiere confirmación',
    evidenceLevel: 'Inferido',
    evidenceSourceRef:
      libraryItem.sourceKind === 'Contrato de datos'
        ? `Biblioteca de contrato de datos (${libraryItem.sourceContractId || 'activo'})`
        : 'Biblioteca de plantillas regulatorias (agregado en diagramador)',
    confirmationState: 'Pendiente de confirmación',
    xmlNodeKind: family === 'XML' ? 'Elemento' : undefined,
    mapping: {
      transformationKind: 'Directo',
      sourceContractId: libraryItem.sourceContractId || draft.dataContractId,
      sourceField: libraryItem.sourceField || '',
      expression: libraryItem.sourceField || '',
      isParameterizedPoint: false,
      emptyTreatment: libraryItem.required ? 'Error bloqueante' : 'Nulo explícito',
      mappingStatus: libraryItem.sourceField
        ? 'Propuesta automática (Requiere confirmación)'
        : 'Sin asignar',
    },
  };

  // Place into bucket at targetIndexInSection
  const buckets = new Map<StructureField['recordSection'], StructureField[]>();
  for (const sec of SECTION_CANONICAL_ORDER) {
    buckets.set(sec, []);
  }
  const sorted = [...draft.fields].sort((a, b) => a.order - b.order);
  for (const f of sorted) {
    const arr = buckets.get(f.recordSection) || [];
    arr.push(f);
    buckets.set(f.recordSection, arr);
  }
  const targetList = buckets.get(targetSection) || [];
  const insertAt =
    typeof targetIndexInSection === 'number'
      ? Math.max(0, Math.min(targetList.length, targetIndexInSection))
      : targetList.length;
  targetList.splice(insertAt, 0, newField);
  buckets.set(targetSection, targetList);

  const nextFields: StructureField[] = [];
  let globalOrder = 1;
  for (const sec of SECTION_CANONICAL_ORDER) {
    const list = buckets.get(sec) || [];
    let posCursor = 1;
    for (const f of list) {
      const len = Math.max(1, f.length || 1);
      if (fixedWidth) {
        const startPosition = posCursor;
        const endPosition = startPosition + len - 1;
        posCursor = endPosition + 1;
        nextFields.push({
          ...f,
          order: globalOrder++,
          startPosition,
          endPosition,
        });
      } else {
        nextFields.push({
          ...f,
          order: globalOrder++,
        });
      }
    }
  }

  const nextSections = ensureSectionDefinition(draft.sections, targetSection);
  const nextDraft: ConfiguredOutput = {
    ...draft,
    sections: nextSections,
    fields: nextFields,
  };
  nextDraft.fingerprint = computeCanonicalOutputFingerprint(nextDraft);

  return {
    allowed: true,
    draft: nextDraft,
    affectedFieldId: newId,
    reason: `Campo "${uniqueTechName}" insertado desde biblioteca en "${targetSection}" (posición #${insertAt + 1}).`,
  };
}

/**
 * Updates a single contextual property on a field while strictly enforcing normative
 * attribute protection and preserving all unedited properties.
 */
export function updateFieldPropertyContextual(params: {
  draft: ConfiguredOutput;
  fieldId: string;
  property: EditableFieldProperty;
  value: unknown;
  family: TechnicalFamily;
  enforceNormativeProtection: boolean;
}): DiagrammerMutationResult {
  const { draft, fieldId, property, value, family, enforceNormativeProtection } = params;
  const target = draft.fields.find((f) => f.id === fieldId);
  if (!target) {
    return {
      allowed: false,
      draft,
      reason: 'Campo no encontrado en la copia de trabajo.',
    };
  }

  const isRegulatory = isRegulatoryConfiguredOutput(draft);
  if (enforceNormativeProtection) {
    const perm = canEditFieldProperty(target, property, isRegulatory);
    if (!perm.editable) {
      return {
        allowed: false,
        draft,
        reason: perm.reason,
        blockedByProtection: true,
        affectedFieldId: fieldId,
      };
    }
  }

  const fixedWidth = isFixedWidthStructure(draft, family);
  const patched: StructureField = { ...target };

  switch (property) {
    case 'technicalName': {
      const clean = String(value ?? '').trim();
      if (!clean) {
        return {
          allowed: false,
          draft,
          reason: 'El nombre técnico del campo no puede quedar vacío.',
          affectedFieldId: fieldId,
        };
      }
      patched.technicalName = clean;
      break;
    }
    case 'label':
      patched.label = String(value ?? '');
      break;
    case 'description':
      patched.description = String(value ?? '');
      break;
    case 'dataType': {
      const dt = value as StructureField['dataType'];
      patched.dataType = dt;
      if (dt === 'Decimal') {
        if (patched.precision === undefined) patched.precision = 18;
        if (patched.scale === undefined) patched.scale = 2;
      }
      break;
    }
    case 'length': {
      const num = Math.max(0, Math.floor(Number(value) || 0));
      patched.length = num;
      if (fixedWidth && typeof patched.startPosition === 'number') {
        patched.endPosition = patched.startPosition + Math.max(1, num) - 1;
      }
      break;
    }
    case 'precision': {
      const num =
        value === '' || value === undefined || value === null
          ? undefined
          : Math.max(1, Math.floor(Number(value) || 0));
      patched.precision = num;
      break;
    }
    case 'scale': {
      const num =
        value === '' || value === undefined || value === null
          ? undefined
          : Math.max(0, Math.floor(Number(value) || 0));
      patched.scale = num;
      break;
    }
    case 'required': {
      const req = Boolean(value);
      patched.required = req;
      patched.nullable = !req;
      break;
    }
    case 'nullable':
      patched.nullable = Boolean(value);
      break;
    case 'formatMask':
      patched.formatMask = String(value ?? '');
      break;
    case 'defaultValue':
      patched.defaultValue = String(value ?? '');
      break;
    case 'startPosition': {
      const start = Math.max(1, Math.floor(Number(value) || 1));
      patched.startPosition = start;
      patched.endPosition = start + Math.max(1, patched.length || 1) - 1;
      break;
    }
    case 'endPosition': {
      const end = Math.max(1, Math.floor(Number(value) || 1));
      const start = patched.startPosition || 1;
      if (end < start) {
        return {
          allowed: false,
          draft,
          reason: `La posición final (${end}) no puede ser menor que la posición inicial (${start}).`,
          affectedFieldId: fieldId,
        };
      }
      patched.endPosition = end;
      patched.length = end - start + 1;
      break;
    }
    case 'allowedValues': {
      const arr = Array.isArray(value)
        ? value.map((v) => String(v).trim()).filter(Boolean)
        : String(value ?? '')
            .split(/[,;|]/)
            .map((v) => v.trim())
            .filter(Boolean);
      patched.allowedValues = arr.length > 0 ? arr : undefined;
      break;
    }
    case 'paddingChar':
      patched.paddingChar = value as StructureField['paddingChar'];
      break;
    case 'alignment':
      patched.alignment = value as StructureField['alignment'];
      break;
    case 'xmlNodeKind':
      patched.xmlNodeKind = value as StructureField['xmlNodeKind'];
      break;
    case 'confirmationState':
      patched.confirmationState = value as FieldConfirmationState;
      break;
  }

  // Clear pending attribute tag if it was just explicitly populated with a valid value
  if (patched.pendingAttributes && patched.pendingAttributes.includes(property)) {
    const resolved =
      (property === 'length' && patched.length > 0) ||
      (property === 'precision' && (patched.precision ?? 0) > 0) ||
      (property === 'scale' && patched.scale !== undefined) ||
      (property === 'formatMask' && patched.formatMask.trim().length > 0) ||
      (property === 'allowedValues' && (patched.allowedValues?.length ?? 0) > 0) ||
      (property === 'startPosition' && (patched.startPosition ?? 0) > 0);
    if (resolved) {
      patched.pendingAttributes = patched.pendingAttributes.filter((a) => a !== property);
      if (
        patched.pendingAttributes.length === 0 &&
        patched.confirmationState === 'Pendiente de definición'
      ) {
        patched.confirmationState = 'Pendiente de confirmación';
      }
    }
  }

  const nextFields = draft.fields.map((f) => (f.id === fieldId ? patched : f));
  const nextDraft: ConfiguredOutput = {
    ...draft,
    fields: nextFields,
  };
  nextDraft.fingerprint = computeCanonicalOutputFingerprint(nextDraft);

  return {
    allowed: true,
    draft: nextDraft,
    affectedFieldId: fieldId,
    reason: `Propiedad "${property}" actualizada en "${patched.technicalName}".`,
  };
}

/**
 * Removes a field from the temporary working copy if not blocked by normative protection.
 */
export function removeFieldFromDiagrammer(params: {
  draft: ConfiguredOutput;
  fieldId: string;
  family: TechnicalFamily;
  enforceNormativeProtection: boolean;
}): DiagrammerMutationResult {
  const { draft, fieldId, family, enforceNormativeProtection } = params;
  const target = draft.fields.find((f) => f.id === fieldId);
  if (!target) {
    return { allowed: false, draft, reason: 'Campo no encontrado.' };
  }
  if (draft.fields.length <= 1) {
    return {
      allowed: false,
      draft,
      reason: 'La salida debe conservar al menos un campo en su estructura.',
      affectedFieldId: fieldId,
    };
  }
  const isRegulatory = isRegulatoryConfiguredOutput(draft);
  if (
    enforceNormativeProtection &&
    isRegulatory &&
    target.protectionClass === 'Normativa protegida'
  ) {
    return {
      allowed: false,
      draft,
      blockedByProtection: true,
      affectedFieldId: fieldId,
      reason: `No se puede eliminar "${target.technicalName}" porque está protegido por norma oficial (${target.evidenceSourceRef || 'anexo regulatorio'}).`,
    };
  }

  const remaining = draft.fields.filter((f) => f.id !== fieldId);
  const recalculated = recalculatePositionalLayoutForDraft(
    { ...draft, fields: remaining },
    family
  );
  return {
    allowed: true,
    draft: recalculated,
    affectedFieldId: fieldId,
    reason: `Campo "${target.technicalName}" retirado de la copia de trabajo.`,
  };
}

/**
 * Confirms a field explicitly in the working copy using the Incremento 5.1 contract.
 */
export function confirmFieldInDiagrammer(
  draft: ConfiguredOutput,
  fieldId: string
): DiagrammerMutationResult {
  const res = confirmNormalizedField(draft, fieldId);
  if (!res.confirmed) {
    return {
      allowed: false,
      draft,
      reason: res.reason,
      affectedFieldId: fieldId,
    };
  }
  const next = {
    ...res.updatedOutput,
    fingerprint: computeCanonicalOutputFingerprint(res.updatedOutput),
  };
  return {
    allowed: true,
    draft: next,
    affectedFieldId: fieldId,
    reason: 'Campo confirmado en la copia de trabajo.',
  };
}

/**
 * Enables or disables a validation rule while respecting normative rule protection.
 */
export function toggleFieldValidationRule(params: {
  draft: ConfiguredOutput;
  ruleId: string;
  enabled: boolean;
  enforceNormativeProtection: boolean;
}): DiagrammerMutationResult {
  const { draft, ruleId, enabled, enforceNormativeProtection } = params;
  const target = draft.validationRules.find((r) => r.id === ruleId);
  if (!target) {
    return { allowed: false, draft, reason: 'Regla de validación no encontrada.' };
  }
  if (enforceNormativeProtection && target.isNormativeProtected && !enabled) {
    return {
      allowed: false,
      draft,
      blockedByProtection: true,
      reason: `La regla normativa "${target.code} — ${target.name}" está protegida y no puede deshabilitarse sin nueva revisión normativa.`,
    };
  }

  const nextRules = draft.validationRules.map((r) =>
    r.id === ruleId ? { ...r, enabled } : r
  );
  const nextDraft: ConfiguredOutput = {
    ...draft,
    validationRules: nextRules,
  };
  nextDraft.fingerprint = computeCanonicalOutputFingerprint(nextDraft);

  return {
    allowed: true,
    draft: nextDraft,
    reason: `Regla "${target.code}" ${enabled ? 'habilitada' : 'deshabilitada'} en la copia de trabajo.`,
  };
}

/**
 * Adds a contextual validation rule for a field inside the temporary working copy.
 */
export function addContextualValidationRule(params: {
  draft: ConfiguredOutput;
  fieldTechnicalName: string;
  name: string;
  conditionExpression: string;
  severity: 'Bloqueante' | 'Advertencia';
  diagnosticMessage: string;
}): DiagrammerMutationResult {
  const { draft, fieldTechnicalName, name, conditionExpression, severity, diagnosticMessage } =
    params;
  if (!name.trim() || !conditionExpression.trim()) {
    return {
      allowed: false,
      draft,
      reason: 'Debe indicar nombre y expresión de condición para crear la validación.',
    };
  }
  const seq = draft.validationRules.length + 1;
  const newRule: OutputValidationRule = {
    id: `vr-diag-${seq}-${fieldTechnicalName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
    code: `VAL-DIAG-${String(seq).padStart(2, '0')}`,
    name: name.trim(),
    layer: 'Diseño y estructura',
    targetFieldOrRole: fieldTechnicalName,
    conditionExpression: conditionExpression.trim(),
    severity,
    isNormativeProtected: false,
    owner: 'Política de salida y entrega',
    diagnosticMessage: diagnosticMessage.trim() || `Incumplimiento en regla ${name.trim()}.`,
    enabled: true,
    evidenceState: 'Requiere confirmación',
    evidenceLevel: 'Inferido',
    confirmationState: 'Pendiente de confirmación',
  };

  const nextDraft: ConfiguredOutput = {
    ...draft,
    validationRules: [...draft.validationRules, newRule],
  };
  nextDraft.fingerprint = computeCanonicalOutputFingerprint(nextDraft);

  return {
    allowed: true,
    draft: nextDraft,
    reason: `Validación "${newRule.code}" agregada sobre "${fieldTechnicalName}".`,
  };
}

/**
 * Analyzes positional character ranges per section for fixed-width files,
 * detecting exact occupied spans, overlaps (solapamientos), and gaps (huecos).
 */
export function analyzePositionalLayout(
  draft: ConfiguredOutput,
  family: TechnicalFamily
): PositionalSectionDiagnostics[] {
  if (!isFixedWidthStructure(draft, family)) {
    return [];
  }

  const groups = groupFieldsBySection(draft);
  const results: PositionalSectionDiagnostics[] = [];

  for (const group of groups) {
    if (group.fields.length === 0) continue;
    const rawSlots = group.fields.map((f) => {
      const start = Math.max(1, f.startPosition ?? 1);
      const len = Math.max(1, f.length || 1);
      const end =
        typeof f.endPosition === 'number' && f.endPosition >= start
          ? f.endPosition
          : start + len - 1;
      return {
        fieldId: f.id,
        technicalName: f.technicalName,
        section: group.section.recordSection,
        startPosition: start,
        endPosition: end,
        length: end - start + 1,
        hasOverlap: false,
        overlapWith: [] as string[],
      };
    });

    const overlaps: PositionalOverlapIssue[] = [];
    for (let i = 0; i < rawSlots.length; i++) {
      for (let j = i + 1; j < rawSlots.length; j++) {
        const a = rawSlots[i];
        const b = rawSlots[j];
        const overlapStart = Math.max(a.startPosition, b.startPosition);
        const overlapEnd = Math.min(a.endPosition, b.endPosition);
        if (overlapStart <= overlapEnd) {
          a.hasOverlap = true;
          b.hasOverlap = true;
          if (!a.overlapWith.includes(b.technicalName)) a.overlapWith.push(b.technicalName);
          if (!b.overlapWith.includes(a.technicalName)) b.overlapWith.push(a.technicalName);
          overlaps.push({
            fieldA: a.technicalName,
            fieldB: b.technicalName,
            startPosition: overlapStart,
            endPosition: overlapEnd,
            message: `Solapamiento entre "${a.technicalName}" [${a.startPosition}..${a.endPosition}] y "${b.technicalName}" [${b.startPosition}..${b.endPosition}] en posiciones [${overlapStart}..${overlapEnd}].`,
          });
        }
      }
    }

    // Detect positional gaps between position 1 and maxEnd
    const sortedByStart = [...rawSlots].sort((a, b) => a.startPosition - b.startPosition);
    const gaps: PositionalGap[] = [];
    let coveredUpTo = 0;
    for (const slot of sortedByStart) {
      if (slot.startPosition > coveredUpTo + 1) {
        const gapStart = coveredUpTo + 1;
        const gapEnd = slot.startPosition - 1;
        gaps.push({
          section: group.section.recordSection,
          startPosition: gapStart,
          endPosition: gapEnd,
          length: gapEnd - gapStart + 1,
        });
      }
      coveredUpTo = Math.max(coveredUpTo, slot.endPosition);
    }

    const totalRecordLength = coveredUpTo;
    const occupiedChars = new Set<number>();
    for (const slot of rawSlots) {
      for (let p = slot.startPosition; p <= slot.endPosition; p++) {
        occupiedChars.add(p);
      }
    }

    results.push({
      section: group.section.recordSection,
      totalRecordLength,
      occupiedLength: occupiedChars.size,
      slots: rawSlots,
      overlaps,
      gaps,
      hasIssues: overlaps.length > 0 || gaps.length > 0,
    });
  }

  return results;
}

/**
 * Immediate structural, positional, evidence, and protection validation for the diagrammer.
 */
export function validateDiagrammerStructure(
  draft: ConfiguredOutput,
  family: TechnicalFamily
): DiagrammerValidationIssue[] {
  const issues: DiagrammerValidationIssue[] = [];

  if (draft.fields.length === 0) {
    issues.push({
      id: 'iss-empty-structure',
      severity: 'Bloqueante',
      category: 'Estructura',
      message: 'La estructura no contiene ningún campo definido.',
      suggestion: 'Arrastre campos desde la biblioteca estructural o importe un anexo con TOTALiA®.',
    });
    return issues;
  }

  // Duplicate technicalName within same section
  const seenPerSection = new Map<string, StructureField>();
  for (const field of draft.fields) {
    const key = `${field.recordSection}::${field.technicalName.toLowerCase()}`;
    const existing = seenPerSection.get(key);
    if (existing) {
      issues.push({
        id: `iss-dup-${field.id}`,
        severity: 'Bloqueante',
        category: 'Estructura',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `Nombre técnico duplicado "${field.technicalName}" en la sección "${field.recordSection}".`,
        suggestion: 'Renombre uno de los campos en el inspector de propiedades.',
      });
    } else {
      seenPerSection.set(key, field);
    }

    if (!field.length || field.length <= 0) {
      issues.push({
        id: `iss-len-${field.id}`,
        severity: 'Bloqueante',
        category: 'Estructura',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `El campo "${field.technicalName}" tiene longitud ${field.length ?? 0} (debe ser mayor que 0).`,
        suggestion: 'Defina una longitud válida en el inspector de propiedades.',
      });
    }

    if (
      field.dataType === 'Decimal' &&
      typeof field.precision === 'number' &&
      typeof field.scale === 'number' &&
      field.scale >= field.precision
    ) {
      issues.push({
        id: `iss-dec-${field.id}`,
        severity: 'Bloqueante',
        category: 'Estructura',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `En "${field.technicalName}", la escala decimal (${field.scale}) debe ser menor que la precisión (${field.precision}).`,
        suggestion: 'Ajuste precisión y escala en el inspector de propiedades.',
      });
    }

    if (field.evidenceLevel === 'Contradictorio' || field.evidenceState === 'Fuentes en conflicto') {
      issues.push({
        id: `iss-conflict-${field.id}`,
        severity: 'Bloqueante',
        category: 'Evidencia',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `El campo "${field.technicalName}" presenta contradicción entre fuentes documentales.`,
        suggestion: 'Revise la pestaña Comparación normativa y confirme la definición vigente.',
      });
    }

    if (field.pendingAttributes && field.pendingAttributes.length > 0) {
      issues.push({
        id: `iss-pending-${field.id}`,
        severity: 'Advertencia',
        category: 'Evidencia',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `Atributos pendientes de definición en "${field.technicalName}": ${field.pendingAttributes.join(', ')}.`,
        suggestion: 'Diligencie los atributos faltantes en el inspector y confirme el campo.',
      });
    }

    if (field.confirmationState && field.confirmationState !== 'Confirmado') {
      issues.push({
        id: `iss-confirm-${field.id}`,
        severity: 'Advertencia',
        category: 'Evidencia',
        fieldId: field.id,
        fieldTechnicalName: field.technicalName,
        message: `El campo "${field.technicalName}" figura como "${field.confirmationState}".`,
        suggestion: 'Verifique contra el anexo normativo y pulse "Confirmar campo".',
      });
    }
  }

  // Fixed-width positional diagnostics
  const posDiags = analyzePositionalLayout(draft, family);
  for (const secDiag of posDiags) {
    secDiag.overlaps.forEach((ov, idx) => {
      issues.push({
        id: `iss-overlap-${secDiag.section}-${idx}`,
        severity: 'Bloqueante',
        category: 'Posicional',
        fieldTechnicalName: ov.fieldB,
        message: `[${secDiag.section}] ${ov.message}`,
        suggestion: 'Use "Recalcular posiciones" o corrija inicio/longitud en el inspector.',
      });
    });
    secDiag.gaps.forEach((gap, idx) => {
      issues.push({
        id: `iss-gap-${secDiag.section}-${idx}`,
        severity: 'Advertencia',
        category: 'Posicional',
        message: `[${secDiag.section}] Hueco posicional sin asignar en [${gap.startPosition}..${gap.endPosition}] (${gap.length} car.).`,
        suggestion: 'Verifique si el anexo contempla relleno o ejecute "Recalcular posiciones".',
      });
    });
  }

  // Normative rules disabled warning
  for (const rule of draft.validationRules) {
    if (rule.isNormativeProtected && !rule.enabled) {
      issues.push({
        id: `iss-rule-dis-${rule.id}`,
        severity: 'Bloqueante',
        category: 'Protección',
        fieldTechnicalName: rule.targetFieldOrRole,
        message: `La regla normativa protegida "${rule.code}" está deshabilitada.`,
        suggestion: 'Reactive la regla para preservar el cumplimiento normativo.',
      });
    }
  }

  return issues;
}

function formatPositionRange(field: StructureField): string | null {
  if (typeof field.startPosition !== 'number') return null;
  const end =
    typeof field.endPosition === 'number'
      ? field.endPosition
      : field.startPosition + Math.max(1, field.length || 1) - 1;
  return `[${field.startPosition}..${end}]`;
}

/**
 * Builds the side-by-side normative comparison between the original baseline/annex
 * and the current proposed working copy. Strictly avoids inventing missing normative info.
 */
export function buildFieldNormativeComparison(
  baseline: ConfiguredOutput,
  workingDraft: ConfiguredOutput,
  normativeSourceDocs: NormativeSourceDoc[]
): FieldNormativeComparisonRow[] {
  const baselineById = new Map<string, StructureField>();
  const baselineByName = new Map<string, StructureField>();
  for (const bf of baseline.fields) {
    baselineById.set(bf.id, bf);
    baselineByName.set(bf.technicalName.toLowerCase(), bf);
  }
  const docsById = new Map<string, NormativeSourceDoc>();
  for (const doc of normativeSourceDocs) {
    docsById.set(doc.id, doc);
  }

  return [...workingDraft.fields]
    .sort((a, b) => a.order - b.order)
    .map((field) => {
      const baseField =
        baselineById.get(field.id) || baselineByName.get(field.technicalName.toLowerCase());
      const docRef =
        (baseField?.sourceDocId && docsById.get(baseField.sourceDocId)) ||
        (field.sourceDocId && docsById.get(field.sourceDocId)) ||
        (baseline.sourceDocIds[0] ? docsById.get(baseline.sourceDocIds[0]) : undefined);

      const applicableRules = baseline.validationRules
        .filter(
          (r) =>
            r.targetFieldOrRole.toLowerCase() ===
            (baseField?.technicalName || field.technicalName).toLowerCase()
        )
        .map((r) => `${r.code}: ${r.name} (${r.conditionExpression})`);

      const isPendingInBase = (attr: string) =>
        Boolean(baseField?.pendingAttributes?.includes(attr));

      const normativeAnnex: FieldNormativeComparisonRow['normativeAnnex'] = baseField
        ? {
            presentInBaseline: true,
            description: baseField.description?.trim() || null,
            dataType: isPendingInBase('dataType') ? null : baseField.dataType,
            length:
              isPendingInBase('length') || !baseField.length || baseField.length <= 0
                ? null
                : baseField.length,
            precision:
              isPendingInBase('precision') || baseField.precision === undefined
                ? null
                : baseField.precision,
            scale:
              isPendingInBase('scale') || baseField.scale === undefined
                ? null
                : baseField.scale,
            positionRange: formatPositionRange(baseField),
            required: isPendingInBase('required') ? null : baseField.required,
            formatMask:
              isPendingInBase('formatMask') || !baseField.formatMask?.trim()
                ? null
                : baseField.formatMask,
            allowedValues:
              isPendingInBase('allowedValues') ||
              !baseField.allowedValues ||
              baseField.allowedValues.length === 0
                ? null
                : baseField.allowedValues,
            evidenceLevel: baseField.evidenceLevel || null,
            evidenceSourceRef: baseField.evidenceSourceRef?.trim() || null,
            documentTitle: docRef ? `${docRef.title} (${docRef.versionDeclared})` : null,
            documentLocation: baseField.documentLocation?.trim() || null,
            applicableRules,
          }
        : {
            presentInBaseline: false,
            description: null,
            dataType: null,
            length: null,
            precision: null,
            scale: null,
            positionRange: null,
            required: null,
            formatMask: null,
            allowedValues: null,
            evidenceLevel: null,
            evidenceSourceRef: null,
            documentTitle: null,
            documentLocation: null,
            applicableRules: [],
          };

      const proposedConfig: FieldNormativeComparisonRow['proposedConfig'] = {
        description: field.description,
        dataType: field.dataType,
        length: field.length,
        precision: field.precision,
        scale: field.scale,
        positionRange: formatPositionRange(field),
        required: field.required,
        formatMask: field.formatMask,
        allowedValues: field.allowedValues || [],
        confirmationState: field.confirmationState || 'Pendiente de confirmación',
        protectionClass: field.protectionClass,
        pendingAttributes: field.pendingAttributes || [],
      };

      const attributeDiffs: FieldAttributeDiff[] = [];
      if (baseField) {
        const compareAttr = (
          attribute: string,
          label: string,
          baseVal: string,
          propVal: string,
          explicitChanged?: boolean
        ) => {
          attributeDiffs.push({
            attribute,
            label,
            baselineValue: baseVal,
            proposedValue: propVal,
            changed: explicitChanged !== undefined ? explicitChanged : baseVal !== propVal,
          });
        };

        compareAttr('recordSection', 'Sección', baseField.recordSection, field.recordSection);
        compareAttr('order', 'Orden', String(baseField.order), String(field.order));
        compareAttr(
          'technicalName',
          'Nombre técnico',
          baseField.technicalName,
          field.technicalName
        );
        compareAttr(
          'description',
          'Descripción',
          baseField.description || '—',
          field.description || '—',
          (baseField.description || '').trim() !== (field.description || '').trim()
        );
        compareAttr('dataType', 'Tipo de dato', baseField.dataType, field.dataType);
        compareAttr(
          'length',
          'Longitud',
          normativeAnnex.length !== null ? String(normativeAnnex.length) : 'No declarada',
          String(field.length),
          baseField.length !== field.length
        );
        if (field.dataType === 'Decimal' || baseField.dataType === 'Decimal') {
          compareAttr(
            'precisionScale',
            'Precisión / Escala',
            normativeAnnex.precision !== null || normativeAnnex.scale !== null
              ? `${normativeAnnex.precision ?? '?'} , ${normativeAnnex.scale ?? '?'}`
              : 'No declarada',
            `${field.precision ?? '—'} , ${field.scale ?? '—'}`,
            baseField.precision !== field.precision || baseField.scale !== field.scale
          );
        }
        if (normativeAnnex.positionRange || proposedConfig.positionRange) {
          compareAttr(
            'positionRange',
            'Posición',
            normativeAnnex.positionRange || 'No declarada',
            proposedConfig.positionRange || 'No aplica',
            normativeAnnex.positionRange !== proposedConfig.positionRange
          );
        }
        compareAttr(
          'required',
          'Obligatoriedad',
          baseField.required ? 'Obligatorio' : 'Opcional',
          field.required ? 'Obligatorio' : 'Opcional',
          baseField.required !== field.required
        );
        compareAttr(
          'formatMask',
          'Máscara / Formato',
          normativeAnnex.formatMask || 'No declarada',
          field.formatMask || 'Sin máscara',
          (baseField.formatMask || '').trim() !== (field.formatMask || '').trim()
        );
        if (
          (baseField.allowedValues && baseField.allowedValues.length > 0) ||
          (field.allowedValues && field.allowedValues.length > 0)
        ) {
          compareAttr(
            'allowedValues',
            'Valores permitidos',
            baseField.allowedValues?.join(', ') || 'No declarados',
            field.allowedValues?.join(', ') || 'Sin restringir',
            (baseField.allowedValues || []).join(',') !==
              (field.allowedValues || []).join(',')
          );
        }
      }

      const hasChanges = attributeDiffs.some((d) => d.changed);
      const hasUnresolvedNormativeGap =
        (field.pendingAttributes && field.pendingAttributes.length > 0) ||
        field.evidenceLevel === 'Contradictorio' ||
        field.evidenceLevel === 'Pendiente';
      const needsReview =
        hasUnresolvedNormativeGap ||
        field.evidenceLevel === 'Inferido' ||
        (field.confirmationState !== undefined && field.confirmationState !== 'Confirmado');

      let matchStatus: NormativeComparisonStatus = 'Coincide';
      if (!baseField) {
        matchStatus = 'Nuevo en sesión';
      } else if (hasUnresolvedNormativeGap) {
        matchStatus = 'Requiere revisión';
      } else if (hasChanges) {
        matchStatus = 'Ajustado por usuario';
      } else if (needsReview) {
        matchStatus = 'Requiere revisión';
      }

      return {
        fieldId: field.id,
        technicalName: field.technicalName,
        matchStatus,
        normativeAnnex,
        proposedConfig,
        attributeDiffs,
      };
    });
}

/**
 * Computes human-readable pending changes between baseline and working copy.
 */
export function computePendingChangesSummary(
  baseline: ConfiguredOutput,
  workingDraft: ConfiguredOutput
): FieldPendingChangeSummary[] {
  const changes: FieldPendingChangeSummary[] = [];
  const baseMap = new Map(baseline.fields.map((f) => [f.id, f]));
  const workMap = new Map(workingDraft.fields.map((f) => [f.id, f]));

  for (const wf of workingDraft.fields) {
    const bf = baseMap.get(wf.id);
    if (!bf) {
      changes.push({
        fieldId: wf.id,
        technicalName: wf.technicalName,
        changeKind: 'Agregado',
        details: [`Insertado en "${wf.recordSection}" (orden #${wf.order}, ${wf.dataType}, longitud ${wf.length}).`],
      });
      continue;
    }

    const details: string[] = [];
    let movedSection = false;
    let reordered = false;

    if (bf.recordSection !== wf.recordSection) {
      movedSection = true;
      details.push(`Sección: "${bf.recordSection}" -> "${wf.recordSection}"`);
    }
    if (bf.order !== wf.order) {
      reordered = true;
      details.push(`Orden: #${bf.order} -> #${wf.order}`);
    }
    if (bf.technicalName !== wf.technicalName) {
      details.push(`Nombre técnico: "${bf.technicalName}" -> "${wf.technicalName}"`);
    }
    if (bf.label !== wf.label) {
      details.push(`Etiqueta: "${bf.label}" -> "${wf.label}"`);
    }
    if (bf.description !== wf.description) {
      details.push('Descripción actualizada');
    }
    if (bf.dataType !== wf.dataType) {
      details.push(`Tipo: ${bf.dataType} -> ${wf.dataType}`);
    }
    if (bf.length !== wf.length) {
      details.push(`Longitud: ${bf.length} -> ${wf.length}`);
    }
    if (bf.precision !== wf.precision || bf.scale !== wf.scale) {
      details.push(
        `Precisión/Escala: (${bf.precision ?? '—'},${bf.scale ?? '—'}) -> (${wf.precision ?? '—'},${wf.scale ?? '—'})`
      );
    }
    if (bf.required !== wf.required) {
      details.push(`Obligatoriedad: ${bf.required ? 'Sí' : 'No'} -> ${wf.required ? 'Sí' : 'No'}`);
    }
    if (bf.formatMask !== wf.formatMask) {
      details.push(`Máscara: "${bf.formatMask || '—'}" -> "${wf.formatMask || '—'}"`);
    }
    if (bf.defaultValue !== wf.defaultValue) {
      details.push(`Valor predeterminado: "${bf.defaultValue || '—'}" -> "${wf.defaultValue || '—'}"`);
    }
    if (bf.startPosition !== wf.startPosition || bf.endPosition !== wf.endPosition) {
      details.push(
        `Posición: [${bf.startPosition ?? '—'}..${bf.endPosition ?? '—'}] -> [${wf.startPosition ?? '—'}..${wf.endPosition ?? '—'}]`
      );
    }
    if (bf.confirmationState !== wf.confirmationState) {
      details.push(
        `Confirmación: "${bf.confirmationState || '—'}" -> "${wf.confirmationState || '—'}"`
      );
    }

    if (details.length > 0) {
      changes.push({
        fieldId: wf.id,
        technicalName: wf.technicalName,
        changeKind: movedSection ? 'Movido de sección' : reordered && details.length === 1 ? 'Reordenado' : 'Modificado',
        details,
      });
    }
  }

  for (const bf of baseline.fields) {
    if (!workMap.has(bf.id)) {
      changes.push({
        fieldId: bf.id,
        technicalName: bf.technicalName,
        changeKind: 'Eliminado',
        details: [`Retirado de la sección "${bf.recordSection}".`],
      });
    }
  }

  // Also capture validation rule toggles/additions
  const baseRuleMap = new Map(baseline.validationRules.map((r) => [r.id, r]));
  for (const wr of workingDraft.validationRules) {
    const br = baseRuleMap.get(wr.id);
    if (!br) {
      changes.push({
        fieldId: wr.id,
        technicalName: wr.targetFieldOrRole,
        changeKind: 'Modificado',
        details: [`Regla agregada: ${wr.code} — ${wr.name}`],
      });
    } else if (br.enabled !== wr.enabled) {
      changes.push({
        fieldId: wr.id,
        technicalName: wr.targetFieldOrRole,
        changeKind: 'Modificado',
        details: [`Regla ${wr.code}: ${wr.enabled ? 'Habilitada' : 'Deshabilitada'}`],
      });
    }
  }

  return changes;
}

/**
 * Builds reusable library items from the active DataContract + standard regulatory templates.
 */
export function buildLibraryFieldsFromContract(
  contract?: DataContract,
  family: TechnicalFamily = 'CSV'
): DiagrammerLibraryField[] {
  const defaultSec: StructureField['recordSection'] =
    family === 'XBRL' ? 'Nodo raíz / Hecho' : 'Detalle';

  const contractItems: DiagrammerLibraryField[] = (contract?.fields || []).map((f, idx) => ({
    id: `lib-contract-${contract?.id || 'src'}-${idx}-${f.name}`,
    sourceKind: 'Contrato de datos',
    technicalName: f.name,
    label: f.label,
    description: `${f.label} (${f.lineage})`,
    dataType: f.dataType,
    length: f.length || 20,
    precision: f.precision,
    scale: f.scale,
    required: !f.nullable,
    formatMask: f.formatMask || '',
    defaultSection: defaultSec,
    sourceContractId: contract?.id,
    sourceField: f.name,
  }));

  const standardTemplates: DiagrammerLibraryField[] = [
    {
      id: 'lib-tpl-codigo-entidad',
      sourceKind: 'Plantilla regulatoria',
      technicalName: 'codigo_entidad',
      label: 'Código de entidad reportante',
      description: 'Identificador institucional asignado por el organismo supervisor.',
      dataType: 'Texto',
      length: 6,
      required: true,
      formatMask: '',
      defaultSection: family === 'XBRL' || family === 'AVRO' ? defaultSec : 'Cabecera',
    },
    {
      id: 'lib-tpl-fecha-corte',
      sourceKind: 'Plantilla regulatoria',
      technicalName: 'fecha_corte',
      label: 'Fecha de corte regulatorio',
      description: 'Fecha de referencia del período reportado.',
      dataType: 'Fecha',
      length: 10,
      required: true,
      formatMask: 'YYYY-MM-DD',
      defaultSection: family === 'XBRL' || family === 'AVRO' ? defaultSec : 'Cabecera',
    },
    {
      id: 'lib-tpl-codigo-moneda',
      sourceKind: 'Plantilla regulatoria',
      technicalName: 'codigo_moneda',
      label: 'Código de moneda (ISO 4217)',
      description: 'Divisa de denominación del saldo u operación.',
      dataType: 'Catálogo',
      length: 3,
      required: true,
      formatMask: 'ISO-4217',
      defaultSection: defaultSec,
    },
    {
      id: 'lib-tpl-saldo-total',
      sourceKind: 'Plantilla regulatoria',
      technicalName: 'saldo_total_control',
      label: 'Saldo total de control',
      description: 'Sumatoria de verificación al cierre del archivo.',
      dataType: 'Decimal',
      length: 18,
      precision: 18,
      scale: 2,
      required: true,
      formatMask: '',
      defaultSection: family === 'XBRL' || family === 'AVRO' ? defaultSec : 'Cierre / Totales',
    },
    {
      id: 'lib-tpl-total-registros',
      sourceKind: 'Plantilla regulatoria',
      technicalName: 'total_registros',
      label: 'Total de registros de detalle',
      description: 'Conteo de filas de detalle reportadas para cuadre de transmisión.',
      dataType: 'Entero',
      length: 8,
      required: true,
      formatMask: '',
      defaultSection: family === 'XBRL' || family === 'AVRO' ? defaultSec : 'Cierre / Totales',
    },
  ];

  // Deduplicate templates if already present in contract
  const seenNames = new Set(contractItems.map((i) => i.technicalName.toLowerCase()));
  const filteredTemplates = standardTemplates.filter(
    (t) => !seenNames.has(t.technicalName.toLowerCase())
  );

  return [...contractItems, ...filteredTemplates];
}

/**
 * Produces the clean Incremento 5.2 -> 5.3 session output contract
 * without triggering any automatic persistence.
 */
export function buildDiagrammerSessionOutput(params: {
  baseline: ConfiguredOutput;
  workingDraft: ConfiguredOutput;
  family: TechnicalFamily;
  readOnlyPublished: boolean;
}): VisualDiagrammerSessionOutput {
  const { baseline, workingDraft, family, readOnlyPublished } = params;
  const pendingChanges = computePendingChangesSummary(baseline, workingDraft);
  const validationIssues = validateDiagrammerStructure(workingDraft, family);
  const positionalDiagnostics = analyzePositionalLayout(workingDraft, family);
  const blockingCount = validationIssues.filter((i) => i.severity === 'Bloqueante').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'Advertencia').length;

  return {
    workingDraft,
    initialBaseline: baseline,
    pendingChanges,
    hasUnconfirmedChanges: pendingChanges.length > 0,
    validationIssues,
    blockingCount,
    warningCount,
    positionalDiagnostics,
    readyForConfirmation: !readOnlyPublished && blockingCount === 0,
    readOnlyPublished,
  };
}
