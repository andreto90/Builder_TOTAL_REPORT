import type {
  ConfiguredOutput,
  FieldConfirmationState,
  FieldEvidenceLevel,
  OutputSectionDefinition,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import {
  buildStableSectionId,
  inferEvidenceLevel,
} from './annexInterpreterTypes.ts';
import {
  isRegulatoryConfiguredOutput,
  recalculateStructureFieldsForFamily,
} from './engine.ts';

export interface NormalizedSectionGroup {
  section: OutputSectionDefinition;
  fields: StructureField[];
  protectedCount: number;
  pendingCount: number;
}

export interface PropertyEditPermission {
  editable: boolean;
  requiresConfirmation: boolean;
  isNormativeProtected: boolean;
  reason: string;
}

export interface ReorderFieldsResult {
  allowed: boolean;
  fields: StructureField[];
  reason?: string;
}

export interface NormalizedStructureAudit {
  totalFields: number;
  totalSections: number;
  totalValidations: number;
  evidenceCounts: Record<FieldEvidenceLevel, number>;
  confirmationCounts: Record<FieldConfirmationState, number>;
  protectedFieldsCount: number;
  protectedValidationsCount: number;
  fieldsWithPendingAttributes: Array<{
    fieldId: string;
    technicalName: string;
    label: string;
    pendingAttributes: string[];
  }>;
  evidenceLossItems: string[];
  stableIdsVerified: boolean;
  normativeOrderVerified: boolean;
  diagrammerCapabilities: {
    canReorderFields: boolean;
    canGroupBySections: boolean;
    canEditProperties: boolean;
    canInspectEvidence: boolean;
    canDisplayInterpretationDiff: boolean;
    canGenerateSampleRecords: boolean;
    canApplyValidations: boolean;
    canIdentifyProtectedAttributes: boolean;
    canConfirmDefinitiveStructure: boolean;
  };
  readyForDiagrammer: boolean;
  readyForDefinitiveConfirmation: boolean;
  blockingReasonsForConfirmation: string[];
}

const DEFAULT_PROTECTED_PROPERTIES = new Set([
  'technicalName',
  'order',
  'recordSection',
  'dataType',
  'length',
  'precision',
  'scale',
  'required',
  'startPosition',
  'endPosition',
  'formatMask',
  'allowedValues',
]);

/**
 * Groups ConfiguredOutput fields cleanly by sectionId / recordSection while preserving
 * section order and field order for the future visual diagrammer.
 */
export function groupFieldsBySection(output: ConfiguredOutput): NormalizedSectionGroup[] {
  const sectionDefs = new Map<string, OutputSectionDefinition>();

  for (const sec of output.sections || []) {
    sectionDefs.set(sec.id, sec);
  }

  const fieldsBySection = new Map<string, StructureField[]>();

  const sortedFields = [...output.fields].sort((a, b) => a.order - b.order);
  for (const field of sortedFields) {
    const sid =
      field.sectionId || buildStableSectionId(field.recordSection, field.recordTypeCode);
    if (!sectionDefs.has(sid)) {
      sectionDefs.set(sid, {
        id: sid,
        recordSection: field.recordSection,
        recordTypeCode: field.recordTypeCode,
        name: field.recordTypeCode
          ? `${field.recordSection} (${field.recordTypeCode})`
          : field.recordSection,
        order: sectionDefs.size + 1,
        isNormativeProtected: field.protectionClass === 'Normativa protegida',
      });
    }
    const list = fieldsBySection.get(sid) || [];
    list.push(field);
    fieldsBySection.set(sid, list);
  }

  return Array.from(sectionDefs.values())
    .sort((a, b) => a.order - b.order)
    .map((section) => {
      const fields = fieldsBySection.get(section.id) || [];
      return {
        section,
        fields,
        protectedCount: fields.filter(
          (f) => f.protectionClass === 'Normativa protegida'
        ).length,
        pendingCount: fields.filter(
          (f) =>
            (f.pendingAttributes && f.pendingAttributes.length > 0) ||
            f.confirmationState === 'Pendiente de definición' ||
            f.evidenceLevel === 'Pendiente'
        ).length,
      };
    })
    .filter((group) => group.fields.length > 0 || (output.sections || []).length > 0);
}

/**
 * Evaluates whether a specific property on a StructureField can be edited directly,
 * requires explicit confirmation, or is protected by normative rules.
 */
export function canEditFieldProperty(
  field: StructureField,
  propertyName: string,
  isRegulatory = true
): PropertyEditPermission {
  const isProtectedField = field.protectionClass === 'Normativa protegida';
  const protectedSet = new Set(
    field.protectedAttributes && field.protectedAttributes.length > 0
      ? field.protectedAttributes
      : isProtectedField
      ? Array.from(DEFAULT_PROTECTED_PROPERTIES)
      : []
  );

  const isPendingAttr = Boolean(field.pendingAttributes?.includes(propertyName));
  if (isPendingAttr) {
    return {
      editable: true,
      requiresConfirmation: true,
      isNormativeProtected: false,
      reason: `El atributo "${propertyName}" está pendiente de definición normativa y requiere diligenciamiento y confirmación manual.`,
    };
  }

  if (isRegulatory && isProtectedField && protectedSet.has(propertyName)) {
    return {
      editable: false,
      requiresConfirmation: true,
      isNormativeProtected: true,
      reason:
        field.normativeProtectionReason ||
        `El atributo "${propertyName}" está protegido por sustento normativo explícito y no puede alterarse sin nueva revisión o respaldo normativo.`,
    };
  }

  const needsConfirm =
    field.evidenceLevel === 'Inferido' ||
    field.evidenceLevel === 'Contradictorio' ||
    field.confirmationState !== 'Confirmado';

  return {
    editable: true,
    requiresConfirmation: needsConfirm,
    isNormativeProtected: false,
    reason: needsConfirm
      ? 'Editable en borrador; requiere confirmación humana antes de consolidar la estructura definitiva.'
      : 'Propiedad parametrizable editable en borrador.',
  };
}

/**
 * Reorders fields safely for the diagrammer contract, enforcing normative order protection
 * when requested and recalculating sequential order/positions consistently.
 */
export function reorderNormalizedFields(params: {
  fields: StructureField[];
  fromIndex: number;
  toIndex: number;
  family: TechnicalFamily;
  enforceNormativeProtection?: boolean;
}): ReorderFieldsResult {
  const {
    fields,
    fromIndex,
    toIndex,
    family,
    enforceNormativeProtection = false,
  } = params;

  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= fields.length ||
    toIndex >= fields.length
  ) {
    return {
      allowed: false,
      fields,
      reason: 'Índices de reordenamiento fuera de rango.',
    };
  }

  if (fromIndex === toIndex) {
    return { allowed: true, fields };
  }

  const movingField = fields[fromIndex];
  if (
    enforceNormativeProtection &&
    movingField.protectionClass === 'Normativa protegida' &&
    (!movingField.protectedAttributes || movingField.protectedAttributes.includes('order'))
  ) {
    return {
      allowed: false,
      fields,
      reason: `El campo "${movingField.technicalName}" tiene orden normativo protegido y no puede reordenarse en una variante sin respaldo normativo.`,
    };
  }

  const copy = [...fields];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);

  const recalculated = recalculateStructureFieldsForFamily(copy, family);
  return {
    allowed: true,
    fields: recalculated,
  };
}

/**
 * Marks a field as explicitly confirmed in Borrador once all its pending attributes are resolved.
 */
export function confirmNormalizedField(
  output: ConfiguredOutput,
  fieldId: string
): { updatedOutput: ConfiguredOutput; confirmed: boolean; reason?: string } {
  const target = output.fields.find((f) => f.id === fieldId);
  if (!target) {
    return {
      updatedOutput: output,
      confirmed: false,
      reason: 'Campo no encontrado en la configuración.',
    };
  }

  if (target.pendingAttributes && target.pendingAttributes.length > 0) {
    return {
      updatedOutput: output,
      confirmed: false,
      reason: `No se puede confirmar "${target.technicalName}" mientras tenga atributos pendientes: ${target.pendingAttributes.join(', ')}.`,
    };
  }

  const updatedFields = output.fields.map((f) =>
    f.id === fieldId
      ? {
          ...f,
          confirmationState: 'Confirmado' as const,
        }
      : f
  );

  return {
    updatedOutput: {
      ...output,
      fields: updatedFields,
    },
    confirmed: true,
  };
}

/**
 * Audits a ConfiguredOutput to verify lossless normalization, evidence completeness,
 * pending attributes without fabricated values, and full contract readiness for the
 * future interactive visual diagrammer.
 */
export function inspectNormalizedOutputAudit(
  output: ConfiguredOutput
): NormalizedStructureAudit {
  const evidenceCounts: Record<FieldEvidenceLevel, number> = {
    Explícito: 0,
    Inferido: 0,
    Contradictorio: 0,
    Pendiente: 0,
  };
  const confirmationCounts: Record<FieldConfirmationState, number> = {
    Confirmado: 0,
    'Pendiente de confirmación': 0,
    'Pendiente de definición': 0,
  };

  const fieldsWithPendingAttributes: NormalizedStructureAudit['fieldsWithPendingAttributes'] = [];
  const evidenceLossItems: string[] = [];
  const seenIds = new Set<string>();
  let stableIdsVerified = true;
  let normativeOrderVerified = true;
  let prevOrder = 0;

  for (const f of output.fields) {
    if (!f.id || seenIds.has(f.id)) {
      stableIdsVerified = false;
    }
    seenIds.add(f.id);

    if (typeof f.order !== 'number' || f.order <= prevOrder) {
      normativeOrderVerified = false;
    }
    prevOrder = f.order;

    const evLevel: FieldEvidenceLevel =
      f.evidenceLevel ||
      (f.evidenceState === 'Sustento explícito'
        ? 'Explícito'
        : f.evidenceState === 'Fuentes en conflicto'
        ? 'Contradictorio'
        : inferEvidenceLevel(undefined, f.evidenceSourceRef));
    evidenceCounts[evLevel] += 1;

    const pending = f.pendingAttributes || [];
    const confState: FieldConfirmationState =
      f.confirmationState ||
      (pending.length > 0 || evLevel === 'Pendiente'
        ? 'Pendiente de definición'
        : evLevel === 'Explícito'
        ? 'Confirmado'
        : 'Pendiente de confirmación');
    confirmationCounts[confState] += 1;

    if (pending.length > 0) {
      fieldsWithPendingAttributes.push({
        fieldId: f.id,
        technicalName: f.technicalName,
        label: f.label,
        pendingAttributes: pending,
      });
    }

    if (output.sourceDocIds.length > 0 && !f.sourceDocId && !f.evidenceSourceRef) {
      evidenceLossItems.push(
        `Campo "${f.technicalName}" carece de referencia a documento normativo.`
      );
    }
  }

  for (const r of output.validationRules) {
    if (output.sourceDocIds.length > 0 && !r.sourceDocId && !r.evidenceSourceRef) {
      evidenceLossItems.push(
        `Validación "${r.name}" carece de referencia documental.`
      );
    }
  }

  const sections = groupFieldsBySection(output);
  const protectedFieldsCount = output.fields.filter(
    (f) => f.protectionClass === 'Normativa protegida'
  ).length;
  const protectedValidationsCount = output.validationRules.filter(
    (r) => r.isNormativeProtected
  ).length;

  const isRegulatory = isRegulatoryConfiguredOutput(output);
  const blockingReasonsForConfirmation: string[] = [];

  if (output.fields.length === 0) {
    blockingReasonsForConfirmation.push('La estructura no contiene campos definidos.');
  }
  if (fieldsWithPendingAttributes.length > 0) {
    blockingReasonsForConfirmation.push(
      `${fieldsWithPendingAttributes.length} campo(s) mantienen atributos pendientes de definición normativa.`
    );
  }
  if (evidenceCounts.Contradictorio > 0) {
    blockingReasonsForConfirmation.push(
      `${evidenceCounts.Contradictorio} campo(s) presentan contradicción documental sin resolver.`
    );
  }
  if (isRegulatory && evidenceLossItems.length > 0) {
    blockingReasonsForConfirmation.push(
      `${evidenceLossItems.length} elemento(s) sin referencia documental vinculada.`
    );
  }

  const diagrammerCapabilities = {
    canReorderFields: stableIdsVerified && normativeOrderVerified,
    canGroupBySections: sections.length > 0,
    canEditProperties: true,
    canInspectEvidence: evidenceLossItems.length === 0,
    canDisplayInterpretationDiff: true,
    canGenerateSampleRecords: output.fields.length > 0,
    canApplyValidations: true,
    canIdentifyProtectedAttributes: true,
    canConfirmDefinitiveStructure: true,
  };

  const readyForDiagrammer = Object.values(diagrammerCapabilities).every(Boolean);

  return {
    totalFields: output.fields.length,
    totalSections: sections.length,
    totalValidations: output.validationRules.length,
    evidenceCounts,
    confirmationCounts,
    protectedFieldsCount,
    protectedValidationsCount,
    fieldsWithPendingAttributes,
    evidenceLossItems,
    stableIdsVerified,
    normativeOrderVerified,
    diagrammerCapabilities,
    readyForDiagrammer,
    readyForDefinitiveConfirmation:
      readyForDiagrammer && blockingReasonsForConfirmation.length === 0,
    blockingReasonsForConfirmation,
  };
}
