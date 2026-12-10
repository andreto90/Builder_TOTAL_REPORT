import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_CONFIGURED_OUTPUTS,
  INITIAL_DATA_CONTRACTS,
  INITIAL_OUTPUT_TYPES,
} from './seedData.ts';
import type { ConfiguredOutput, OutputValidationRule, StructureField } from './types.ts';
import {
  buildConfiguredOutputFromInterpretation,
  type NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import {
  buildDiagrammerSessionOutput,
  createDiagrammerHistory,
  moveFieldByDragDrop,
  recalculatePositionalLayoutForDraft,
  updateFieldPropertyContextual,
} from './visualDiagrammerEngine.ts';
import {
  analyzeFieldReferenceImpact,
  compareNormativeContinuity,
  computeDiagrammerSyncSignature,
  evaluateStructureForConfirmation,
  propagateFieldRenameToDraft,
  reconcileConfirmedStructureDraft,
  reconcileSectionsWithFields,
} from './diagrammerIntegration.ts';
import {
  PRIMARY_STORAGE_KEY,
  loadPersistedConfiguratorState,
  savePersistedConfiguratorState,
} from './localPersistence.ts';
import {
  buildVariantInheritanceSpec,
  generateOutputArtifact,
} from './engine.ts';

function createMemoryStorage(options?: { failWithQuota?: boolean }): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.failWithQuota) {
        const err = new Error('Simulated QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
  };
}

function makeAnnex7FieldsInterpretation(): NormativeAnnexInterpretation {
  return {
    sourceFileName: 'anexo_f77_7campos_prueba.pdf',
    sourceKind: 'pdf',
    sourceSha256: 'sha256:57d0cf108d49e40ded9c0b2b60e3f004962681027e529bbc715f583c809e3aeb',
    summary: 'Anexo Técnico Circular Externa F-77 de prueba (7 campos).',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Técnica F-77 Patrimonios Fiduciarios',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F77-FID',
      formatName: 'Reporte F-77 Patrimonios Autónomos Fiduciarios',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Sociedades Fiduciarias'],
      normativeReference: 'Circular Externa 077-2026',
      documentVersion: 'v2.1',
      publicationDate: '2026-11-15',
    },
    suggestedOutputConfig: {
      outputName: 'Reporte F-77 Patrimonios Autónomos Fiduciarios',
      outputCode: 'F77-FID-OUT',
      recommendedFamily: 'TXT',
      description: 'Archivo plano posicional de patrimonios autónomos fiduciarios.',
      fileNamePattern: '{entidad}_F77FID_{periodo}_v{version}.txt',
      encoding: 'UTF-8',
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: true,
      includeControlTotals: false,
      includeFooter: false,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: true,
      hasFooterControlRecord: false,
    },
    suggestedSections: [
      {
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        name: 'Cabecera de Declaración',
        description: 'Identificación de la entidad y periodo',
        evidenceLevel: 'Explícito',
      },
      {
        recordSection: 'Detalle',
        recordTypeCode: '02',
        name: 'Detalle de Fideicomisos',
        description: 'Operaciones y saldos fiduciarios',
        evidenceLevel: 'Explícito',
      },
    ],
    suggestedFields: [
      {
        normativeOrder: 1,
        technicalName: 'clave_institucional_bcr',
        label: 'Clave Institucional BCR',
        description: 'Código único de la sociedad fiduciaria',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        dataType: 'Texto',
        length: 7,
        startPosition: 1,
        endPosition: 7,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, fila 1',
        evidenceNote: 'Numeral 2.1 Cabecera',
      },
      {
        normativeOrder: 2,
        technicalName: 'periodo_declaracion_f77',
        label: 'Periodo de Declaración F77',
        description: 'Fecha de corte del reporte en formato YYYYMMDD',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        dataType: 'Fecha',
        length: 8,
        startPosition: 8,
        endPosition: 15,
        formatMask: 'YYYYMMDD',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, fila 2',
        evidenceNote: 'Numeral 2.2 Cabecera',
      },
      {
        normativeOrder: 3,
        technicalName: 'folio_operacion_fiduciaria',
        label: 'Folio Operación Fiduciaria',
        description: 'Identificador del patrimonio autónomo',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Texto',
        length: 14,
        startPosition: 1,
        endPosition: 14,
        formatMask: '',
        paddingChar: ' ',
        alignment: 'Izquierda',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, fila 1',
        evidenceNote: 'Numeral 3.1 Detalle',
      },
      {
        normativeOrder: 4,
        technicalName: 'tipo_fideicomiso_cat',
        label: 'Tipo de Fideicomiso',
        description: 'Categoría regulatoria del fideicomiso',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Catálogo',
        length: 3,
        startPosition: 15,
        endPosition: 17,
        formatMask: '',
        allowedValues: ['F01', 'F02', 'F03'],
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, fila 2',
        evidenceNote: 'Anexo Catálogo F',
      },
      {
        normativeOrder: 5,
        technicalName: 'patrimonio_autonomo_monto',
        label: 'Monto Patrimonio Autónomo',
        description: 'Valor total del patrimonio en moneda local',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Decimal',
        length: 16,
        precision: 16,
        scale: 2,
        startPosition: 18,
        endPosition: 33,
        formatMask: '0.00',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, fila 3',
        evidenceNote: 'Numeral 3.3 Montos',
      },
      {
        normativeOrder: 6,
        technicalName: 'tasa_comision_anual',
        label: 'Tasa de Comisión Anual',
        description: 'Porcentaje de comisión pactada',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Decimal',
        length: 6,
        precision: 6,
        scale: 4,
        startPosition: 34,
        endPosition: 39,
        formatMask: '0.0000',
        paddingChar: '0',
        alignment: 'Derecha',
        required: false,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Inferido',
        documentLocation: 'Nota 4',
        evidenceNote: 'Opcional si comisión es fija',
      },
      {
        normativeOrder: 7,
        technicalName: 'indicador_auditoria_externa',
        label: 'Indicador Auditoría Externa',
        description: 'Indica si el patrimonio cuenta con auditoría externa (S/N)',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Booleano',
        length: 1,
        startPosition: 40,
        endPosition: 40,
        formatMask: 'S/N',
        allowedValues: ['S', 'N'],
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, fila 5',
        evidenceNote: 'Numeral 3.5 Auditoría',
      },
    ],
    suggestedValidations: [
      {
        name: 'Tipo de fideicomiso permitido',
        layer: 'Mapeo y tipos',
        targetFieldTechnicalName: 'tipo_fideicomiso_cat',
        conditionExpression: "tipo_fideicomiso_cat IN ('F01','F02','F03')",
        severity: 'Bloqueante',
        diagnosticMessage: 'Código de fideicomiso fuera de catálogo normativo.',
        evidenceLevel: 'Explícito',
        evidenceNote: 'Anexo Catálogo F',
      },
      {
        name: 'Tasa comisión positiva',
        layer: 'Datos del formato (DAQUE)',
        targetFieldTechnicalName: 'tasa_comision_anual',
        conditionExpression: 'tasa_comision_anual >= 0',
        severity: 'Advertencia',
        diagnosticMessage: 'La tasa de comisión anual debe ser no negativa.',
        evidenceLevel: 'Inferido',
        evidenceNote: 'Nota 4',
      },
    ],
    uninterpretedItems: [],
  };
}

function buildAcceptedAnnexDraft(): ConfiguredOutput {
  const interp = makeAnnex7FieldsInterpretation();
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: [],
    existingCodes: [],
    responsibleUser: 'Analista Normativo',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });
  // Ensure explicit editable protectionClass on tasa_comision_anual & indicador_auditoria_externa
  // while keeping normativa protegida on explicit normative fields for testing both paths
  return {
    ...applied.draft,
    fields: applied.draft.fields.map((f) =>
      f.technicalName === 'tasa_comision_anual' ||
      f.technicalName === 'patrimonio_autonomo_monto'
        ? { ...f, protectionClass: 'Parametrizable' }
        : { ...f, protectionClass: 'Normativa protegida' }
    ),
    validationRules: applied.draft.validationRules.map((r) =>
      r.targetFieldOrRole === 'tipo_fideicomiso_cat'
        ? { ...r, isNormativeProtected: true }
        : { ...r, isNormativeProtected: false }
    ),
  };
}

test('1. Confirmación: bloquea errores bloqueantes, permite advertencias y atributos pendientes sin persistir datos temporales', () => {
  const baseline = buildAcceptedAnnexDraft();
  const tasaField = baseline.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;

  // 1a. Inject a blocking error (length <= 0)
  const invalidDraft: ConfiguredOutput = {
    ...baseline,
    fields: baseline.fields.map((f) =>
      f.id === tasaField.id ? { ...f, length: 0 } : f
    ),
  };
  const invalidSession = buildDiagrammerSessionOutput({
    baseline,
    workingDraft: invalidDraft,
    family: 'TXT',
    readOnlyPublished: false,
  });
  const blockedAudit = evaluateStructureForConfirmation({
    sessionOutput: invalidSession,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(blockedAudit.canConfirm, false);
  assert.ok(blockedAudit.blockingIssues.length >= 1);

  // 1b. Valid edit on editable field with pending confirmationState -> allowed with pendingAttributes notice
  const validEditDraft: ConfiguredOutput = {
    ...baseline,
    fields: baseline.fields.map((f) =>
      f.id === tasaField.id
        ? { ...f, length: 8, confirmationState: 'Pendiente de definición', pendingAttributes: ['formatMask'] }
        : f
    ),
  };
  const validSession = buildDiagrammerSessionOutput({
    baseline,
    workingDraft: validEditDraft,
    family: 'TXT',
    readOnlyPublished: false,
  });
  const okAudit = evaluateStructureForConfirmation({
    sessionOutput: validSession,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(okAudit.canConfirm, true);
  assert.equal(okAudit.blockingIssues.length, 0);
  assert.ok(
    okAudit.pendingAttributes.some((p) => p.technicalName === 'tasa_comision_anual')
  );

  // 1c. Reconciled confirmed draft preserves identity and never includes temporary preview keys
  const reconciled = reconcileConfirmedStructureDraft({
    baseline,
    workingDraft: validEditDraft,
    family: 'TXT',
    enforceNormativeProtection: true,
    confirmedBy: 'Analista Normativo',
    nowDate: '2026-12-09',
    nowDateTime: '2026-12-09 17:30:00',
  });
  assert.equal(reconciled.confirmedDraft.id, baseline.id);
  assert.equal(reconciled.confirmedDraft.code, baseline.code);
  assert.equal(reconciled.confirmedDraft.version, baseline.version);
  assert.equal(
    (reconciled.confirmedDraft as unknown as Record<string, unknown>).sampleRows,
    undefined
  );
  assert.ok(
    reconciled.confirmedDraft.versionHistory.some((h) =>
      h.justification.includes('Estructura confirmada desde diagramador visual')
    )
  );
});

test('2 & 3. Persistencia y Recuperación: guarda en total_report_configurator_state_v15 bajo mismo ID y reconstruye sesión sin estado previo', () => {
  const storage = createMemoryStorage();
  const accepted = buildAcceptedAnnexDraft();
  const tasa = accepted.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;

  // Move editable field tasa_comision_anual inside Detalle (swap with editable patrimonio_autonomo_monto)
  const moveRes = moveFieldByDragDrop({
    draft: accepted,
    fieldId: tasa.id,
    targetSection: 'Detalle',
    targetIndexInSection: 2, // right before patrimonio_autonomo_monto
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(moveRes.allowed, true);

  const editRes = updateFieldPropertyContextual({
    draft: moveRes.draft,
    fieldId: tasa.id,
    property: 'length',
    value: 9,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(editRes.allowed, true);
  const recalcDraft = recalculatePositionalLayoutForDraft(editRes.draft, 'TXT');

  const reconciled = reconcileConfirmedStructureDraft({
    baseline: accepted,
    workingDraft: recalcDraft,
    family: 'TXT',
    enforceNormativeProtection: true,
    confirmedBy: 'Analista Normativo',
    nowDate: '2026-12-09',
    nowDateTime: '2026-12-09 17:32:00',
  });

  // Persist using official PRIMARY_STORAGE_KEY
  const outputsBefore = [accepted, ...INITIAL_CONFIGURED_OUTPUTS];
  const outputsAfter = outputsBefore.map((o) =>
    o.id === reconciled.confirmedDraft.id ? reconciled.confirmedDraft : o
  );
  assert.equal(outputsAfter.length, outputsBefore.length, 'No debe duplicar salidas');

  const saveRes = savePersistedConfiguratorState(storage, {
    configuredOutputs: outputsAfter,
    outputTypes: INITIAL_OUTPUT_TYPES,
  });
  assert.equal(saveRes.ok, true);
  assert.ok(storage.getItem(PRIMARY_STORAGE_KEY), 'Debe escribir en la clave oficial v15');

  // Fresh reload / reopen from storage with zero in-memory session state
  const loaded = loadPersistedConfiguratorState(storage);
  assert.equal(loaded.issue, null);
  const persistedOutputs = (loaded.state?.configuredOutputs || []) as ConfiguredOutput[];
  const reopened = persistedOutputs.find((o) => o.id === accepted.id);
  assert.ok(reopened, 'Debe recuperar la salida por su ID exacto');
  assert.equal(reopened.fields.length, 7);

  // Reconstruct diagrammer session directly from reopened persisted model
  const freshHistory = createDiagrammerHistory(reopened);
  const freshSession = buildDiagrammerSessionOutput({
    baseline: freshHistory.baseline,
    workingDraft: freshHistory.present,
    family: 'TXT',
    readOnlyPublished: false,
  });
  assert.equal(freshSession.hasUnconfirmedChanges, false);
  assert.equal(freshSession.blockingCount, 0);

  const reopenedTasa = freshSession.workingDraft.fields.find((f) => f.id === tasa.id)!;
  assert.equal(reopenedTasa.length, 9);
  assert.equal(reopenedTasa.recordSection, 'Detalle');
  assert.equal(reopenedTasa.order, 5); // 2 Cabecera + index 2 in Detalle -> 5
  assert.ok(reopenedTasa.evidenceSourceRef?.includes('Nota 4'));
});

test('4. Sincronización bidireccional: cambios en Editor Clásico / Paso 3 / Paso 4 cambian la firma de sincronización del Diagramador', () => {
  const base = buildAcceptedAnnexDraft();
  const sigInitial = computeDiagrammerSyncSignature(base);

  // Classic editor label & defaultValue edit
  const classicEdited: ConfiguredOutput = {
    ...base,
    fields: base.fields.map((f) =>
      f.technicalName === 'tasa_comision_anual'
        ? { ...f, label: 'Tasa Comisión Anual Revisada', defaultValue: '0.00' }
        : f
    ),
  };
  const sigClassic = computeDiagrammerSyncSignature(classicEdited);
  assert.notEqual(
    sigClassic,
    sigInitial,
    'Cambio de etiqueta/defaultValue en vista clásica debe sincronizar el diagramador'
  );

  // Step 3 mapping edit
  const mappedEdited: ConfiguredOutput = {
    ...classicEdited,
    fields: classicEdited.fields.map((f) =>
      f.technicalName === 'tasa_comision_anual'
        ? {
            ...f,
            mapping: {
              ...f.mapping,
              sourceContractId: INITIAL_DATA_CONTRACTS[0].id,
              sourceField: 'tasa_interes',
              mappingStatus: 'Confirmado por usuario',
            },
          }
        : f
    ),
  };
  const sigMapped = computeDiagrammerSyncSignature(mappedEdited);
  assert.notEqual(
    sigMapped,
    sigClassic,
    'Cambio de mapeo en Paso 3 debe sincronizar el diagramador'
  );

  // Step 4 validation edit
  const ruleEdited: ConfiguredOutput = {
    ...mappedEdited,
    validationRules: mappedEdited.validationRules.map((r) =>
      !r.isNormativeProtected ? { ...r, severity: 'Bloqueante' } : r
    ),
  };
  const sigRule = computeDiagrammerSyncSignature(ruleEdited);
  assert.notEqual(
    sigRule,
    sigMapped,
    'Cambio de regla en Paso 4 debe sincronizar el diagramador'
  );
});

test('5. Integridad de mapeos y validaciones: renombrar campo editable sincroniza reglas no protegidas, respeta reglas protegidas y preserva mapeo', () => {
  const base = buildAcceptedAnnexDraft();
  const tasa = base.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;

  const protectedRule: OutputValidationRule = {
    id: 'VAL-PROT-TASA',
    code: 'VR-PROT-TASA',
    name: 'Control normativo protegido tasa',
    layer: 'Datos del formato (DAQUE)',
    targetFieldOrRole: 'tasa_comision_anual',
    conditionExpression: 'tasa_comision_anual <= 100',
    severity: 'Bloqueante',
    owner: 'Política de salida y entrega',
    diagnosticMessage: 'Tasa fuera de rango normativo.',
    enabled: true,
    isNormativeProtected: true,
  };

  const draftWithMapping: ConfiguredOutput = {
    ...base,
    fields: base.fields.map((f) =>
      f.id === tasa.id
        ? {
            ...f,
            mapping: {
              ...f.mapping,
              sourceContractId: 'DC-CARTERA-01',
              sourceField: 'tasa_ea',
              mappingStatus: 'Confirmado por usuario',
            },
          }
        : f
    ),
    validationRules: [...base.validationRules, protectedRule],
  };

  const renamedWorking: ConfiguredOutput = {
    ...draftWithMapping,
    fields: draftWithMapping.fields.map((f) =>
      f.id === tasa.id ? { ...f, technicalName: 'tasa_comision_efectiva' } : f
    ),
  };

  const impacts = analyzeFieldReferenceImpact({
    baseline: draftWithMapping,
    workingDraft: renamedWorking,
    enforceNormativeProtection: true,
  });
  const renameImpact = impacts.find((i) => i.impactKind === 'renamed');
  assert.ok(renameImpact);
  assert.equal(renameImpact.hasActiveMapping, true);
  assert.equal(renameImpact.affectedRuleIds.length, 1);
  assert.deepEqual(renameImpact.protectedRuleIds, ['VAL-PROT-TASA']);

  const reconciled = reconcileConfirmedStructureDraft({
    baseline: draftWithMapping,
    workingDraft: renamedWorking,
    family: 'TXT',
    enforceNormativeProtection: true,
    confirmedBy: 'Analista Normativo',
    nowDate: '2026-12-09',
    nowDateTime: '2026-12-09 17:35:00',
  });

  const nonProtRule = reconciled.confirmedDraft.validationRules.find(
    (r) => !r.isNormativeProtected
  )!;
  assert.equal(nonProtRule.targetFieldOrRole, 'tasa_comision_efectiva');
  assert.equal(nonProtRule.conditionExpression, 'tasa_comision_efectiva >= 0');

  const stillProtRule = reconciled.confirmedDraft.validationRules.find(
    (r) => r.id === 'VAL-PROT-TASA'
  )!;
  assert.equal(stillProtRule.targetFieldOrRole, 'tasa_comision_anual');

  const renamedField = reconciled.confirmedDraft.fields.find((f) => f.id === tasa.id)!;
  assert.equal(renamedField.mapping.sourceContractId, 'DC-CARTERA-01');
  assert.equal(renamedField.mapping.sourceField, 'tasa_ea');

  const classicProp = propagateFieldRenameToDraft({
    draft: draftWithMapping,
    fieldId: tasa.id,
    oldTechnicalName: 'tasa_comision_anual',
    newTechnicalName: 'tasa_comision_classic',
    enforceNormativeProtection: true,
  });
  assert.equal(classicProp.updatedRuleIds.length, 1);
  assert.deepEqual(classicProp.skippedProtectedRuleIds, ['VAL-PROT-TASA']);

  const withTrailer: ConfiguredOutput = {
    ...reconciled.confirmedDraft,
    fields: [
      ...reconciled.confirmedDraft.fields,
      {
        ...renamedField,
        id: 'FLD-TRAILER-1',
        technicalName: 'total_registros_f77',
        recordSection: 'Cierre / Totales',
        order: 8,
      },
    ],
  };
  const syncedSections = reconcileSectionsWithFields(withTrailer);
  assert.ok(syncedSections.some((s) => s.recordSection === 'Cierre / Totales'));
  assert.ok(syncedSections.every((s) => Boolean(s.recordSection)));
});

test('6. Protección normativa: bloquea modificación o eliminación no autorizada de campos y reglas protegidas al confirmar', () => {
  const baseline = buildAcceptedAnnexDraft();
  const claveField = baseline.fields.find(
    (f) => f.technicalName === 'clave_institucional_bcr'
  )!;
  assert.equal(claveField.protectionClass, 'Normativa protegida');

  const tamperedDraft: ConfiguredOutput = {
    ...baseline,
    fields: baseline.fields.map((f) =>
      f.id === claveField.id ? { ...f, length: 20 } : f
    ),
    validationRules: baseline.validationRules.map((r) =>
      r.isNormativeProtected ? { ...r, enabled: false } : r
    ),
  };

  const session = buildDiagrammerSessionOutput({
    baseline,
    workingDraft: tamperedDraft,
    family: 'TXT',
    readOnlyPublished: false,
  });
  const audit = evaluateStructureForConfirmation({
    sessionOutput: session,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(audit.canConfirm, false);
  assert.ok(
    audit.unauthorizedNormativeViolations.some((v) =>
      v.includes('clave_institucional_bcr')
    )
  );
  assert.ok(
    audit.unauthorizedNormativeViolations.some((v) =>
      v.includes('Tipo de fideicomiso permitido')
    )
  );
});

test('6b. Protección normativa + Recálculo posicional: permite recálculo consecutivo derivado de editar/mover campo editable junto a vecinos protegidos, pero bloquea reordenamiento entre campos protegidos', () => {
  const interp = makeAnnex7FieldsInterpretation();
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: [],
    existingCodes: [],
    responsibleUser: 'Analista Normativo',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });
  // Exact real scenario from annex interpretation: 6 explicit Normativa protegida + tasa_comision_anual Inferido (Editable)
  const realAnnexDraft = applied.draft;
  const tasa = realAnnexDraft.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;
  const indicator = realAnnexDraft.fields.find(
    (f) => f.technicalName === 'indicador_auditoria_externa'
  )!;
  assert.equal(indicator.protectionClass, 'Normativa protegida');
  assert.notEqual(tasa.protectionClass, 'Normativa protegida');

  // Legal: move editable tasa before protected patrimonio_autonomo_monto + resize length 6 -> 10 + recalculate positions
  const moved = moveFieldByDragDrop({
    draft: realAnnexDraft,
    fieldId: tasa.id,
    targetSection: 'Detalle',
    targetIndexInSection: 2,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(moved.allowed, true);
  const edited = updateFieldPropertyContextual({
    draft: moved.draft,
    fieldId: tasa.id,
    property: 'length',
    value: 10,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(edited.allowed, true);
  const recalc = recalculatePositionalLayoutForDraft(edited.draft, 'TXT');

  const okSession = buildDiagrammerSessionOutput({
    baseline: realAnnexDraft,
    workingDraft: recalc,
    family: 'TXT',
    readOnlyPublished: false,
  });
  const okAudit = evaluateStructureForConfirmation({
    sessionOutput: okSession,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(
    okAudit.canConfirm,
    true,
    `No debe bloquear recálculo posicional derivado: ${okAudit.unauthorizedNormativeViolations.join('; ')}`
  );
  assert.equal(okAudit.unauthorizedNormativeViolations.length, 0);

  // Illegal: directly tamper with startPosition of protected indicator without layout continuity
  const tamperedPos: ConfiguredOutput = {
    ...realAnnexDraft,
    fields: realAnnexDraft.fields.map((f) =>
      f.id === indicator.id ? { ...f, startPosition: 99, endPosition: 99 } : f
    ),
  };
  const tamperedAudit = evaluateStructureForConfirmation({
    sessionOutput: buildDiagrammerSessionOutput({
      baseline: realAnnexDraft,
      workingDraft: tamperedPos,
      family: 'TXT',
      readOnlyPublished: false,
    }),
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(tamperedAudit.canConfirm, false);
  assert.ok(
    tamperedAudit.unauthorizedNormativeViolations.some((v) =>
      v.includes('indicador_auditoria_externa')
    )
  );
});

test('7 & 8. Versionamiento y Herencia: salidas publicadas son inmutables y nueva revisión de variante conserva baseOutputId/version/variantInheritance', () => {
  const publishedBase = INITIAL_CONFIGURED_OUTPUTS.find(
    (o) => o.status === 'Publicada'
  )!;
  assert.ok(publishedBase);

  const pubSession = buildDiagrammerSessionOutput({
    baseline: publishedBase,
    workingDraft: publishedBase,
    family: 'CSV',
    readOnlyPublished: true,
  });
  const pubAudit = evaluateStructureForConfirmation({
    sessionOutput: pubSession,
    family: 'CSV',
    enforceNormativeProtection: true,
  });
  assert.equal(pubAudit.canConfirm, false);
  assert.equal(pubAudit.readOnlyPublished, true);

  const variantV1: ConfiguredOutput = {
    ...publishedBase,
    id: 'OUT-VAR-PUB-01',
    code: `${publishedBase.code}-VAR`,
    version: '1.0',
    status: 'Publicada',
    derivationType: 'Variante autorizada',
    baseOutputId: publishedBase.id,
    baseOutputVersion: publishedBase.version,
    variantInheritance: buildVariantInheritanceSpec(
      publishedBase,
      {
        ...publishedBase,
        id: 'OUT-VAR-PUB-01',
        derivationType: 'Variante autorizada',
      },
      '2026-11-01'
    ),
  };

  const variantV11: ConfiguredOutput = {
    ...variantV1,
    id: 'OUT-VAR-PUB-01-R11',
    version: '1.1',
    status: 'Borrador',
    previousRevisionId: variantV1.id,
    previousRevisionVersion: variantV1.version,
    baseOutputId: variantV1.baseOutputId,
    baseOutputVersion: variantV1.baseOutputVersion,
  };

  const customField: StructureField = {
    ...variantV11.fields[0],
    id: 'FLD-VAR-CUSTOM-1',
    technicalName: 'codigo_sucursal_interno',
    label: 'Código Sucursal Interno',
    order: variantV11.fields.length + 1,
    protectionClass: 'Parametrizable',
  };
  const variantWorking: ConfiguredOutput = {
    ...variantV11,
    fields: [...variantV11.fields, customField],
  };
  const varSession = buildDiagrammerSessionOutput({
    baseline: variantV11,
    workingDraft: variantWorking,
    family: 'CSV',
    readOnlyPublished: false,
  });
  const varAudit = evaluateStructureForConfirmation({
    sessionOutput: varSession,
    family: 'CSV',
    baseOutput: publishedBase,
    enforceNormativeProtection: true,
  });
  assert.equal(varAudit.canConfirm, true);

  const varReconciled = reconcileConfirmedStructureDraft({
    baseline: variantV11,
    workingDraft: variantWorking,
    family: 'CSV',
    enforceNormativeProtection: true,
    confirmedBy: 'Administrador',
    nowDate: '2026-12-09',
    nowDateTime: '2026-12-09 17:40:00',
  });
  assert.equal(varReconciled.confirmedDraft.derivationType, 'Variante autorizada');
  assert.equal(varReconciled.confirmedDraft.baseOutputId, publishedBase.id);
  assert.equal(varReconciled.confirmedDraft.baseOutputVersion, publishedBase.version);
  assert.equal(varReconciled.confirmedDraft.previousRevisionId, variantV1.id);
  assert.equal(
    variantV1.status,
    'Publicada',
    'La versión publicada anterior permanece intacta'
  );
});

test('9. Generación posterior al guardado: generateOutputArtifact refleja el nuevo orden y longitudes tras guardar y reabrir', () => {
  const storage = createMemoryStorage();
  const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT')!;
  const carteraContract = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CARTERA-01')!;
  assert.ok(txtType);
  assert.ok(carteraContract);

  const accepted = buildAcceptedAnnexDraft();
  const mappedDraft: ConfiguredOutput = {
    ...accepted,
    dataContractId: carteraContract.id,
    fields: accepted.fields.map((f) => {
      if (f.technicalName === 'clave_institucional_bcr') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Constante',
            expression: '0000123',
          },
        };
      }
      if (f.technicalName === 'periodo_declaracion_f77') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Constante',
            expression: '20261130',
          },
        };
      }
      if (f.technicalName === 'folio_operacion_fiduciaria') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            sourceContractId: carteraContract.id,
            sourceField: 'id_obligacion',
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Directo',
          },
        };
      }
      if (f.technicalName === 'tipo_fideicomiso_cat') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Constante',
            expression: 'F01',
          },
        };
      }
      if (f.technicalName === 'patrimonio_autonomo_monto') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            sourceContractId: carteraContract.id,
            sourceField: 'saldo',
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Directo',
          },
        };
      }
      if (f.technicalName === 'tasa_comision_anual') {
        return {
          ...f,
          mapping: {
            ...f.mapping,
            mappingStatus: 'Confirmado por usuario',
            transformationKind: 'Constante',
            expression: '12.50',
          },
        };
      }
      return {
        ...f,
        mapping: {
          ...f.mapping,
          mappingStatus: 'Confirmado por usuario',
          transformationKind: 'Constante',
          expression: 'S',
        },
      };
    }),
  };

  // Reorder tasa_comision_anual before patrimonio_autonomo_monto and change length 6 -> 10
  const tasa = mappedDraft.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;
  const moved = moveFieldByDragDrop({
    draft: mappedDraft,
    fieldId: tasa.id,
    targetSection: 'Detalle',
    targetIndexInSection: 2,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(moved.allowed, true);
  const edited = updateFieldPropertyContextual({
    draft: moved.draft,
    fieldId: tasa.id,
    property: 'length',
    value: 10,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(edited.allowed, true);
  const recalcEdited = recalculatePositionalLayoutForDraft(edited.draft, 'TXT');

  const reconciled = reconcileConfirmedStructureDraft({
    baseline: mappedDraft,
    workingDraft: recalcEdited,
    family: 'TXT',
    enforceNormativeProtection: true,
    confirmedBy: 'Analista Normativo',
    nowDate: '2026-12-09',
    nowDateTime: '2026-12-09 17:45:00',
  });

  savePersistedConfiguratorState(storage, {
    configuredOutputs: [reconciled.confirmedDraft],
  });
  const reopened = (
    loadPersistedConfiguratorState(storage).state?.configuredOutputs as ConfiguredOutput[]
  )[0];

  const artifact = generateOutputArtifact({
    output: reopened,
    outputType: txtType,
    contract: carteraContract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: {
      entidad: 'Entidad_DEMO',
      formato: reopened.code,
      periodo: '2026-11',
      version: reopened.version,
    },
    entidad: 'Entidad DEMO',
  });

  assert.equal(artifact.isRealExecutableGeneration, true);
  assert.ok(artifact.rowsProcessed > 0, 'Debe procesar filas reales del lote');
  assert.ok(artifact.content.length > 0, 'Debe generar contenido físico TXT');
  assert.ok(
    artifact.content.includes('12.50'),
    'Debe incluir el valor formateado de tasa_comision_anual'
  );
  const expectedDetailLen = reopened.fields
    .filter((f) => f.recordSection === 'Detalle')
    .reduce((acc, f) => acc + f.length, 0);
  const lines = artifact.content.split(/\r?\n/).filter((l) => l.length > 0);
  // Line 0 is header (01...), line 1+ are Detalle records matching confirmed field lengths (14+3+10+16+1 = 44)
  const detailLine = lines.length > 1 ? lines[1] : lines[0];
  assert.equal(
    detailLine.length,
    expectedDetailLen,
    `Longitud física del detalle (${detailLine.length}) debe igualar exactamente los anchos confirmados (${expectedDetailLen})`
  );
});

test('10. Manejo de errores: fallo de cuota en localStorage retorna error claro y conserva intacta la copia de trabajo', () => {
  const failingStorage = createMemoryStorage({ failWithQuota: true });
  const accepted = buildAcceptedAnnexDraft();
  const tasa = accepted.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;

  const edited = updateFieldPropertyContextual({
    draft: accepted,
    fieldId: tasa.id,
    property: 'label',
    value: 'Tasa Persist Error Test',
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(edited.allowed, true);

  const persistRes = savePersistedConfiguratorState(failingStorage, {
    configuredOutputs: [edited.draft],
  });
  assert.equal(persistRes.ok, false);
  assert.equal(persistRes.issue?.kind, 'QUOTA_EXCEEDED');
  const retainedField = edited.draft.fields.find((f) => f.id === tasa.id)!;
  assert.equal(retainedField.label, 'Tasa Persist Error Test');
});

test('11. Continuidad normativa: compareNormativeContinuity valida 7/7 campos, evidencia y detecta fuga de plantilla genérica', () => {
  const accepted = buildAcceptedAnnexDraft();
  const tasa = accepted.fields.find((f) => f.technicalName === 'tasa_comision_anual')!;

  const edited = updateFieldPropertyContextual({
    draft: accepted,
    fieldId: tasa.id,
    property: 'length',
    value: 10,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(edited.allowed, true);

  const report = compareNormativeContinuity({
    acceptedDraft: accepted,
    persistedDraft: edited.draft,
    authorizedFieldEdits: {
      tasa_comision_anual: ['length', 'endPosition'],
      indicador_auditoria_externa: ['startPosition', 'endPosition'],
    },
  });
  assert.equal(report.intact, true);
  assert.equal(report.genericTemplateDetected, false);
  assert.equal(report.acceptedFieldCount, 7);
  assert.equal(report.persistedFieldCount, 7);
  assert.equal(report.sourceDocIdsPreserved, true);
  assert.ok(report.authorizedDiffs.some((d) => d.includes('tasa_comision_anual.length')));
  assert.equal(report.unexpectedDiffs.length, 0);

  // Negative check: detect generic 5-field leakage
  const genericLeaked: ConfiguredOutput = {
    ...accepted,
    fields: [
      'fecha_corte',
      'id_obligacion',
      'nombre_cliente',
      'saldo',
      'estado_operacion',
    ].map((name, idx) => ({
      ...accepted.fields[0],
      id: `GEN-${idx + 1}`,
      technicalName: name,
      order: idx + 1,
    })),
  };
  const leakedReport = compareNormativeContinuity({
    acceptedDraft: accepted,
    persistedDraft: genericLeaked,
  });
  assert.equal(leakedReport.intact, false);
  assert.equal(leakedReport.genericTemplateDetected, true);
});

test('12. Multi-sección TXT: no genera falsos solapamientos entre Cabecera/Detalle y recalcula posiciones independientes por sección', async () => {
  const {
    findTxtPositionalOverlapsBySection,
    recalculateTxtPositionsBySection,
  } = await import('./diagrammerIntegration.ts');
  const { validateFixedWidthStructure } = await import('./engine.ts');

  const accepted = buildAcceptedAnnexDraft();
  assert.equal(
    findTxtPositionalOverlapsBySection(accepted.fields).length,
    0,
    'Cabecera [1..33] y Detalle [1..42] no deben generar solapamientos entre secciones'
  );
  assert.equal(
    validateFixedWidthStructure(accepted.fields).filter((f) => f.severity === 'Bloqueante').length,
    0,
    'validateFixedWidthStructure no debe reportar solapamientos bloqueantes entre secciones distintas'
  );

  // Recalculate keeps Detalle starting at pos 1 even after Cabecera [1..33]
  const recalculated = recalculateTxtPositionsBySection(accepted.fields);
  const firstCab = recalculated.find((f) => f.recordSection === 'Cabecera')!;
  const firstDet = recalculated.find((f) => f.recordSection === 'Detalle')!;
  assert.equal(firstCab.startPosition, 1);
  assert.equal(firstDet.startPosition, 1);

  // Real intra-section overlap inside Cabecera MUST still be detected
  const intraOverlap = accepted.fields.map((f) =>
    f.recordSection === 'Cabecera' && f.order === 2 ? { ...f, startPosition: 2 } : f
  );
  const detected = findTxtPositionalOverlapsBySection(intraOverlap);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].section, 'Cabecera');
  assert.equal(
    validateFixedWidthStructure(intraOverlap).some(
      (f) => f.code === 'CES-TXT-001' && f.location.includes('Cabecera')
    ),
    true
  );
});

