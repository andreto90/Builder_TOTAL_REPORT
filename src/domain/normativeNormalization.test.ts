import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConfiguredOutputFromInterpretation,
  createComplementarySourceDocFromInterpretation,
  createNormativeSourceDocFromInterpretation,
  type NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import {
  applyAcceptedComparisonProposals,
  compareDocumentInterpretations,
} from './documentComparison.ts';
import {
  canEditFieldProperty,
  confirmNormalizedField,
  groupFieldsBySection,
  inspectNormalizedOutputAudit,
  reorderNormalizedFields,
} from './normativeNormalization.ts';
import { generateDeterministicSampleRecords } from './sampleRecordGenerator.ts';
import { computeCanonicalOutputFingerprint } from './cryptoIntegrity.ts';
import { INITIAL_OUTPUT_TYPES, INITIAL_REGULATORY_FORMATS } from './seedData.ts';

function makeScenarioAInterpretation(
  overrides: Partial<NormativeAnnexInterpretation> = {}
): NormativeAnnexInterpretation {
  return {
    sourceFileName: 'Anexo_Tecnico_SFC_F412_Oficial.xlsx',
    sourceKind: 'excel',
    sourceSha256: `sha256:${'a'.repeat(64)}`,
    interpretationScenario: 'A_ANEXO_OFICIAL',
    summary: 'Anexo técnico oficial del Formato 412 de Cartera de Créditos (SFC Colombia).',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Externa 019 de 2026 — Anexo Técnico Formato 412',
      normativeReference: 'CE-019-2026',
      documentVersion: 'v2.0',
      publicationDate: '2026-09-15',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F412',
      formatName: 'Informe Mensual de Cartera de Créditos',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos', 'Compañías de Financiamiento'],
    },
    suggestedOutputConfig: {
      recommendedFamily: 'TXT',
      outputName: 'Formato 412 Cartera SFC',
      outputCode: 'SFC-F412-CARTERA',
      description: 'Archivo plano posicional de ancho fijo según circular SFC.',
      encoding: 'UTF-8',
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: false,
      includeControlTotals: true,
      includeFooter: true,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: true,
      hasFooterControlRecord: true,
      fileNamePattern: '{entidad}_F412_{periodo}_v{version}.txt',
    },
    suggestedSections: [
      {
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        name: 'Registro Tipo 01 - Encabezado de Entidad',
        description: 'Identificación de la entidad y fecha de corte',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.1',
      },
      {
        recordSection: 'Detalle',
        recordTypeCode: '02',
        name: 'Registro Tipo 02 - Operaciones de Cartera',
        description: 'Detalle por obligación crediticia',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.2',
      },
      {
        recordSection: 'Cierre / Totales',
        recordTypeCode: '99',
        name: 'Registro Tipo 99 - Totales de Control',
        description: 'Conteo y sumatoria de control',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.3',
      },
    ],
    suggestedFields: [
      {
        normativeOrder: 1,
        technicalName: 'tipo_reg_cab',
        label: 'Tipo Registro Cabecera',
        description: 'Constante 01 para registro de cabecera',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        dataType: 'Texto',
        length: 2,
        required: true,
        requiredSpecified: true,
        startPosition: 1,
        endPosition: 2,
        formatMask: '',
        allowedValues: ['01'],
        paddingChar: ' ',
        alignment: 'Izquierda',
        defaultValue: '01',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.1, fila 1',
        evidenceNote: 'Valor fijo 01 obligatorio',
        normativeProtected: true,
        normativeProtectionReason: 'Identificador posicional oficial de cabecera',
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 2,
        technicalName: 'fecha_corte',
        label: 'Fecha de Corte',
        description: 'Fecha de corte del reporte en formato YYYYMMDD',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        dataType: 'Fecha',
        length: 8,
        required: true,
        requiredSpecified: true,
        startPosition: 3,
        endPosition: 10,
        formatMask: 'YYYYMMDD',
        paddingChar: ' ',
        alignment: 'Izquierda',
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.1, fila 2',
        evidenceNote: 'Formato explícito YYYYMMDD',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 3,
        technicalName: 'codigo_entidad',
        label: 'Código de Entidad',
        description: 'Código asignado por la SFC',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Texto',
        length: 6,
        required: true,
        requiredSpecified: true,
        startPosition: 1,
        endPosition: 6,
        formatMask: '',
        paddingChar: ' ',
        alignment: 'Izquierda',
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.2, fila 1',
        evidenceNote: 'Código de 6 caracteres obligatorio',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 4,
        technicalName: 'tipo_cartera',
        label: 'Tipo de Cartera',
        description: 'Clasificación normativa de la cartera',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Catálogo',
        length: 2,
        required: true,
        requiredSpecified: true,
        startPosition: 7,
        endPosition: 8,
        formatMask: '',
        allowedValues: ['01', '02', '03', '04'],
        paddingChar: '0',
        alignment: 'Derecha',
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.2, fila 2',
        evidenceNote: 'Catálogo SFC de modalidades de cartera',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 5,
        technicalName: 'saldo_capital',
        label: 'Saldo de Capital',
        description: 'Saldo vigente del capital en pesos',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Decimal',
        length: 15,
        precision: 14,
        scale: 2,
        required: true,
        requiredSpecified: true,
        startPosition: 9,
        endPosition: 23,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.2, fila 3',
        evidenceNote: 'Numérico decimal 14,2 positivo',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 6,
        technicalName: 'observacion_operacion',
        label: 'Observación Operación',
        description: 'Observación complementaria mencionada sin longitud definida en anexo',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Texto',
        length: 0, // Intentionally undetermined in official annex -> MUST remain pending without invention!
        required: false,
        requiredSpecified: false,
        startPosition: 0,
        endPosition: 0,
        formatMask: '',
        paddingChar: ' ',
        alignment: 'Izquierda',
        defaultValue: '',
        evidenceLevel: 'Pendiente',
        documentLocation: 'Nota al pie 4',
        evidenceNote: 'Mencionado en nota al pie sin especificar longitud ni obligatoriedad.',
        pendingAttributes: ['length', 'required'],
        normativeProtected: false,
        sourceOrigin: 'Anexo oficial',
      },
      {
        normativeOrder: 7,
        technicalName: 'total_registros',
        label: 'Total Registros Detalle',
        description: 'Número total de registros tipo 02 reportados',
        recordSection: 'Cierre / Totales',
        recordTypeCode: '99',
        dataType: 'Entero',
        length: 8,
        required: true,
        requiredSpecified: true,
        startPosition: 1,
        endPosition: 8,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.3, fila 1',
        evidenceNote: 'Entero de 8 dígitos alineado a la derecha',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
    ],
    suggestedValidations: [
      {
        name: 'Saldo de capital positivo',
        layer: 'Datos del formato (DAQUE)',
        severity: 'Bloqueante',
        targetFieldTechnicalName: 'saldo_capital',
        conditionExpression: 'saldo_capital > 0',
        diagnosticMessage: 'El saldo de capital debe ser mayor que cero.',
        evidenceLevel: 'Explícito',
        documentLocation: 'Sección 4.1',
        evidenceNote: 'Regla obligatoria de consistencia financiera.',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
      {
        name: 'Dominio tipo de cartera',
        layer: 'Diseño y estructura',
        severity: 'Bloqueante',
        targetFieldTechnicalName: 'tipo_cartera',
        conditionExpression: 'tipo_cartera IN (01, 02, 03, 04)',
        diagnosticMessage: 'Código de tipo de cartera no permitido por la SFC.',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1.2, fila 2',
        evidenceNote: 'Catálogo normativo cerrado.',
        normativeProtected: true,
        sourceOrigin: 'Anexo oficial',
      },
    ],
    uninterpretedItems: [
      {
        aspect: 'observacion_operacion.length',
        category: 'Campos y longitudes',
        reason: 'El anexo oficial no declara la longitud del campo observacion_operacion.',
        recommendedAction: 'Solicitar aclaración oficial o revisar análisis regulatorio interno.',
      },
    ],
    ...overrides,
  };
}

function makeScenarioBInterpretation(): NormativeAnnexInterpretation {
  const base = makeScenarioAInterpretation();
  const fields = base.suggestedFields.map((f) => ({ ...f }));

  // 1) Length contradiction on codigo_entidad (official explicit 6 -> internal says 8)
  fields[2] = {
    ...fields[2],
    length: 8,
    endPosition: 8,
    sourceOrigin: 'En conflicto (Oficial vs. Interno)',
    evidenceLevel: 'Contradictorio',
    documentLocation: 'Análisis Interno Mary §2.1',
  };

  // 2) Order swap + type difference & requiredness contradiction on tipo_cartera
  fields[3] = {
    ...fields[3],
    normativeOrder: 5,
    dataType: 'Texto',
    required: false,
    sourceOrigin: 'En conflicto (Oficial vs. Interno)',
    documentLocation: 'Análisis Interno Mary §2.2',
  };

  // 3) Swapped order on saldo_capital + precision/scale change
  fields[4] = {
    ...fields[4],
    normativeOrder: 4,
    precision: 16,
    scale: 4,
    sourceOrigin: 'En conflicto (Oficial vs. Interno)',
    documentLocation: 'Análisis Interno Mary §2.3',
  };

  // 4) Complementary enrichment for pending field observacion_operacion (length=40, required=false)
  fields[5] = {
    ...fields[5],
    length: 40,
    required: false,
    requiredSpecified: true,
    pendingAttributes: [],
    description:
      'Observación operativa interna usada para reconciliación de créditos reestructurados en mesa de control.',
    evidenceLevel: 'Inferido',
    sourceOrigin: 'Análisis interno complementario',
    documentLocation: 'Análisis Interno Mary §3.4',
    evidenceNote: 'Aclaración aportada por el análisis interno complementario.',
  };

  // 5) Additional field only present in Scenario B
  fields.push({
    normativeOrder: 8,
    technicalName: 'codigo_sucursal_interna',
    label: 'Código Sucursal Interna',
    description: 'Campo de control sugerido en el análisis interno para conciliación',
    recordSection: 'Detalle',
    recordTypeCode: '02',
    dataType: 'Texto',
    length: 5,
    required: false,
    requiredSpecified: true,
    startPosition: 0,
    endPosition: 0,
    formatMask: '',
    paddingChar: ' ',
    alignment: 'Izquierda',
    defaultValue: '',
    evidenceLevel: 'Inferido',
    documentLocation: 'Análisis Interno Mary §4.1',
    evidenceNote: 'Campo sugerido únicamente en análisis interno complementario.',
    normativeProtected: false,
    sourceOrigin: 'Análisis interno complementario',
  });

  return {
    ...base,
    interpretationScenario: 'B_ANEXO_Y_ANALISIS_INTERNO',
    complementarySourceFileName: 'Analisis_Regulatorio_Interno_Mary_F412.docx',
    complementarySourceKind: 'word_docx',
    complementarySourceSha256: `sha256:${'b'.repeat(64)}`,
    suggestedFields: fields,
    suggestedValidations: [
      ...base.suggestedValidations,
      {
        name: 'Control interno de sucursal activa',
        layer: 'Datos del formato (DAQUE)',
        severity: 'Advertencia',
        targetFieldTechnicalName: 'codigo_sucursal_interna',
        conditionExpression: 'codigo_sucursal_interna != ""',
        diagnosticMessage: 'Se recomienda informar la sucursal interna de origen.',
        evidenceLevel: 'Inferido',
        documentLocation: 'Análisis Interno Mary §4.2',
        evidenceNote: 'Regla de control adicional sugerida por el área interna.',
        normativeProtected: false,
        sourceOrigin: 'Análisis interno complementario',
      },
    ],
    documentaryContradictions: [
      {
        elementType: 'Campo',
        elementKey: 'codigo_entidad',
        attribute: 'longitud',
        officialAnnexValue: '6',
        internalAnalysisValue: '8',
        officialLocation: 'Tabla 1.2, fila 1',
        internalLocation: 'Análisis Interno Mary §2.1',
        severity: 'Alta',
        resolutionGuidance: 'Prevalece longitud 6 del anexo oficial de la SFC.',
      },
    ],
  };
}

test('1 & 2. Extraction, normative order preservation, and multi-section grouping', () => {
  const interp = makeScenarioAInterpretation();
  const doc = createNormativeSourceDocFromInterpretation(interp);
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'Analista Normativo QA',
    normativeSourceDoc: doc,
  });

  assert.equal(doc.sourceRole, 'Anexo normativo oficial');
  assert.equal(applied.draft.fields.length, 7);
  assert.equal(applied.draft.sections?.length, 3);

  // Normative order preserved 1..7 strictly
  assert.deepEqual(
    applied.draft.fields.map((f) => f.normativeOrder),
    [1, 2, 3, 4, 5, 6, 7]
  );

  // Sections & record types extracted accurately
  const groups = groupFieldsBySection(applied.draft);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].section.recordSection, 'Cabecera');
  assert.equal(groups[0].section.recordTypeCode, '01');
  assert.equal(groups[0].fields.length, 2);
  assert.equal(groups[1].section.recordSection, 'Detalle');
  assert.equal(groups[1].section.recordTypeCode, '02');
  assert.equal(groups[1].fields.length, 4);
  assert.equal(groups[2].section.recordSection, 'Cierre / Totales');
  assert.equal(groups[2].section.recordTypeCode, '99');
  assert.equal(groups[2].fields.length, 1);

  // Fixed-width start/end positions computed accurately without inventing positions for pending length
  const fechaField = applied.draft.fields.find((f) => f.technicalName === 'fecha_corte')!;
  assert.equal(fechaField.startPosition, 3);
  assert.equal(fechaField.endPosition, 10);
  assert.equal(fechaField.formatMask, 'YYYYMMDD');

  const carteraField = applied.draft.fields.find((f) => f.technicalName === 'tipo_cartera')!;
  assert.deepEqual(carteraField.allowedValues, ['01', '02', '03', '04']);
  assert.equal(carteraField.protectionClass, 'Normativa protegida');
  assert.ok(carteraField.protectedAttributes?.includes('allowedValues'));
});

test('3. Lossless normalization: deterministic stable IDs, zero evidence loss, and pending attributes without fabricating values', () => {
  const interp = makeScenarioAInterpretation();
  const doc = createNormativeSourceDocFromInterpretation(interp);

  const run1 = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'QA',
    normativeSourceDoc: doc,
  });
  const run2 = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'QA',
    normativeSourceDoc: doc,
  });

  // Deterministic stable IDs for fields, sections and rules across repeated runs
  assert.deepEqual(
    run1.draft.fields.map((f) => f.id),
    run2.draft.fields.map((f) => f.id)
  );
  assert.deepEqual(
    run1.draft.validationRules.map((r) => r.id),
    run2.draft.validationRules.map((r) => r.id)
  );
  assert.deepEqual(
    run1.draft.sections?.map((s) => s.id),
    run2.draft.sections?.map((s) => s.id)
  );

  // Pending field keeps length=0 (NO invented regulatory length) and pending state
  const pendingField = run1.draft.fields.find(
    (f) => f.technicalName === 'observacion_operacion'
  )!;
  assert.equal(pendingField.length, 0);
  assert.equal(pendingField.startPosition, undefined);
  assert.equal(pendingField.endPosition, undefined);
  assert.equal(pendingField.evidenceLevel, 'Pendiente');
  assert.equal(pendingField.confirmationState, 'Pendiente de definición');
  assert.ok(pendingField.pendingAttributes?.includes('length'));
  assert.ok(pendingField.pendingAttributes?.includes('required'));

  // Audit verifies zero evidence loss & detects pending field cleanly
  const audit = inspectNormalizedOutputAudit(run1.draft);
  assert.equal(audit.evidenceLossItems.length, 0);
  assert.equal(audit.stableIdsVerified, true);
  assert.equal(audit.normativeOrderVerified, true);
  assert.equal(audit.fieldsWithPendingAttributes.length, 1);
  assert.equal(audit.readyForDiagrammer, true);
  assert.equal(audit.readyForDefinitiveConfirmation, false);
});

test('4 & 5. Deterministic sample record generation, validation of lengths/requiredness, assumptions, and strict non-regulatory isolation', () => {
  const interp = makeScenarioAInterpretation();
  const doc = createNormativeSourceDocFromInterpretation(interp);
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'QA',
    normativeSourceDoc: doc,
  });

  const sampleA1 = generateDeterministicSampleRecords({
    output: applied.draft,
    family: 'TXT',
    seed: '20261209',
    detailRowCount: 3,
  });
  const sampleA2 = generateDeterministicSampleRecords({
    output: applied.draft,
    family: 'TXT',
    seed: '20261209',
    detailRowCount: 3,
  });
  const sampleDifferentSeed = generateDeterministicSampleRecords({
    output: applied.draft,
    family: 'TXT',
    seed: '99999999',
    detailRowCount: 3,
  });

  // Strict non-regulatory artifact isolation
  assert.equal(sampleA1.artifactKind, 'DEMO_SAMPLE_RECORD');
  assert.equal(sampleA1.isRegulatoryDeliveryFile, false);
  assert.match(sampleA1.disclaimer, /No contiene datos reales/i);

  // 100% deterministic for identical seed
  assert.equal(sampleA1.serializedPreviewText, sampleA2.serializedPreviewText);
  assert.deepEqual(sampleA1.records, sampleA2.records);

  // Deterministic variation when seed changes
  assert.notEqual(
    sampleA1.serializedPreviewText,
    sampleDifferentSeed.serializedPreviewText
  );

  // Includes Cabecera (1) + Detalle (3) + Cierre (1) = 5 records
  assert.equal(sampleA1.records.length, 5);
  assert.equal(sampleA1.records[0].section, 'Cabecera');
  assert.equal(sampleA1.records[1].section, 'Detalle');
  assert.equal(sampleA1.records[4].section, 'Cierre / Totales');

  // Respects date mask YYYYMMDD, allowedValues ['01','02','03','04'], and exact fixed-width lengths
  assert.match(sampleA1.records[0].values.fecha_corte, /^\d{8}$/);
  assert.equal(sampleA1.records[0].values.tipo_reg_cab, '01');
  assert.equal(sampleA1.records[0].serializedLine.length, 2 + 8);
  assert.ok(['01', '02', '03', '04'].includes(sampleA1.records[1].values.tipo_cartera));
  assert.equal(sampleA1.records[1].formattedValues.codigo_entidad.length, 6);
  assert.equal(sampleA1.records[1].formattedValues.saldo_capital.length, 15);
  assert.equal(sampleA1.records[4].formattedValues.total_registros.length, 8);

  // Zero blocking validation errors; explicit assumption + warning logged for pending field
  assert.equal(sampleA1.validationSummary.allValid, true);
  assert.equal(sampleA1.validationSummary.blockingCount, 0);
  assert.ok(sampleA1.validationSummary.warningCount > 0);
  assert.ok(
    sampleA1.assumptions.some(
      (a) => a.fieldTechnicalName === 'observacion_operacion' && a.attribute === 'length'
    )
  );
});

test('6 & 7. Scenario A vs. Scenario B comparison, contradiction detection, independent provenance, and explicit user-accepted merge only', () => {
  const scenarioA = makeScenarioAInterpretation();
  const scenarioB = makeScenarioBInterpretation();

  const report = compareDocumentInterpretations({ scenarioA, scenarioB });

  // Independent provenance preserved for official vs. internal analysis
  assert.equal(report.officialSourceDoc.sourceRole, 'Anexo normativo oficial');
  assert.equal(
    report.complementarySourceDoc?.sourceRole,
    'Análisis regulatorio interno'
  );
  assert.notEqual(
    report.officialSourceDoc.sha256,
    report.complementarySourceDoc?.sha256
  );
  assert.equal(
    report.complementarySourceDoc?.complementaryOfDocId,
    report.officialSourceDoc.id
  );

  // Structural & semantic diffs detected across all required dimensions
  assert.equal(report.summaryCounts.fieldsInBoth, 7);
  assert.equal(report.summaryCounts.fieldsOnlyInOfficial, 0);
  assert.equal(report.summaryCounts.fieldsOnlyInComplemented, 1); // codigo_sucursal_interna
  assert.ok(report.summaryCounts.orderChanges >= 2);
  assert.ok(report.summaryCounts.typeDifferences >= 1);
  assert.ok(report.summaryCounts.lengthDifferences >= 2);
  assert.ok(report.summaryCounts.requirednessDifferences >= 1);
  assert.ok(report.summaryCounts.descriptionDifferences >= 1);
  assert.ok(report.summaryCounts.ruleDifferences >= 1);
  assert.ok(report.summaryCounts.additionalInterpretations >= 2);

  // Documentary contradictions detected explicitly
  assert.ok(report.summaryCounts.contradictions >= 3);
  assert.ok(
    report.contradictions.some(
      (c) => c.elementKey === 'codigo_entidad' && c.attribute === 'longitud'
    )
  );
  assert.ok(
    report.contradictions.some(
      (c) => c.elementKey === 'tipo_cartera' && c.attribute === 'tipo_dato'
    )
  );

  // Applying ZERO accepted proposals preserves Scenario A untouched (NO silent auto-merge)
  const noMerge = applyAcceptedComparisonProposals({
    scenarioA,
    scenarioB,
    comparison: report,
    acceptedProposalIds: [],
  });
  assert.equal(noMerge.appliedProposalCount, 0);
  assert.equal(noMerge.mergedInterpretation.suggestedFields.length, 7);
  assert.equal(
    noMerge.mergedInterpretation.suggestedFields.find(
      (f) => f.technicalName === 'observacion_operacion'
    )?.length,
    0
  );

  // Explicitly accepting ONLY length enrichment for pending field + extra validation
  const pendingLenProposal = report.selectableProposals.find(
    (p) => p.id === 'PROP-LEN-FILL-observacion_operacion'
  )!;
  const extraValProposal = report.selectableProposals.find(
    (p) => p.kind === 'add_validation_from_b'
  )!;
  assert.ok(pendingLenProposal);
  assert.ok(extraValProposal);

  const selectiveMerge = applyAcceptedComparisonProposals({
    scenarioA,
    scenarioB,
    comparison: report,
    acceptedProposalIds: [pendingLenProposal.id, extraValProposal.id],
  });

  assert.equal(selectiveMerge.appliedProposalCount, 2);
  // Pending field got enriched to 40
  assert.equal(
    selectiveMerge.mergedInterpretation.suggestedFields.find(
      (f) => f.technicalName === 'observacion_operacion'
    )?.length,
    40
  );
  // Contradictory field codigo_entidad STILL keeps official annex length 6!
  assert.equal(
    selectiveMerge.mergedInterpretation.suggestedFields.find(
      (f) => f.technicalName === 'codigo_entidad'
    )?.length,
    6
  );
  // Extra validation added with Inferido level & internal origin
  assert.equal(selectiveMerge.mergedInterpretation.suggestedValidations.length, 3);
  assert.equal(
    selectiveMerge.mergedInterpretation.suggestedValidations[2].sourceOrigin,
    'Análisis interno complementario'
  );
  // Complementary source doc builds cleanly from merged interpretation
  const compDoc = createComplementarySourceDocFromInterpretation(
    selectiveMerge.mergedInterpretation,
    report.officialSourceDoc.id
  );
  assert.ok(compDoc);
  assert.equal(compDoc?.sourceRole, 'Análisis regulatorio interno');
});

test('8. Retrocompatibility with ConfiguredOutput, canonical fingerprint determinism, and visual diagrammer contract operations', () => {
  const interp = makeScenarioAInterpretation();
  const doc = createNormativeSourceDocFromInterpretation(interp);
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'QA',
    normativeSourceDoc: doc,
  });

  const draft = applied.draft;

  // Canonical fingerprint works deterministically on extended ConfiguredOutput
  const fp1 = computeCanonicalOutputFingerprint(draft);
  const draftLater = { ...draft, updatedAt: '2027-01-01' };
  const fp2 = computeCanonicalOutputFingerprint(draftLater);
  assert.equal(fp1, fp2);
  assert.match(fp1, /^sha256:[0-9a-f]{64}$/);

  // Protected attribute editing check for diagrammer
  const protectedField = draft.fields.find((f) => f.technicalName === 'saldo_capital')!;
  const permLength = canEditFieldProperty(protectedField, 'length', true);
  assert.equal(permLength.editable, false);
  assert.equal(permLength.isNormativeProtected, true);

  const pendingField = draft.fields.find((f) => f.technicalName === 'observacion_operacion')!;
  const permPendingLength = canEditFieldProperty(pendingField, 'length', true);
  assert.equal(permPendingLength.editable, true);
  assert.equal(permPendingLength.requiresConfirmation, true);

  // Reordering blocked when enforceNormativeProtection=true on protected field
  const blockedReorder = reorderNormalizedFields({
    fields: draft.fields,
    fromIndex: 2, // codigo_entidad (protected)
    toIndex: 3,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(blockedReorder.allowed, false);

  // Reordering allowed for non-protected draft editing & recalculates positions
  const allowedReorder = reorderNormalizedFields({
    fields: draft.fields,
    fromIndex: 5, // observacion_operacion (non-protected)
    toIndex: 4,
    family: 'TXT',
    enforceNormativeProtection: true,
  });
  assert.equal(allowedReorder.allowed, true);
  assert.equal(allowedReorder.fields[4].technicalName, 'observacion_operacion');

  // Cannot confirm field while it still has pending attributes
  const cannotConfirm = confirmNormalizedField(draft, pendingField.id);
  assert.equal(cannotConfirm.confirmed, false);

  // Once pending attributes are resolved in draft, field can be explicitly confirmed
  const resolvedDraft = {
    ...draft,
    fields: draft.fields.map((f) =>
      f.id === pendingField.id
        ? { ...f, length: 40, required: false, pendingAttributes: [] }
        : f
    ),
  };
  const confirmed = confirmNormalizedField(resolvedDraft, pendingField.id);
  assert.equal(confirmed.confirmed, true);
  assert.equal(
    confirmed.updatedOutput.fields.find((f) => f.id === pendingField.id)?.confirmationState,
    'Confirmado'
  );
});
