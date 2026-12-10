import type {
  ConfiguredOutput,
  OutputSectionDefinition,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import { buildStableSectionId } from './annexInterpreterTypes.ts';
import { computeCanonicalOutputFingerprint } from './cryptoIntegrity.ts';
import { validateVariantNormativeProtection } from './engine.ts';
import { groupFieldsBySection } from './normativeNormalization.ts';
import {
  type DiagrammerValidationIssue,
  type VisualDiagrammerSessionOutput,
  computePendingChangesSummary,
  isFixedWidthStructure,
  validateDiagrammerStructure,
} from './visualDiagrammerEngine.ts';

export interface FieldReferenceImpact {
  fieldId: string;
  previousTechnicalName: string;
  currentTechnicalName?: string;
  impactKind: 'renamed' | 'removed' | 'reordered' | 'section_changed';
  affectedRuleIds: string[];
  protectedRuleIds: string[];
  hasActiveMapping: boolean;
  mappingSummary?: string;
  resolutionNote: string;
}

export interface PendingAttributeNotice {
  fieldId: string;
  technicalName: string;
  confirmationState: string;
  evidenceLevel: string;
  pendingAttributes: string[];
}

export interface StructureConfirmationAudit {
  canConfirm: boolean;
  readOnlyPublished: boolean;
  blockingIssues: DiagrammerValidationIssue[];
  warningIssues: DiagrammerValidationIssue[];
  unauthorizedNormativeViolations: string[];
  pendingAttributes: PendingAttributeNotice[];
  referenceImpacts: FieldReferenceImpact[];
  pendingChangesCount: number;
  summaryText: string;
}

export interface DiagrammerConfirmResult {
  ok: boolean;
  error?: string;
  persistedDraft?: ConfiguredOutput;
  audit?: StructureConfirmationAudit;
}

export interface FieldRenamePropagationResult {
  draft: ConfiguredOutput;
  updatedRuleIds: string[];
  skippedProtectedRuleIds: string[];
}

export interface NormativeContinuityFieldComparison {
  fieldId: string;
  technicalName: string;
  presentInPersisted: boolean;
  changedAttributes: string[];
  evidencePreserved: boolean;
  protectionPreserved: boolean;
}

export interface NormativeContinuityReport {
  intact: boolean;
  genericTemplateDetected: boolean;
  acceptedFieldCount: number;
  persistedFieldCount: number;
  sourceDocIdsPreserved: boolean;
  fieldComparisons: NormativeContinuityFieldComparison[];
  authorizedDiffs: string[];
  unexpectedDiffs: string[];
  summary: string;
}

const INTRINSIC_PROTECTED_NORMATIVE_PROPS: Array<keyof StructureField> = [
  'technicalName',
  'dataType',
  'length',
  'precision',
  'scale',
  'required',
  'nullable',
  'formatMask',
  'allowedValues',
  'recordSection',
];

const GENERIC_STARTER_FIELD_NAMES = [
  'fecha_corte',
  'id_obligacion',
  'nombre_cliente',
  'saldo',
  'estado_operacion',
  'codigo_entidad',
  'numero_cuenta',
  'tipo_producto',
  'saldo_capital',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function expressionReferencesField(expression: string, technicalName: string): boolean {
  if (!expression || !technicalName) return false;
  const regex = new RegExp(`\\b${escapeRegExp(technicalName)}\\b`, 'i');
  return regex.test(expression);
}

function replaceIdentifierInExpression(
  expression: string,
  oldName: string,
  newName: string
): string {
  if (!expression || !oldName || !newName || oldName === newName) return expression;
  const regex = new RegExp(`\\b${escapeRegExp(oldName)}\\b`, 'g');
  return expression.replace(regex, newName);
}

function normalizeAttrComparable(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.join('|');
  return String(value);
}

/**
 * Deterministic full signature used by VisualOutputDiagrammer to synchronize bidirectionally
 * with any change made in Classic Tabular Editor, Step 3 (Mappings), or Step 4 (Validations).
 */
export function computeDiagrammerSyncSignature(output: ConfiguredOutput): string {
  const canonicalFp = computeCanonicalOutputFingerprint(output);
  const fieldDetails = output.fields
    .map((f) => {
      const m = f.mapping;
      const mappingKey = m
        ? `${m.transformationKind || ''}:${m.sourceContractId || ''}:${m.sourceField || ''}:${
            m.mappingStatus || ''
          }:${m.expression || ''}:${m.emptyTreatment || ''}`
        : '';
      return [
        f.id,
        f.technicalName,
        f.label,
        f.description || '',
        f.recordSection,
        f.order,
        f.dataType,
        f.length,
        f.precision ?? '',
        f.scale ?? '',
        f.required ? 1 : 0,
        f.nullable ? 1 : 0,
        f.startPosition ?? '',
        f.endPosition ?? '',
        f.formatMask || '',
        f.defaultValue || '',
        f.paddingChar || '',
        f.alignment || '',
        f.xmlNodeKind || '',
        f.protectionClass || '',
        f.confirmationState || '',
        f.evidenceLevel || '',
        (f.allowedValues || []).join(','),
        (f.pendingAttributes || []).join(','),
        mappingKey,
      ].join('~');
    })
    .join('|');

  const rulesKey = output.validationRules
    .map(
      (r) =>
        `${r.id}:${r.name}:${r.targetFieldOrRole || ''}:${r.conditionExpression}:${
          r.severity
        }:${r.enabled ? 1 : 0}:${r.isNormativeProtected ? 1 : 0}`
    )
    .join('|');

  const sectionsKey = (output.sections || [])
    .map((s) => `${s.id}:${s.recordSection}:${s.name}:${s.order}:${s.recordTypeCode || ''}`)
    .join('|');

  return `${output.id}::${output.version}::${output.status}::${canonicalFp}::${fieldDetails}::${rulesKey}::${sectionsKey}`;
}

/**
 * Propagates a field technicalName rename to validation rules referencing it,
 * while respecting normative rule protection and keeping field.mapping bound by field.id.
 */
export function propagateFieldRenameToDraft(params: {
  draft: ConfiguredOutput;
  fieldId: string;
  oldTechnicalName: string;
  newTechnicalName: string;
  enforceNormativeProtection?: boolean;
}): FieldRenamePropagationResult {
  const {
    draft,
    oldTechnicalName,
    newTechnicalName,
    enforceNormativeProtection = false,
  } = params;

  const trimmedOld = oldTechnicalName.trim();
  const trimmedNew = newTechnicalName.trim();
  if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew) {
    return { draft, updatedRuleIds: [], skippedProtectedRuleIds: [] };
  }

  const updatedRuleIds: string[] = [];
  const skippedProtectedRuleIds: string[] = [];

  const updatedRules: OutputValidationRule[] = draft.validationRules.map((rule) => {
    const matchesTarget =
      rule.targetFieldOrRole?.toLowerCase() === trimmedOld.toLowerCase();
    const matchesExpr = expressionReferencesField(rule.conditionExpression, trimmedOld);

    if (!matchesTarget && !matchesExpr) return rule;

    if (enforceNormativeProtection && rule.isNormativeProtected) {
      skippedProtectedRuleIds.push(rule.id);
      return rule;
    }

    updatedRuleIds.push(rule.id);
    return {
      ...rule,
      targetFieldOrRole: matchesTarget
        ? trimmedNew
        : rule.targetFieldOrRole,
      conditionExpression: matchesExpr
        ? replaceIdentifierInExpression(rule.conditionExpression, trimmedOld, trimmedNew)
        : rule.conditionExpression,
    };
  });

  if (updatedRuleIds.length === 0) {
    return { draft, updatedRuleIds, skippedProtectedRuleIds };
  }

  return {
    draft: {
      ...draft,
      validationRules: updatedRules,
    },
    updatedRuleIds,
    skippedProtectedRuleIds,
  };
}

/**
 * Ensures OutputSectionDefinition[] in draft.sections stays synchronized with
 * the sections actually used by draft.fields while preserving section metadata.
 */
export function reconcileSectionsWithFields(draft: ConfiguredOutput): OutputSectionDefinition[] {
  const existingBySection = new Map<
    StructureField['recordSection'],
    OutputSectionDefinition
  >();
  for (const sec of draft.sections || []) {
    if (sec.recordSection && !existingBySection.has(sec.recordSection)) {
      existingBySection.set(sec.recordSection, sec);
    }
  }

  const orderedSections: StructureField['recordSection'][] = [];
  const sortedFields = [...draft.fields].sort((a, b) => a.order - b.order);
  for (const field of sortedFields) {
    if (field.recordSection && !orderedSections.includes(field.recordSection)) {
      orderedSections.push(field.recordSection);
    }
  }

  // Keep any explicitly defined section that still exists even if currently empty
  for (const sec of draft.sections || []) {
    if (sec.recordSection && !orderedSections.includes(sec.recordSection)) {
      orderedSections.push(sec.recordSection);
    }
  }

  return orderedSections.map((section, idx) => {
    const existing = existingBySection.get(section);
    if (existing) {
      return {
        ...existing,
        recordSection: section,
        order: idx + 1,
      };
    }
    return {
      id: buildStableSectionId(section),
      name: section,
      recordSection: section,
      order: idx + 1,
      description: `Sección estructural ${section} sincronizada desde el editor de estructura.`,
    };
  });
}

/**
 * Analyzes downstream impacts on Step 3 (mappings) and Step 4 (validations)
 * caused by field renames, removals, reorders, or section moves.
 */
export function analyzeFieldReferenceImpact(params: {
  baseline: ConfiguredOutput;
  workingDraft: ConfiguredOutput;
  enforceNormativeProtection: boolean;
}): FieldReferenceImpact[] {
  const { baseline, workingDraft, enforceNormativeProtection } = params;
  const impacts: FieldReferenceImpact[] = [];
  const workingById = new Map(workingDraft.fields.map((f) => [f.id, f]));

  for (const baseField of baseline.fields) {
    const currField = workingById.get(baseField.id);
    const hasActiveMapping = Boolean(
      baseField.mapping &&
        baseField.mapping.mappingStatus !== 'Sin asignar' &&
        (baseField.mapping.sourceField || baseField.mapping.expression)
    );
    const mappingSummary = hasActiveMapping
      ? baseField.mapping.sourceField
        ? `${baseField.mapping.sourceContractId || 'Contrato'}.${baseField.mapping.sourceField}`
        : `${baseField.mapping.transformationKind}: ${baseField.mapping.expression}`
      : undefined;

    const referencingRules = workingDraft.validationRules.filter(
      (r) =>
        r.targetFieldOrRole?.toLowerCase() ===
          baseField.technicalName.toLowerCase() ||
        expressionReferencesField(r.conditionExpression, baseField.technicalName)
    );

    if (!currField) {
      impacts.push({
        fieldId: baseField.id,
        previousTechnicalName: baseField.technicalName,
        impactKind: 'removed',
        affectedRuleIds: referencingRules.map((r) => r.id),
        protectedRuleIds: referencingRules
          .filter((r) => Boolean(r.isNormativeProtected))
          .map((r) => r.id),
        hasActiveMapping,
        mappingSummary,
        resolutionNote:
          referencingRules.length > 0
            ? `El campo retirado era referenciado por ${referencingRules.length} regla(s) de validación. Revise el Paso 4.`
            : hasActiveMapping
            ? `El mapeo (${mappingSummary}) se retirará junto con el campo.`
            : 'Sin reglas ni mapeos activos afectados.',
      });
      continue;
    }

    if (currField.technicalName !== baseField.technicalName) {
      const protectedIds = enforceNormativeProtection
        ? referencingRules.filter((r) => r.isNormativeProtected).map((r) => r.id)
        : [];
      const autoUpdateIds = referencingRules
        .filter((r) => !protectedIds.includes(r.id))
        .map((r) => r.id);

      impacts.push({
        fieldId: baseField.id,
        previousTechnicalName: baseField.technicalName,
        currentTechnicalName: currField.technicalName,
        impactKind: 'renamed',
        affectedRuleIds: autoUpdateIds,
        protectedRuleIds: protectedIds,
        hasActiveMapping,
        mappingSummary,
        resolutionNote:
          protectedIds.length > 0
            ? `Renombrado a "${currField.technicalName}": ${autoUpdateIds.length} regla(s) se actualizarán automáticamente y ${protectedIds.length} regla(s) protegida(s) requieren revisión.`
            : autoUpdateIds.length > 0
            ? `Renombrado a "${currField.technicalName}": ${autoUpdateIds.length} regla(s) de validación se sincronizarán automáticamente; mapeo preservado por ID.`
            : `Renombrado a "${currField.technicalName}": mapeo preservado por identificador estable.`,
      });
    } else if (currField.recordSection !== baseField.recordSection) {
      impacts.push({
        fieldId: baseField.id,
        previousTechnicalName: baseField.technicalName,
        currentTechnicalName: currField.technicalName,
        impactKind: 'section_changed',
        affectedRuleIds: referencingRules.map((r) => r.id),
        protectedRuleIds: [],
        hasActiveMapping,
        mappingSummary,
        resolutionNote: `Movido de "${baseField.recordSection}" a "${currField.recordSection}". Mapeo y reglas conservan su vínculo.`,
      });
    } else if (currField.order !== baseField.order) {
      impacts.push({
        fieldId: baseField.id,
        previousTechnicalName: baseField.technicalName,
        currentTechnicalName: currField.technicalName,
        impactKind: 'reordered',
        affectedRuleIds: referencingRules.map((r) => r.id),
        protectedRuleIds: [],
        hasActiveMapping,
        mappingSummary,
        resolutionNote: `Reordenado de #${baseField.order} a #${currField.order}. Mapeo y reglas permanecen íntegros.`,
      });
    }
  }

  return impacts;
}

/**
 * Evaluates a VisualDiagrammerSessionOutput prior to committing to the persisted draft.
 * Distinguishes blocking errors vs non-blocking warnings, pending normative attributes,
 * reference impacts, and unauthorized normative modifications.
 */
export function evaluateStructureForConfirmation(params: {
  sessionOutput: VisualDiagrammerSessionOutput;
  family: TechnicalFamily;
  baseOutput?: ConfiguredOutput;
  enforceNormativeProtection: boolean;
}): StructureConfirmationAudit {
  const { sessionOutput, family, baseOutput, enforceNormativeProtection } = params;
  const { initialBaseline, workingDraft, readOnlyPublished } = sessionOutput;

  const validationIssues = validateDiagrammerStructure(workingDraft, family);
  const blockingIssues = validationIssues.filter((i) => i.severity === 'Bloqueante');
  const warningIssues = validationIssues.filter((i) => i.severity === 'Advertencia');

  const unauthorizedNormativeViolations: string[] = [];

  if (readOnlyPublished) {
    unauthorizedNormativeViolations.push(
      `La salida "${workingDraft.code}" v${workingDraft.version} está en estado "${workingDraft.status}" y es inmutable.`
    );
  }

  // 1. Direct normative protection check against baseline
  if (enforceNormativeProtection && !readOnlyPublished) {
    const fixedWidth = isFixedWidthStructure(workingDraft, family);
    const expectedPositionsById = new Map<
      string,
      { startPosition: number; endPosition: number }
    >();
    if (fixedWidth) {
      for (const group of groupFieldsBySection(workingDraft)) {
        let cursor = 1;
        for (const f of group.fields) {
          const safeLen = Math.max(1, f.length || 1);
          const startPosition = cursor;
          const endPosition = startPosition + safeLen - 1;
          cursor = endPosition + 1;
          expectedPositionsById.set(f.id, { startPosition, endPosition });
        }
      }
    }

    // Check relative order preservation among protected fields within each section
    const baselineProtectedOrderBySection = new Map<string, string[]>();
    for (const bf of [...initialBaseline.fields].sort((a, b) => a.order - b.order)) {
      if (bf.protectionClass !== 'Normativa protegida') continue;
      const arr = baselineProtectedOrderBySection.get(bf.recordSection) || [];
      arr.push(bf.id);
      baselineProtectedOrderBySection.set(bf.recordSection, arr);
    }
    const workingProtectedOrderBySection = new Map<string, string[]>();
    for (const wf of [...workingDraft.fields].sort((a, b) => a.order - b.order)) {
      if (wf.protectionClass !== 'Normativa protegida') continue;
      const arr = workingProtectedOrderBySection.get(wf.recordSection) || [];
      arr.push(wf.id);
      workingProtectedOrderBySection.set(wf.recordSection, arr);
    }
    for (const [sec, baseSeq] of baselineProtectedOrderBySection.entries()) {
      const workSeq = workingProtectedOrderBySection.get(sec) || [];
      const filteredBaseSeq = baseSeq.filter((id) => workSeq.includes(id));
      for (let idx = 0; idx < filteredBaseSeq.length; idx++) {
        if (filteredBaseSeq[idx] !== workSeq[idx]) {
          const movedProtected = initialBaseline.fields.find(
            (f) => f.id === filteredBaseSeq[idx]
          );
          if (movedProtected) {
            unauthorizedNormativeViolations.push(
              `El campo normativo protegido "${movedProtected.technicalName}" tiene un cambio no autorizado en su orden relativo ("order").`
            );
          }
          break;
        }
      }
    }

    const workingFieldsById = new Map(workingDraft.fields.map((f) => [f.id, f]));
    for (const baseField of initialBaseline.fields) {
      if (baseField.protectionClass !== 'Normativa protegida') continue;
      const curr = workingFieldsById.get(baseField.id);
      if (!curr) {
        unauthorizedNormativeViolations.push(
          `El campo normativo protegido "${baseField.technicalName}" no puede eliminarse.`
        );
        continue;
      }
      const pendingSet = new Set(baseField.pendingAttributes || []);
      for (const prop of INTRINSIC_PROTECTED_NORMATIVE_PROPS) {
        if (pendingSet.has(String(prop))) continue;
        if (
          normalizeAttrComparable(baseField[prop]) !==
          normalizeAttrComparable(curr[prop])
        ) {
          unauthorizedNormativeViolations.push(
            `El campo normativo protegido "${baseField.technicalName}" tiene un cambio no autorizado en "${String(
              prop
            )}".`
          );
        }
      }

      // Check startPosition / endPosition: allow only unchanged OR exact cascading sequential layout
      const posChanged =
        normalizeAttrComparable(baseField.startPosition) !==
          normalizeAttrComparable(curr.startPosition) ||
        normalizeAttrComparable(baseField.endPosition) !==
          normalizeAttrComparable(curr.endPosition);
      if (posChanged && !pendingSet.has('startPosition')) {
        const expectedPos = expectedPositionsById.get(baseField.id);
        const matchesCascadingLayout =
          fixedWidth &&
          Boolean(expectedPos) &&
          curr.startPosition === expectedPos!.startPosition &&
          curr.endPosition === expectedPos!.endPosition;
        if (!matchesCascadingLayout) {
          unauthorizedNormativeViolations.push(
            `El campo normativo protegido "${baseField.technicalName}" tiene un cambio no autorizado en "startPosition".`
          );
        }
      }
    }

    const workingRulesById = new Map(workingDraft.validationRules.map((r) => [r.id, r]));
    for (const baseRule of initialBaseline.validationRules) {
      if (!baseRule.isNormativeProtected) continue;
      const currRule = workingRulesById.get(baseRule.id);
      if (!currRule) {
        unauthorizedNormativeViolations.push(
          `La regla normativa protegida "${baseRule.name}" no puede eliminarse.`
        );
      } else if (baseRule.enabled && !currRule.enabled) {
        unauthorizedNormativeViolations.push(
          `La regla normativa protegida "${baseRule.name}" no puede desactivarse.`
        );
      }
    }
  }

  // 2. Variant normative protection check via domain engine
  if (workingDraft.derivationType === 'Variante autorizada' && !readOnlyPublished) {
    const variantCheck = validateVariantNormativeProtection({
      candidateOutput: workingDraft,
      baseOutput,
      previousVariant: initialBaseline,
    });
    if (!variantCheck.allowed) {
      for (const v of variantCheck.violations) {
        if (!unauthorizedNormativeViolations.includes(v.message)) {
          unauthorizedNormativeViolations.push(v.message);
        }
      }
    }
  }

  // 3. Pending normative attributes (non-blocking warnings for informed confirmation)
  const pendingAttributes: PendingAttributeNotice[] = workingDraft.fields
    .filter(
      (f) =>
        f.confirmationState === 'Pendiente de confirmación' ||
        f.confirmationState === 'Pendiente de definición' ||
        f.evidenceLevel === 'Pendiente' ||
        (f.pendingAttributes && f.pendingAttributes.length > 0)
    )
    .map((f) => ({
      fieldId: f.id,
      technicalName: f.technicalName,
      confirmationState: f.confirmationState || 'Confirmado',
      evidenceLevel: f.evidenceLevel || 'Confirmado',
      pendingAttributes: f.pendingAttributes || [],
    }));

  // 4. Reference impacts on mappings & validations
  const referenceImpacts = analyzeFieldReferenceImpact({
    baseline: initialBaseline,
    workingDraft,
    enforceNormativeProtection,
  });

  // Add explicit warning for removed fields still referenced by validation rules
  const extraWarnings: DiagrammerValidationIssue[] = [];
  for (const impact of referenceImpacts) {
    if (impact.impactKind === 'removed' && impact.affectedRuleIds.length > 0) {
      extraWarnings.push({
        id: `ref-orphan-${impact.fieldId}`,
        severity: 'Advertencia',
        category: 'Validación',
        fieldId: impact.fieldId,
        fieldTechnicalName: impact.previousTechnicalName,
        message: impact.resolutionNote,
        suggestion: 'Actualice o desactive las reglas huérfanas en el Paso 4.',
      });
    }
  }

  const allWarnings = [...warningIssues, ...extraWarnings];
  const pendingChangesCount = computePendingChangesSummary(
    initialBaseline,
    workingDraft
  ).length;
  const canConfirm =
    !readOnlyPublished &&
    blockingIssues.length === 0 &&
    unauthorizedNormativeViolations.length === 0;

  let summaryText = '';
  if (readOnlyPublished) {
    summaryText = 'Versión publicada inmutable. Cree una nueva revisión para editar.';
  } else if (!canConfirm) {
    summaryText = `Confirmación bloqueada: ${blockingIssues.length} error(es) bloqueante(s) y ${unauthorizedNormativeViolations.length} violación(es) normativa(s).`;
  } else if (allWarnings.length > 0 || pendingAttributes.length > 0) {
    summaryText = `Lista para confirmar con ${allWarnings.length} advertencia(s) y ${pendingAttributes.length} campo(s) con atributos pendientes.`;
  } else {
    summaryText = `Estructura íntegra y lista para confirmar (${workingDraft.fields.length} campo(s), ${pendingChangesCount} cambio(s)).`;
  }

  return {
    canConfirm,
    readOnlyPublished,
    blockingIssues,
    warningIssues: allWarnings,
    unauthorizedNormativeViolations,
    pendingAttributes,
    referenceImpacts,
    pendingChangesCount,
    summaryText,
  };
}

/**
 * Reconciles the diagrammer working draft into a clean, persisted-ready ConfiguredOutput:
 * - Preserves identity (id, code, version, status, inheritance, evidence)
 * - Propagates field renames to validation rules
 * - Reconciles sections with fields
 * - Appends a concise confirmation audit entry in versionHistory
 * - Recomputes canonical fingerprint
 */
export function reconcileConfirmedStructureDraft(params: {
  baseline: ConfiguredOutput;
  workingDraft: ConfiguredOutput;
  family: TechnicalFamily;
  enforceNormativeProtection: boolean;
  confirmedBy: string;
  nowDate: string;
  nowDateTime: string;
}): {
  confirmedDraft: ConfiguredOutput;
  updatedRuleIds: string[];
  skippedProtectedRuleIds: string[];
  pendingChangesCount: number;
} {
  const {
    baseline,
    workingDraft,
    enforceNormativeProtection,
    confirmedBy,
    nowDate,
    nowDateTime,
  } = params;

  const pendingChanges = computePendingChangesSummary(baseline, workingDraft);

  // 1. Propagate any field technicalName renames into validationRules
  let reconciled: ConfiguredOutput = {
    ...baseline,
    ...workingDraft,
    // Strictly preserve governance & lineage identity
    id: baseline.id,
    code: baseline.code,
    version: baseline.version,
    status: baseline.status,
    derivationType: baseline.derivationType,
    baseOutputId: baseline.baseOutputId,
    baseOutputVersion: baseline.baseOutputVersion,
    previousRevisionId: baseline.previousRevisionId,
    previousRevisionVersion: baseline.previousRevisionVersion,
    variantInheritance: baseline.variantInheritance,
    sourceDocIds:
      workingDraft.sourceDocIds && workingDraft.sourceDocIds.length > 0
        ? Array.from(
            new Set([...(baseline.sourceDocIds || []), ...workingDraft.sourceDocIds])
          )
        : baseline.sourceDocIds,
    updatedAt: nowDate,
  };

  const allUpdatedRuleIds: string[] = [];
  const allSkippedProtectedRuleIds: string[] = [];

  const workingById = new Map(reconciled.fields.map((f) => [f.id, f]));
  for (const baseField of baseline.fields) {
    const currField = workingById.get(baseField.id);
    if (currField && currField.technicalName !== baseField.technicalName) {
      const propRes = propagateFieldRenameToDraft({
        draft: reconciled,
        fieldId: baseField.id,
        oldTechnicalName: baseField.technicalName,
        newTechnicalName: currField.technicalName,
        enforceNormativeProtection,
      });
      reconciled = propRes.draft;
      allUpdatedRuleIds.push(...propRes.updatedRuleIds);
      allSkippedProtectedRuleIds.push(...propRes.skippedProtectedRuleIds);
    }
  }

  // 2. Reconcile sections with fields
  const syncedSections = reconcileSectionsWithFields(reconciled);

  // 3. Compute fingerprint & append concise VersionHistoryEntry
  const draftBeforeHistory: ConfiguredOutput = {
    ...reconciled,
    sections: syncedSections,
  };
  const nextFingerprint = computeCanonicalOutputFingerprint(draftBeforeHistory);

  const changeSummary =
    pendingChanges.length > 0
      ? `Estructura confirmada desde diagramador visual (${pendingChanges.length} cambio(s), ${reconciled.fields.length} campo(s)).`
      : `Estructura confirmada sin diferencias pendientes (${reconciled.fields.length} campo(s)).`;

  const derivationKind:
    | 'Creación inicial'
    | 'Nueva revisión'
    | 'Variante autorizada'
    | 'Clonación' =
    reconciled.derivationType === 'Variante autorizada'
      ? 'Variante autorizada'
      : reconciled.previousRevisionId
      ? 'Nueva revisión'
      : 'Creación inicial';

  const nextVersionHistory = [
    ...(reconciled.versionHistory || []),
    {
      version: reconciled.version,
      status: reconciled.status,
      createdAt: nowDateTime,
      createdBy: confirmedBy,
      justification: changeSummary,
      changesSummary: [
        changeSummary,
        ...pendingChanges.slice(0, 5).map((c) => `${c.changeKind}: ${c.technicalName}`),
      ],
      fingerprint: nextFingerprint,
      baseVersionRef: reconciled.baseOutputVersion,
      derivationKind,
    },
  ];

  const confirmedDraft: ConfiguredOutput = {
    ...draftBeforeHistory,
    versionHistory: nextVersionHistory,
    fingerprint: nextFingerprint,
  };

  return {
    confirmedDraft,
    updatedRuleIds: Array.from(new Set(allUpdatedRuleIds)),
    skippedProtectedRuleIds: Array.from(new Set(allSkippedProtectedRuleIds)),
    pendingChangesCount: pendingChanges.length,
  };
}

/**
 * Automatic normative continuity audit comparing the accepted TOTALiA® structure
 * against the persisted/reopened ConfiguredOutput.
 */
export function compareNormativeContinuity(params: {
  acceptedDraft: ConfiguredOutput;
  persistedDraft: ConfiguredOutput;
  authorizedFieldEdits?: Record<string, string[]>;
}): NormativeContinuityReport {
  const { acceptedDraft, persistedDraft, authorizedFieldEdits = {} } = params;

  const acceptedNamesLower = new Set(
    acceptedDraft.fields.map((f) => f.technicalName.toLowerCase())
  );
  const persistedNamesLower = new Set(
    persistedDraft.fields.map((f) => f.technicalName.toLowerCase())
  );

  // Detect generic 5-field starter leakage (only if none of those 5 were in acceptedDraft)
  const genericCountInPersisted = GENERIC_STARTER_FIELD_NAMES.filter(
    (name) => persistedNamesLower.has(name) && !acceptedNamesLower.has(name)
  ).length;
  const genericTemplateDetected = genericCountInPersisted >= 3;

  const acceptedDocs = acceptedDraft.sourceDocIds || [];
  const persistedDocs = persistedDraft.sourceDocIds || [];
  const sourceDocIdsPreserved = acceptedDocs.every((id) => persistedDocs.includes(id));

  const persistedById = new Map(persistedDraft.fields.map((f) => [f.id, f]));
  const fieldComparisons: NormativeContinuityFieldComparison[] = [];
  const authorizedDiffs: string[] = [];
  const unexpectedDiffs: string[] = [];

  if (!sourceDocIdsPreserved) {
    unexpectedDiffs.push('Se perdieron referencias documentales (sourceDocIds) tras persistir.');
  }
  if (genericTemplateDetected) {
    unexpectedDiffs.push(
      'Se detectó reemplazo por campos genéricos de plantilla estándar.'
    );
  }

  const checkedAttrs: Array<keyof StructureField> = [
    'technicalName',
    'label',
    'order',
    'recordSection',
    'dataType',
    'length',
    'startPosition',
    'endPosition',
    'required',
  ];

  for (const accField of acceptedDraft.fields) {
    const persField = persistedById.get(accField.id);
    if (!persField) {
      fieldComparisons.push({
        fieldId: accField.id,
        technicalName: accField.technicalName,
        presentInPersisted: false,
        changedAttributes: ['MISSING'],
        evidencePreserved: false,
        protectionPreserved: false,
      });
      unexpectedDiffs.push(
        `Campo normativo "${accField.technicalName}" (${accField.id}) desapareció tras persistir.`
      );
      continue;
    }

    const changedAttributes: string[] = [];
    const allowedSet = new Set([
      ...(authorizedFieldEdits[accField.id] || []),
      ...(authorizedFieldEdits[accField.technicalName] || []),
    ]);

    for (const attr of checkedAttrs) {
      const aVal = normalizeAttrComparable(accField[attr]);
      const pVal = normalizeAttrComparable(persField[attr]);
      if (aVal !== pVal) {
        changedAttributes.push(String(attr));
        const desc = `${accField.technicalName}.${String(attr)}: "${aVal}" -> "${pVal}"`;
        if (allowedSet.has(String(attr)) || allowedSet.has('*')) {
          authorizedDiffs.push(desc);
        } else {
          unexpectedDiffs.push(desc);
        }
      }
    }

    const evidencePreserved =
      normalizeAttrComparable(accField.sourceDocId) ===
        normalizeAttrComparable(persField.sourceDocId) &&
      normalizeAttrComparable(accField.evidenceSourceRef) ===
        normalizeAttrComparable(persField.evidenceSourceRef);

    const protectionPreserved =
      normalizeAttrComparable(accField.protectionClass) ===
      normalizeAttrComparable(persField.protectionClass);

    if (!evidencePreserved) {
      unexpectedDiffs.push(
        `Evidencia documental alterada en campo "${accField.technicalName}".`
      );
    }
    if (!protectionPreserved && !allowedSet.has('protectionClass')) {
      unexpectedDiffs.push(
        `Clase de protección normativa alterada en campo "${accField.technicalName}".`
      );
    }

    fieldComparisons.push({
      fieldId: accField.id,
      technicalName: persField.technicalName,
      presentInPersisted: true,
      changedAttributes,
      evidencePreserved,
      protectionPreserved,
    });
  }

  const intact = unexpectedDiffs.length === 0 && !genericTemplateDetected;
  const summary = intact
    ? `Continuidad normativa verificada: ${acceptedDraft.fields.length}/${persistedDraft.fields.length} campos íntegros, ${authorizedDiffs.length} cambio(s) autorizado(s), 0 diferencias inesperadas.`
    : `Discrepancia de continuidad normativa: ${unexpectedDiffs.length} diferencia(s) inesperada(s).`;

  return {
    intact,
    genericTemplateDetected,
    acceptedFieldCount: acceptedDraft.fields.length,
    persistedFieldCount: persistedDraft.fields.length,
    sourceDocIdsPreserved,
    fieldComparisons,
    authorizedDiffs,
    unexpectedDiffs,
    summary,
  };
}

export interface TxtSectionOverlap {
  section: StructureField['recordSection'] | string;
  prevField: StructureField;
  nextField: StructureField;
  prevEnd: number;
  nextStart: number;
}

/**
 * Detects positional overlaps within each independent TXT recordSection
 * (e.g. Cabecera vs Detalle vs Cierre) so multi-section records starting at pos 1
 * never raise false cross-section overlaps.
 */
export function findTxtPositionalOverlapsBySection(
  fields: StructureField[]
): TxtSectionOverlap[] {
  const overlaps: TxtSectionOverlap[] = [];
  const fieldsBySection = new Map<string, StructureField[]>();

  for (const field of fields) {
    const sec = field.recordSection || 'Detalle';
    const list = fieldsBySection.get(sec) || [];
    list.push(field);
    fieldsBySection.set(sec, list);
  }

  for (const [section, secFields] of fieldsBySection.entries()) {
    const sorted = [...secFields].sort(
      (a, b) => (a.startPosition || 0) - (b.startPosition || 0)
    );
    for (let i = 0; i < sorted.length - 1; i++) {
      const prevField = sorted[i];
      const nextField = sorted[i + 1];
      const prevStart = prevField.startPosition || 1;
      const prevEnd = prevStart + Math.max(1, prevField.length || 1) - 1;
      const nextStart = nextField.startPosition || 1;
      if (prevEnd >= nextStart) {
        overlaps.push({
          section,
          prevField,
          nextField,
          prevEnd,
          nextStart,
        });
      }
    }
  }

  return overlaps;
}

/**
 * Recalculates fixed-width TXT startPosition & endPosition sequentially within each
 * independent recordSection (starting each record type at position 1).
 */
export function recalculateTxtPositionsBySection(
  fields: StructureField[]
): StructureField[] {
  const cursorBySection = new Map<string, number>();
  return fields.map((f, idx) => {
    const sec = f.recordSection || 'Detalle';
    const len = Math.max(1, f.length || 1);
    const start = cursorBySection.get(sec) ?? 1;
    const end = start + len - 1;
    cursorBySection.set(sec, end + 1);
    return {
      ...f,
      order: idx + 1,
      startPosition: start,
      endPosition: end,
    };
  });
}

