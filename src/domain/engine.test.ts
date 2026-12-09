import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSourceStructureUpdateImpact,
  analyzeVersionImpact,
  auditCatalogImportEntries,
  computeOutputReadinessMatrix,
  evaluateAndFormatField,
  evaluateMultiSourceCombination,
  generateOutputArtifact,
  getCutoffDateForPeriod,
  inferSourceStructureFromSampleText,
  measureFieldLength,
  proposeFieldMappings,
  resolveDynamicFileName,
  resolveFormatAssociation,
  resolveSourceExecutionRows,
  validateFileNameAndPackage,
  validateFixedWidthStructure,
  filterRegulatoryFormats,
  validateAssociationContext,
  generateTotaliaFormatRecommendations,
  checkFormatDuplicateCandidates,
  evaluateFormatDependencies,
  evaluateFormatEditImpact,
  computeOrganismSummaries,
  buildAutoOutputCode,
  buildAutoTechnicalName,
  getSmartFieldDefaults,
  buildSmartStructureField,
  buildQuickOutputDefaults,
  recalculateStructureFieldsForFamily,
  NO_REGULATOR_LABEL,
  getOrganismsForJurisdiction,
  formatMatchesOrganism,
  getCompatibleTransmissionsForFormat,
  buildWizardAssociationRecords,
  areOutputsInSameLogicalFamily,
  resolveExactOutputForAssociation,
  validateVersionAdoptionInAssociation,
  findSimilarReusableOutputs,
  buildVariantInheritanceSpec,
  validateVariantNormativeProtection,
  validateVariantIntegrity,
  compareVariantWithBaseVersion,
  applyNewBaseToVariant,
  isRegulatoryConfiguredOutput,
} from './engine.ts';
import {
  AMERICAS_AND_EUROPE_COUNTRIES,
  resolveRegulatorsForCountry,
  searchCountryEntries,
  searchRegulatorOptions,
} from './jurisdictionsCatalog.ts';
import {
  type NormativeAnnexInterpretation,
  applyAcceptedNormativeDiffToRevision,
  buildConfiguredOutputFromInterpretation,
  compareInterpretationWithExistingOutput,
  createNormativeSourceDocFromInterpretation,
  mapEvidenceLevelToSupportState,
  resolveCanonicalCountry,
  validateAnnexUploadFile,
} from './annexInterpreterTypes.ts';
import {
  evaluateCatalogImportImpact,
  generateSample152RowsCatalogExcelBuffer,
  parseAndValidateDataBatchMatrix,
  parseCatalogMatrix,
  parseDelimitedMatrix,
  parseExcelArrayBuffer,
  parseStructureDefinitionMatrix,
} from './fileParser.ts';
import {
  ENTITY_TYPES_CATALOG,
  INITIAL_ASSOCIATIONS,
  INITIAL_CATALOG_SOURCE_FORMATS,
  INITIAL_CONFIGURED_OUTPUTS,
  INITIAL_DAQUE_PROFILES,
  INITIAL_DATA_CONTRACTS,
  INITIAL_DELIVERY_CHANNELS,
  INITIAL_EXECUTION_RUNS,
  INITIAL_OUTPUT_TYPES,
  INITIAL_RECEIVING_ORGANISMS,
  INITIAL_REGULATORY_FORMATS,
  INITIAL_TRANSMISSION_TYPES,
} from './seedData.ts';
import type { ConfiguredOutput, DataContract, DataContractField, StructureField, TransmissionType } from './types.ts';

test('CSV generation reproduces exact PDF reference row: 31-10-2026;000123;Ana Pérez;1234,50 when 2026-10 batch is selected', () => {
  const csvOutput = {
    ...INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!,
    selectedSourceExecutionId: 'EXEC-CARTERA-202610-01',
  };
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-CSV-01')!;
  const contract = INITIAL_DATA_CONTRACTS[0];

  const result = generateOutputArtifact({
    output: csvOutput,
    outputType: csvType,
    contract,
    context: {
      entidad: 'Entidad DEMO',
      formato: 'DEMO-A',
      periodo: '2026-10',
      version: '1.4',
    },
  });

  assert.equal(result.isRealExecutableGeneration, true);
  assert.equal(result.findings.length, 0);
  const lines = result.content.split('\n');
  assert.equal(lines[0], '31-10-2026;000123;Ana Pérez;1234,50');
});

test('Selecting 2026-12 never mutates 2026-11 batch dates and blocks conformity with CES-DAT-000', () => {
  assert.equal(getCutoffDateForPeriod('2026-10'), '2026-10-31');
  assert.equal(getCutoffDateForPeriod('2026-11'), '2026-11-30');
  assert.equal(getCutoffDateForPeriod('2026-12'), '2026-12-31');

  const csvOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-CSV-01')!;
  const contract = INITIAL_DATA_CONTRACTS[0];

  // 1. In 2026-11, LOTE-TR-202611-OFICIAL-V2 (EXEC-CARTERA-202611-02) is compatible and active
  const novResult = generateOutputArtifact({
    output: csvOutput,
    outputType: csvType,
    contract,
    context: {
      entidad: 'Entidad DEMO',
      formato: 'DEMO-A',
      periodo: '2026-11',
      version: '1.4',
    },
  });
  assert.equal(novResult.findings.length, 0);
  const novLines = novResult.content.split('\n');
  assert.equal(novLines[0].startsWith('30-11-2026;000123;Ana Pérez;1234,50'), true);

  // 2. When changing global period to 2026-12, LOTE-TR-202611-OFICIAL-V2 is NOT compatible:
  const decResolution = resolveSourceExecutionRows({
    contract,
    periodo: '2026-12',
    entidad: 'Entidad DEMO',
    selectedSourceExecutionId: csvOutput.selectedSourceExecutionId,
    sourceCatalogEntryId: csvOutput.sourceCatalogEntryId,
  });

  assert.equal(decResolution.hasDataBatch, false);
  assert.equal(decResolution.rows.length, 0);
  assert.equal(Boolean(decResolution.incompatiblePinnedBatch), true);
  assert.equal(
    decResolution.incompatiblePinnedBatch!.executionCode,
    'LOTE-TR-202611-OFICIAL-V2'
  );
  // Original batch cutoffPeriod and cutoffDate MUST remain 2026-11 and 2026-11-30 (never rewritten to 2026-12-31)
  assert.equal(decResolution.incompatiblePinnedBatch!.cutoffPeriod, '2026-11');
  assert.equal(decResolution.incompatiblePinnedBatch!.cutoffDate, '2026-11-30');
  assert.equal(decResolution.incompatiblePinnedBatch!.rows[0].fecha_corte, '2026-11-30');

  // 3. Attempting to generate output in 2026-12 emits blocking finding CES-DAT-000
  const decResult = generateOutputArtifact({
    output: csvOutput,
    outputType: csvType,
    contract,
    context: {
      entidad: 'Entidad DEMO',
      formato: 'DEMO-A',
      periodo: '2026-12',
      version: '1.4',
    },
  });
  assert.equal(
    decResult.findings.some((f) => f.code === 'CES-DAT-000' && f.severity === 'Bloqueante'),
    true
  );
  assert.equal(decResult.readinessMatrix.overallBlockingCount > 0, true);
  assert.equal(decResult.readinessMatrix.downloadAvailabilityStatus.canDownload, false);
});

test('Multiple batches in 2026-11 and different entities are resolved without overwriting explicit selection', () => {
  const contract = INITIAL_DATA_CONTRACTS[0];

  // Entidad DEMO in 2026-11 has 2 compatible batches (PRELIMINAR-V1 and OFICIAL-V2)
  const prelimRes = resolveSourceExecutionRows({
    contract,
    periodo: '2026-11',
    entidad: 'Entidad DEMO',
    selectedSourceExecutionId: 'EXEC-CARTERA-202611-01',
    sourceCatalogEntryId: 'CAT-CO-SUPERSOL-CARTERA',
  });
  assert.equal(prelimRes.hasDataBatch, true);
  assert.equal(prelimRes.compatibleBatches.length, 2);
  assert.equal(prelimRes.resolvedBatch?.executionCode, 'LOTE-TR-202611-PRELIMINAR-V1');
  assert.equal(prelimRes.rows.length, 3);

  // Banco Supervisado CO in 2026-11 has its own batch (EXEC-CARTERA-BANCOCO-202611-01)
  const bancoCoRes = resolveSourceExecutionRows({
    contract,
    periodo: '2026-11',
    entidad: 'Banco Supervisado CO',
    selectedSourceExecutionId: undefined,
    sourceCatalogEntryId: 'CAT-CO-SUPERSOL-CARTERA',
  });
  assert.equal(bancoCoRes.hasDataBatch, true);
  assert.equal(bancoCoRes.compatibleBatches.length, 1);
  assert.equal(bancoCoRes.resolvedBatch?.executionCode, 'LOTE-TR-202611-BANCOCO-V1');
});

test('Mandatory catalog corrections for Peru (440, 620, 640) and Colombia DIAN (410, empty code Exógena) are exact', () => {
  const pe440 = INITIAL_CATALOG_SOURCE_FORMATS.find((e) => e.id === 'CAT-PE-440')!;
  assert.equal(pe440.country, 'Perú');
  assert.equal(pe440.internalNumberPeru, '440');
  assert.equal(pe440.formatCode, '440');
  assert.equal(pe440.reportName, 'Reporte Crediticio de Deudores');
  assert.equal(pe440.annexOrFormLabelPeru, 'Anexo 6');
  assert.equal(pe440.periodicity.toUpperCase(), 'MENSUAL');

  const pe640 = INITIAL_CATALOG_SOURCE_FORMATS.find((e) => e.id === 'CAT-PE-640')!;
  assert.equal(pe640.country, 'Perú');
  assert.equal(pe640.internalNumberPeru, '640');
  assert.equal(pe640.formatCode, '640');
  assert.equal(pe640.reportName, 'Balance de Comprobación de Saldos');
  assert.equal(pe640.annexOrFormLabelPeru, 'Forma F');
  assert.equal(pe640.periodicity.toUpperCase(), 'MENSUAL');

  const pe620 = INITIAL_CATALOG_SOURCE_FORMATS.find((e) => e.id === 'CAT-PE-620')!;
  assert.equal(pe620.country, 'Perú');
  assert.equal(pe620.internalNumberPeru, '620');
  assert.equal(pe620.formatCode, '620');
  assert.equal(pe620.reportName, 'Estado de Situación Financiera');
  assert.equal(pe620.annexOrFormLabelPeru, 'Forma A');
  assert.equal(pe620.periodicity.toUpperCase(), 'MENSUAL');

  const coDian410 = INITIAL_CATALOG_SOURCE_FORMATS.find((e) => e.id === 'CAT-CO-DIAN-410')!;
  assert.equal(coDian410.country, 'Colombia');
  assert.equal(coDian410.regulatorOrOrganism, 'DIAN');
  assert.equal(coDian410.formatCode, '410');
  assert.equal(coDian410.reportName, 'DECLARACION IMPUESTO GMF - SEMANAL');
  assert.equal(coDian410.periodicity, 'SEMANAL');

  const coVacio = INITIAL_CATALOG_SOURCE_FORMATS.find((e) => e.id === 'CAT-CO-VACIO-01')!;
  assert.equal(coVacio.country, 'Colombia');
  assert.equal(coVacio.regulatorOrOrganism, 'DIAN');
  assert.equal(coVacio.formatCode, '');
  assert.equal(coVacio.reportName, 'INFORMACION EXOGENA');
  assert.equal(coVacio.periodicity, 'ANUAL');
});

test('152-row Excel catalog import handles Row 1 title + Row 2 headers and reconciles without losing duplicate or empty codes', () => {
  const buf = generateSample152RowsCatalogExcelBuffer(INITIAL_CATALOG_SOURCE_FORMATS);
  const parsedExcel = parseExcelArrayBuffer(buf);

  assert.equal(parsedExcel.sheets.length, 1);
  // Row 1 is title, Row 2 (index 1) is detected as header
  assert.equal(parsedExcel.detectedHeaderRowIndex, 1);

  const catalogResult = parseCatalogMatrix(
    parsedExcel.sheets[0].rows,
    parsedExcel.detectedHeaderRowIndex,
    'Colombia',
    'Listado_de_Formatos_152.xlsx'
  );

  assert.equal(catalogResult.totalRowsRead, 152);
  assert.equal(catalogResult.entries.length, 152);
  assert.equal(catalogResult.rejectedRows.length, 0);

  // Verify empty code DIAN INFORMACION EXOGENA is preserved
  assert.equal(
    catalogResult.entries.some(
      (e) => e.regulatorOrOrganism === 'DIAN' && e.formatCode === '' && e.reportName === 'INFORMACION EXOGENA'
    ),
    true
  );

  // Verify reconciliation against existing catalog preserves linkedDataContractId
  const impact = evaluateCatalogImportImpact(
    INITIAL_CATALOG_SOURCE_FORMATS,
    catalogResult.entries
  );
  assert.equal(impact.mergedCatalog.length >= 152, true);
  const merged19 = impact.mergedCatalog.find(
    (e) => e.regulatorOrOrganism === 'Supersolidaria' && e.formatCode === '19'
  );
  assert.equal(merged19?.linkedDataContractId, 'DC-CARTERA-01');
});

test('Structure import creates field definitions with 0 data rows, and batch load validates & preserves leading zeros', () => {
  const structCsv = [
    'nombre_campo;etiqueta_funcional;tipo_dato;longitud;precision;escala;obligatorio;seccion;formato',
    'codigo_oficina;Código Oficina;Texto;6;;;SI;Detalle;',
    'saldo_capital;Saldo Capital;Decimal;18;18;2;SI;Detalle;',
  ].join('\n');

  const structMatrix = parseDelimitedMatrix(structCsv, ';');
  const parsedStruct = parseStructureDefinitionMatrix(structMatrix, 0);
  assert.equal(parsedStruct.fields.length, 2);
  assert.equal(parsedStruct.rejectedRows.length, 0);
  assert.equal(parsedStruct.fields[0].name, 'codigo_oficina');
  assert.equal(parsedStruct.fields[0].dataType, 'Texto');
  assert.equal(parsedStruct.fields[0].nullable, false);

  // Validate a data batch against these fields
  const batchCsv = [
    'codigo_oficina;saldo_capital',
    '000123;1450,75',
    '000987;NO_ES_NUMERO',
  ].join('\n');
  const batchMatrix = parseDelimitedMatrix(batchCsv, ';');
  const validatedBatch = parseAndValidateDataBatchMatrix(
    batchMatrix,
    0,
    parsedStruct.fields,
    '2026-11-30'
  );

  assert.equal(validatedBatch.totalRowsRead, 2);
  assert.equal(validatedBatch.acceptedRows.length, 1);
  assert.equal(validatedBatch.rejectedRows.length, 1);
  // Leading zeros MUST be preserved as string "000123"
  assert.equal(validatedBatch.acceptedRows[0].codigo_oficina, '000123');
  assert.equal(validatedBatch.acceptedRows[0].saldo_capital, 1450.75);
});

test('UTF-8 multibyte measurement and overflow block without silent truncation', () => {
  assert.equal(measureFieldLength('Ana Pérez Ñ', 'Caracteres'), 11);
  assert.equal(measureFieldLength('Ana Pérez Ñ', 'Bytes'), 13);

  const csvOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const nameField = csvOutput.fields.find((f) => f.technicalName === 'nombre')!;

  const longRow = {
    nombre: 'Corporación Financiera Internacional de Inversiones',
    apellido_1: 'Latinoamericanas S.A.S.',
  };

  const res = evaluateAndFormatField(
    nameField,
    longRow,
    0,
    { entidad: 'Entidad DEMO', formato: 'DEMO-A', periodo: '2026-10', version: '1.4' },
    ',',
    false
  );

  // Must NOT truncate silently and must emit CES-STR-005 blocking finding
  assert.equal(res.formatted.length > 50, true);
  assert.equal(res.findings.some((f) => f.code === 'CES-STR-005' && f.severity === 'Bloqueante'), true);
});

test('proposeFieldMappings only assigns high-confidence matches and never guesses unrelated columns', () => {
  const contract = INITIAL_DATA_CONTRACTS[0];
  const sampleFields: StructureField[] = [
    {
      ...INITIAL_CONFIGURED_OUTPUTS[1].fields[0],
      id: 'F-1',
      technicalName: 'nro_obligacion',
      label: 'Número de Obligación',
      dataType: 'Texto',
      mapping: {
        transformationKind: 'Directo',
        sourceContractId: contract.id,
        sourceField: '',
        expression: '',
        isParameterizedPoint: false,
        emptyTreatment: 'Error bloqueante',
        mappingStatus: 'Sin asignar',
      },
    },
    {
      ...INITIAL_CONFIGURED_OUTPUTS[1].fields[0],
      id: 'F-2',
      technicalName: 'nit',
      label: 'NIT del Deudor (no existe en DC-CARTERA-01)',
      dataType: 'Texto',
      mapping: {
        transformationKind: 'Directo',
        sourceContractId: contract.id,
        sourceField: '',
        expression: '',
        isParameterizedPoint: false,
        emptyTreatment: 'Error bloqueante',
        mappingStatus: 'Sin asignar',
      },
    },
  ];

  const res = proposeFieldMappings(sampleFields, contract.fields, contract.id, false);
  assert.equal(res.matchedCount, 1);
  assert.equal(res.unmatchedCount, 1);
  assert.equal(res.updatedFields[0].mapping.sourceField, 'id_obligacion');
  assert.equal(
    res.updatedFields[0].mapping.mappingStatus,
    'Propuesta automática (Requiere confirmación)'
  );
  // Unmatched field MUST remain unassigned (''), never falling back to id_obligacion!
  assert.equal(res.updatedFields[1].mapping.sourceField, '');
  assert.equal(res.updatedFields[1].mapping.mappingStatus, 'Sin asignar');
});

test('Custom validationRules in Step 4 are evaluated and emit findings when violated', () => {
  const csvOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-CSV-01')!;
  const contract = INITIAL_DATA_CONTRACTS[0];

  const outputWithStrictRule = {
    ...csvOutput,
    validationRules: [
      ...csvOutput.validationRules,
      {
        id: 'VR-CUSTOM-TEST',
        code: 'USR-VAL-99',
        name: 'Saldo mínimo superior a 5000',
        layer: 'Representación y archivo' as const,
        targetFieldOrRole: 'saldo',
        conditionExpression: 'saldo >= 5000',
        severity: 'Bloqueante' as const,
        isNormativeProtected: false,
        owner: 'Política de salida y entrega' as const,
        diagnosticMessage: 'El saldo debe ser mayor o igual a 5000.',
        enabled: true,
      },
    ],
  };

  const result = generateOutputArtifact({
    output: outputWithStrictRule,
    outputType: csvType,
    contract,
    context: { entidad: 'Entidad DEMO', formato: 'DEMO-A', periodo: '2026-11', version: '1.4' },
  });

  // Row 1 has saldo = 1234.50, which violates saldo >= 5000
  assert.equal(result.findings.some((f) => f.code === 'USR-VAL-99' && f.severity === 'Bloqueante'), true);
});

test('Package validator detects duplicate filenames in packageMembers', () => {
  const csvOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const dupOutput = {
    ...csvOutput,
    composition: {
      ...csvOutput.composition,
      packageMembers: [
        ...csvOutput.composition.packageMembers,
        {
          id: 'PM-DUP-1',
          role: 'Control / Resumen' as const,
          cardinality: '0..1 (Opcional)' as const,
          outputDefinitionId: csvOutput.id,
          outputVersion: csvOutput.version,
          fileNamePattern: '{entidad}_RESUMEN.txt',
          includeInRegulatoryDelivery: true,
          allowRoleMappingOverride: true,
        },
        {
          id: 'PM-DUP-2',
          role: 'Anexo' as const,
          cardinality: '0..1 (Opcional)' as const,
          outputDefinitionId: csvOutput.id,
          outputVersion: csvOutput.version,
          fileNamePattern: '{entidad}_RESUMEN.txt',
          includeInRegulatoryDelivery: true,
          allowRoleMappingOverride: true,
        },
      ],
    },
  };

  const pkgFindings = validateFileNameAndPackage(dupOutput, {
    entidad: 'Entidad DEMO',
    formato: 'DEMO-A',
    periodo: '2026-11',
    version: '1.4',
  });
  assert.equal(pkgFindings.some((f) => f.code === 'CES-PKG-005'), true);
});

test('Readiness matrix distinguishes AVRO non-binary validation from physical CSV generation', () => {
  const avroType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-AVRO-01')!;
  const matrix = computeOutputReadinessMatrix({
    outputType: avroType,
    findings: [],
  });

  assert.equal(
    matrix.artifactGenerationStatus.state,
    'No generado (solo validación de estructura/esquema)'
  );
  assert.equal(matrix.downloadAvailabilityStatus.canDownload, false);
  assert.equal(
    matrix.deliveryReadinessStatus.state,
    'Validación superada (Sin generador binario en esta versión)'
  );
});

test('Fixed-width TXT position validator detects overlapping positions', () => {
  const txtOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-TXT-POSICIONAL')!;
  const cleanFindings = validateFixedWidthStructure(txtOutput.fields);
  assert.equal(cleanFindings.length, 0);

  // Introduce an overlap between field 1 (1..8) and field 2 (start at 6 instead of 9)
  const overlappingFields = txtOutput.fields.map((f, idx) =>
    idx === 1 ? { ...f, startPosition: 6 } : f
  );
  const overlapFindings = validateFixedWidthStructure(overlappingFields);
  assert.equal(overlapFindings.some((f) => f.code === 'CES-TXT-001'), true);
});

test('Association resolver enforces single-match and blocks on overlapping validity ranges', () => {
  const resUnique = resolveFormatAssociation({
    associations: INITIAL_ASSOCIATIONS,
    formatId: 'FMT-DEMO-01',
    transmissionTypeId: 'TX-ORDINARIO',
    modality: 'Inicial',
    environment: 'QA',
    cutoffPeriod: '2026-11',
  });
  assert.equal(resUnique.status, 'Coincidencia única');
  assert.equal(resUnique.resolvedAssociation?.code, 'DEMO-ASO-01');

  // Add an overlapping active association for the exact same context
  const duplicateAssoc = {
    ...INITIAL_ASSOCIATIONS[0],
    id: 'ASO-CONFLICT',
    code: 'DEMO-ASO-CONFLICT',
    configuredOutputVersion: '3.1',
  };
  const resAmbiguous = resolveFormatAssociation({
    associations: [...INITIAL_ASSOCIATIONS, duplicateAssoc],
    formatId: 'FMT-DEMO-01',
    transmissionTypeId: 'TX-ORDINARIO',
    modality: 'Inicial',
    environment: 'QA',
    cutoffPeriod: '2026-11',
  });
  assert.equal(resAmbiguous.status, 'Bloqueo: Ambigüedad por solapamiento');
});

test('Shared output with different Format DAQUE profiles enforces format-specific data rules', () => {
  const csvOutput = {
    ...INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!,
    selectedSourceExecutionId: 'EXEC-ZERO-SALDO',
  };
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-CSV-01')!;
  const baseContract = INITIAL_DATA_CONTRACTS[0];
  const contractWithZeroSaldo = {
    ...baseContract,
    executionBatches: [
      {
        id: 'EXEC-ZERO-SALDO',
        executionCode: 'LOTE-ZERO-SALDO',
        cutoffPeriod: '2026-11',
        cutoffDate: '2026-11-30',
        entityScope: 'Entidad DEMO',
        sourceCatalogEntryId: csvOutput.sourceCatalogEntryId,
        originKind: 'Carga de lote de fuente cliente' as const,
        createdAt: '2026-11-30 10:00',
        recordCount: 1,
        validationStatus: 'Validado y conforme' as const,
        rows: [{ ...baseContract.demoRows[0], fecha_corte: '2026-11-30', saldo: 0 }],
      },
    ],
  };

  const daqueDemo01 = INITIAL_DAQUE_PROFILES.find((d) => d.id === 'DAQUE-PROF-01')!;
  const daqueDemo02 = INITIAL_DAQUE_PROFILES.find((d) => d.id === 'DAQUE-PROF-02')!;

  const runDemo01 = generateOutputArtifact({
    output: csvOutput,
    outputType: csvType,
    contract: contractWithZeroSaldo,
    daqueProfile: daqueDemo01,
    context: { entidad: 'Entidad DEMO', formato: 'DEMO-01', periodo: '2026-11', version: '1.4' },
  });
  assert.equal(
    runDemo01.findings.some((f) => f.layer === 'Datos del formato (DAQUE)'),
    false
  );

  const runDemo02 = generateOutputArtifact({
    output: csvOutput,
    outputType: csvType,
    contract: contractWithZeroSaldo,
    daqueProfile: daqueDemo02,
    context: { entidad: 'Entidad DEMO', formato: 'DEMO-02', periodo: '2026-11', version: '1.4' },
  });
  assert.equal(
    runDemo02.findings.some((f) => f.code === 'DAQ-R08' && f.severity === 'Bloqueante'),
    true
  );
});

test('Dynamic file name resolution replaces context variables and appends extension', () => {
  const name = resolveDynamicFileName(
    'saldos_{entidad}_{formato}_{periodo}_v{version}',
    { entidad: 'BANCODEMO', formato: 'DEMO-01', periodo: '2026-11', version: '1.4' },
    'csv'
  );
  assert.equal(name, 'saldos_BANCODEMO_DEMO-01_2026-11_v1_4.csv');
});

test('Version impact analyzer identifies consumer formats and structural changes', () => {
  const avroOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-AVRO-CARTERA')!;
  const modifiedOutput = {
    ...avroOutput,
    fields: avroOutput.fields.map((f) =>
      f.technicalName === 'saldo' ? { ...f, precision: 20, length: 20 } : f
    ),
  };

  const impact = analyzeVersionImpact({
    output: modifiedOutput,
    previousFields: avroOutput.fields,
    associations: INITIAL_ASSOCIATIONS,
    formats: INITIAL_REGULATORY_FORMATS,
  });

  assert.equal(impact.affectedAssociations.length, 3);
  assert.equal(impact.affectedFormats.length, 3);
  assert.equal(impact.structuralChanges.length > 0, true);
});

test('Sample structure inference preserves leading zeros as Texto, warns on ambiguous dates/numbers, and never deduces mandatory', () => {
  const sampleCsv = [
    'codigo_oficina;id_obligacion;fecha_operacion;valor_avaluo',
    '000123;99812;04/05/2026;1.234,50',
    '000456;99813;06/07/2026;2.500,00',
  ].join('\n');

  const inferred = inferSourceStructureFromSampleText({
    rawText: sampleCsv,
    delimiter: 'Auto',
    headerRowIndex: 1,
  });

  assert.equal(inferred.detectedDelimiter, ';');
  assert.equal(inferred.inferredFields.length, 4);

  const codOficina = inferred.inferredFields.find((f) => f.name === 'codigo_oficina')!;
  // Must stay Texto to preserve "000123"!
  assert.equal(codOficina.dataType, 'Texto');
  assert.equal(Boolean(codOficina.formatWarning), true);

  const fechaOp = inferred.inferredFields.find((f) => f.name === 'fecha_operacion')!;
  assert.equal(fechaOp.dataType, 'Fecha');
  assert.equal(Boolean(fechaOp.formatWarning), true);

  const valorAval = inferred.inferredFields.find((f) => f.name === 'valor_avaluo')!;
  assert.equal(valorAval.dataType, 'Decimal');
  assert.equal(Boolean(valorAval.formatWarning), true);

  // Even though 100% of sample rows have values, nullable must remain true and propertyOrigin must be Inferida de muestra
  for (const field of inferred.inferredFields) {
    assert.equal(field.nullable, true);
    assert.equal(field.propertyOrigin, 'Inferida de muestra (Requiere confirmación)');
  }
});

test('Multi-source evaluation distinguishes separate sections from explicit joins and blocks implicit joins', () => {
  const primary = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CARTERA-01')!;
  const evalRes = evaluateMultiSourceCombination({
    primaryContract: primary,
    allContracts: INITIAL_DATA_CONTRACTS,
    periodo: '2026-11',
    entidad: 'Entidad DEMO',
    attachedSources: [
      {
        alias: 'FUENTE_PRINCIPAL',
        label: 'Cartera Primaria',
        originRoute: 'Formato generado por TÓTAL REPORT®',
        dataContractId: 'DC-CARTERA-01',
        sourceCatalogEntryId: 'CAT-CO-301',
        targetSection: 'Detalle',
      },
      {
        alias: 'FUENTE_ENCABEZADO',
        label: 'Parámetros Cabecera',
        originRoute: 'Fuente proporcionada por el cliente',
        dataContractId: 'DC-CLI-ENCABEZADO-01',
        targetSection: 'Cabecera',
        combinationRule: {
          joinWithAlias: 'FUENTE_PRINCIPAL',
          relationType: 'Sin unión (Secciones separadas)',
          leftKeyField: '',
          rightKeyField: '',
        },
      },
      {
        alias: 'FUENTE_GARANTIAS_SIN_LLAVE',
        label: 'Garantías sin llave',
        originRoute: 'Fuente proporcionada por el cliente',
        dataContractId: 'DC-CLI-GARANTIAS-01',
        targetSection: 'Detalle',
        combinationRule: {
          joinWithAlias: 'FUENTE_PRINCIPAL',
          relationType: '1:1 Exacta por clave única',
          leftKeyField: '',
          rightKeyField: '',
        },
      },
      {
        alias: 'FUENTE_GARANTIAS_EXPLICITA',
        label: 'Garantías con llave explícita',
        originRoute: 'Fuente proporcionada por el cliente',
        dataContractId: 'DC-CLI-GARANTIAS-01',
        targetSection: 'Detalle',
        combinationRule: {
          joinWithAlias: 'FUENTE_PRINCIPAL',
          relationType: '1:1 Exacta por clave única',
          leftKeyField: 'id_obligacion',
          rightKeyField: 'id_obligacion',
        },
      },
    ],
  });

  const headerEval = evalRes.sourceEvaluations.find((e) => e.alias === 'FUENTE_ENCABEZADO')!;
  assert.equal(headerEval.status, 'Secciones independientes (Sin cruce de filas)');
  assert.equal(headerEval.resultingRowCount, 4);

  const missingKeyEval = evalRes.sourceEvaluations.find((e) => e.alias === 'FUENTE_GARANTIAS_SIN_LLAVE')!;
  assert.equal(missingKeyEval.status, 'Bloqueo de cruce');

  const explicitJoinEval = evalRes.sourceEvaluations.find((e) => e.alias === 'FUENTE_GARANTIAS_EXPLICITA')!;
  // Primary has 4 rows (000123, 000124, 000125, 000126). Secondary has 3 rows (000123, 000124, 000125) -> 3 matched, 1 orphan
  assert.equal(explicitJoinEval.matchedPrimaryCount, 3);
  assert.equal(explicitJoinEval.orphanPrimaryCount, 1);
  assert.equal(explicitJoinEval.resultingRowCount, 4);
});

test('analyzeSourceStructureUpdateImpact flags fields whose source column disappeared or changed type', () => {
  const csvOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const baseContract = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CARTERA-01')!;

  // Remove 'saldo' column from updated contract
  const updatedContract = {
    ...baseContract,
    version: 'v4.0',
    fields: baseContract.fields.filter((f) => f.name !== 'saldo'),
  };

  const impact = analyzeSourceStructureUpdateImpact({
    fields: csvOutput.fields,
    updatedContract,
  });

  assert.equal(impact.impactedCount, 1);
  assert.equal(impact.impactedDetails[0].technicalName, 'importe');
  const importeField = impact.updatedFields.find((f) => f.technicalName === 'importe')!;
  assert.equal(importeField.mapping.mappingStatus, 'Requiere revisión por cambio en fuente');
});

test('Catalog audit handles duplicate code 410 across Colombia DIAN and Peru SBS and detects Excel anomalies', () => {
  const audit = auditCatalogImportEntries(INITIAL_CATALOG_SOURCE_FORMATS);

  // Code 410 exists in both Colombia DIAN and Peru SBS without collision
  const group410 = audit.sharedCodeGroups.find((g) => g.formatCode === '410');
  assert.equal(Boolean(group410), true);
  assert.equal(group410!.entries.length, 2);

  // Anomalies detected for MENSUAL in code, EXÓGENA in periodicity, and empty code
  assert.equal(audit.anomalies.length >= 3, true);
  assert.equal(audit.withStructureCount >= 4, true);
  assert.equal(audit.pendingStructureCount >= 5, true);
});

test('Structure-only source without data batch for the period is distinguished from source with execution batch', () => {
  const structOnlyContract = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CO-DIAN-1001')!;
  const resolved = resolveSourceExecutionRows({
    contract: structOnlyContract,
    periodo: '2026-11',
  });
  assert.equal(resolved.hasDataBatch, false);
  assert.equal(resolved.rows.length, 0);
});

test('Customer source end-to-end: parsing raw data, structure recognition, leading zeros preservation, field mapping and physical CSV artifact generation', () => {
  const rawCustomerCSV = [
    'fecha_corte;id_credito;nit_cliente;saldo_capital;tipo_moneda',
    '2026-11-30;000123;900123456;12500000.50;COP',
    '2026-11-30;000124;800987654;450000.00;COP',
  ].join('\n');

  // 1. Structure inference and file parsing
  const inferred = inferSourceStructureFromSampleText({ rawText: rawCustomerCSV });
  assert.equal(inferred.inferredFields.length, 5);
  assert.equal(inferred.inferredFields.some((f) => f.name === 'id_credito'), true);

  // 2. Parse batch and ensure leading zeros are preserved as exact strings
  const matrix = parseDelimitedMatrix(rawCustomerCSV, ';');
  const batchResult = parseAndValidateDataBatchMatrix(
    matrix,
    0,
    inferred.inferredFields,
    '2026-11-30'
  );

  assert.equal(batchResult.acceptedRows.length, 2);
  assert.equal(batchResult.rejectedRows.length, 0);
  assert.equal(batchResult.acceptedRows[0]['id_credito'], '000123'); // zero preserved!
  assert.equal(batchResult.acceptedRows[1]['id_credito'], '000124');

  // 3. Assemble customer DataContract with execution batch
  const customerContract = {
    id: 'DC-CLIENTE-TEST-01',
    code: 'FUENTE-CLIENTE-CARTERA',
    name: 'Extracción Core Cartera Cliente',
    sourceSystem: 'Fuente Externa Registrada por el Cliente' as const,
    originRoute: 'Fuente proporcionada por el cliente' as const,
    version: 'v1.0',
    status: 'Activo' as const,
    granularity: 'Por obligación',
    primaryKey: ['id_credito'],
    snapshotId: 'SNAP-CLI-TEST',
    demoRows: batchResult.acceptedRows,
    fields: inferred.inferredFields,
    executionBatches: [
      {
        id: 'BATCH-CLI-2026-11',
        contractId: 'DC-CLIENTE-TEST-01',
        executionCode: 'EXEC-CLI-202611-01',
        cutoffPeriod: '2026-11',
        cutoffDate: '2026-11-30',
        entityScope: 'Cooperativa Financiera de Antioquia',
        rows: batchResult.acceptedRows,
        recordCount: batchResult.acceptedRows.length,
        originKind: 'Carga de lote de fuente cliente' as const,
        createdAt: '2026-11-30T10:00:00Z',
        validationStatus: 'Validado y conforme' as const,
        provenanceNote: 'Carga real desde archivo CSV de cliente',
      },
    ],
  };

  // 4. Map output fields to customer source columns
  const outputType = INITIAL_OUTPUT_TYPES.find((t) => t.id === 'TYPE-CSV-01')!;
  const testOutput: ConfiguredOutput = {
    ...INITIAL_CONFIGURED_OUTPUTS[0],
    id: 'OUT-TEST-CLIENTE',
    dataContractId: customerContract.id,
    sourceCatalogEntryId: undefined,
    selectedSourceExecutionId: undefined,
    attachedSources: [],
    validationRules: [],
    composition: {
      ...INITIAL_CONFIGURED_OUTPUTS[0].composition,
      includeHeader: true,
      delimiter: ';' as const,
    },
    fields: [
      {
        ...INITIAL_CONFIGURED_OUTPUTS[0].fields[0],
        id: 'FLD-1',
        technicalName: 'corte',
        label: 'Fecha Corte',
        recordSection: 'Detalle',
        dataType: 'Fecha' as const,
        formatMask: 'yyyy-MM-dd',
        length: 10,
        required: true,
        order: 1,
        mapping: {
          ...INITIAL_CONFIGURED_OUTPUTS[0].fields[0].mapping,
          sourceField: 'fecha_corte',
          sourceContractId: customerContract.id,
          transformationKind: 'Directo' as const,
          mappingStatus: 'Confirmado por usuario' as const,
        },
      },
      {
        ...INITIAL_CONFIGURED_OUTPUTS[0].fields[1],
        id: 'FLD-2',
        technicalName: 'obligacion',
        label: 'Obligación',
        recordSection: 'Detalle',
        dataType: 'Texto' as const,
        length: 12,
        required: true,
        order: 2,
        mapping: {
          ...INITIAL_CONFIGURED_OUTPUTS[0].fields[1].mapping,
          sourceField: 'id_credito',
          sourceContractId: customerContract.id,
          transformationKind: 'Directo' as const,
          mappingStatus: 'Confirmado por usuario' as const,
        },
      },
      {
        ...INITIAL_CONFIGURED_OUTPUTS[0].fields[3],
        id: 'FLD-3',
        technicalName: 'saldo',
        label: 'Saldo Capital',
        recordSection: 'Detalle',
        dataType: 'Decimal' as const,
        length: 18,
        required: true,
        order: 3,
        mapping: {
          ...INITIAL_CONFIGURED_OUTPUTS[0].fields[3].mapping,
          sourceField: 'saldo_capital',
          sourceContractId: customerContract.id,
          transformationKind: 'Directo' as const,
          mappingStatus: 'Confirmado por usuario' as const,
        },
      },
    ],
  };

  // 5. Generate physical CSV artifact from customer source batch
  const genResult = generateOutputArtifact({
    output: testOutput,
    outputType,
    contract: customerContract,
    allContracts: [customerContract],
    context: {
      entidad: 'Cooperativa Financiera de Antioquia',
      formato: 'CLI_OUT',
      periodo: '2026-11',
      version: '1',
      consecutivo: '01',
    },
    entidad: 'Cooperativa Financiera de Antioquia',
  });

  assert.equal(genResult.isRealExecutableGeneration, true);
  assert.equal(genResult.rowsProcessed, 2);
  assert.equal(genResult.readinessMatrix.downloadAvailabilityStatus.canDownload, true);
  const lines = genResult.content.trim().split(/\r?\n/);
  assert.equal(lines.length, 3); // header + 2 rows
  assert.equal(lines[0], 'corte;obligacion;saldo');
  assert.equal(lines[1].includes('000123'), true); // Leading zero fully preserved in generated artifact!
  assert.equal(lines[2].includes('000124'), true);
});

test('Step 6 physical download is blocked when no compatible data batch exists (CES-DAT-000) and enabled when compatible batch is present', () => {
  const output = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const outputType = INITIAL_OUTPUT_TYPES.find((t) => t.id === output.outputTypeId)!;
  const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === output.dataContractId)!;
  const daqueProfile = INITIAL_DAQUE_PROFILES[0];

  // Period 2026-12 has NO compatible batch
  const resultWithoutBatch = generateOutputArtifact({
    output,
    outputType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    daqueProfile,
    context: {
      entidad: 'Entidad DEMO',
      formato: output.code,
      periodo: '2026-12',
      version: output.version,
      consecutivo: '01',
    },
    entidad: 'Entidad DEMO',
  });

  assert.equal(resultWithoutBatch.isRealExecutableGeneration, false);
  assert.equal(resultWithoutBatch.readinessMatrix.downloadAvailabilityStatus.canDownload, false);
  assert.equal(resultWithoutBatch.findings.some((f) => f.code === 'CES-DAT-000'), true);

  // Period 2026-11 HAS a compatible batch
  const resultWithBatch = generateOutputArtifact({
    output,
    outputType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    daqueProfile,
    context: {
      entidad: 'Entidad DEMO',
      formato: output.code,
      periodo: '2026-11',
      version: output.version,
      consecutivo: '01',
    },
    entidad: 'Entidad DEMO',
  });

  assert.equal(resultWithBatch.isRealExecutableGeneration, true);
  assert.equal(resultWithBatch.readinessMatrix.downloadAvailabilityStatus.canDownload, true);
  assert.equal(resultWithBatch.findings.some((f) => f.code === 'CES-DAT-000'), false);
});

test('Period 2026-12 has 7 structure-available reports but 0 compatible batches, and returning to 2026-11 restores batch without mutating dates', () => {
  // Check available system reports for 2026-12
  const reportsWithStructure = INITIAL_CATALOG_SOURCE_FORMATS.filter((entry) => {
    if (!entry.linkedDataContractId) return false;
    const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === entry.linkedDataContractId);
    return Boolean(contract && contract.fields.length > 0);
  });
  assert.equal(reportsWithStructure.length, 7);

  // When evaluated for 2026-12: all 7 indicate hasDataBatch = false
  const batches202612 = reportsWithStructure.map((entry) => {
    const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === entry.linkedDataContractId)!;
    return resolveSourceExecutionRows({
      contract,
      periodo: '2026-12',
      entidad: 'Entidad DEMO',
      sourceCatalogEntryId: entry.id,
    });
  });
  const readyCount202612 = batches202612.filter((b) => b.hasDataBatch && b.rows.length > 0).length;
  assert.equal(readyCount202612, 0); // 0 with data! Not declared ready for generation!

  // When evaluated for 2026-11: primary reports have compatible batches
  const batches202611 = reportsWithStructure.map((entry) => {
    const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === entry.linkedDataContractId)!;
    return resolveSourceExecutionRows({
      contract,
      periodo: '2026-11',
      entidad: 'Entidad DEMO',
      sourceCatalogEntryId: entry.id,
    });
  });
  const readyCount202611 = batches202611.filter((b) => b.hasDataBatch && b.rows.length > 0).length;
  assert.equal(readyCount202611 > 0, true);

  // Dates in the original contract batches are NEVER mutated by checking different periods
  const primaryContract = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CARTERA-01')!;
  const batch11 = (primaryContract.executionBatches || []).find((b) => b.cutoffPeriod === '2026-11')!;
  assert.equal(batch11.cutoffDate, '2026-11-30');
  assert.equal(batch11.cutoffPeriod, '2026-11');
});

test('Step 6 preview classification accurately differentiates missing batch from empty dataset policy from real physical content', () => {
  const output = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const outputType = INITIAL_OUTPUT_TYPES.find((t) => t.id === output.outputTypeId)!;
  const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === output.dataContractId)!;

  // Case A: Missing batch for 2026-12 -> CES-DAT-000 emitted, isRealExecutableGeneration = false
  const missingBatchResult = generateOutputArtifact({
    output,
    outputType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: { entidad: 'Entidad DEMO', formato: output.code, periodo: '2026-12', version: output.version },
    entidad: 'Entidad DEMO',
  });
  assert.equal(missingBatchResult.isRealExecutableGeneration, false);
  assert.equal(missingBatchResult.findings.some((f) => f.code === 'CES-DAT-000'), true);

  // Case B: Compatible batch for 2026-11 -> real executable generation with rows processed
  const compatibleBatchResult = generateOutputArtifact({
    output,
    outputType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: { entidad: 'Entidad DEMO', formato: output.code, periodo: '2026-11', version: output.version },
    entidad: 'Entidad DEMO',
  });
  assert.equal(compatibleBatchResult.isRealExecutableGeneration, true);
  assert.equal(compatibleBatchResult.rowsProcessed > 0, true);
});

test('TOTALiA mapping proposal preserves leading zero "000123" as text and never maps identifier to person name', () => {
  const outputFields: StructureField[] = [
    {
      ...INITIAL_CONFIGURED_OUTPUTS[0].fields[1],
      id: 'FLD-ID',
      technicalName: 'numero_obligacion',
      label: 'Número de Obligación',
      dataType: 'Texto',
      length: 12,
      mapping: {
        ...INITIAL_CONFIGURED_OUTPUTS[0].fields[1].mapping,
        sourceField: '',
        mappingStatus: 'Sin asignar',
      },
    },
    {
      ...INITIAL_CONFIGURED_OUTPUTS[0].fields[2],
      id: 'FLD-NOM',
      technicalName: 'nombre_titular',
      label: 'Nombre o Razón Social',
      dataType: 'Texto',
      length: 50,
      mapping: {
        ...INITIAL_CONFIGURED_OUTPUTS[0].fields[2].mapping,
        sourceField: '',
        mappingStatus: 'Sin asignar',
      },
    },
  ];

  const contractFields: DataContractField[] = [
    {
      name: 'id_obligacion',
      label: 'Número de Obligación o Crédito',
      dataType: 'Texto',
      length: 12,
      nullable: false,
      lineage: 'Core.Obligaciones.Id',
      sampleValues: ['000123', '000124', '000125'],
    },
    {
      name: 'nombre_deudor',
      label: 'Nombre Completo del Cliente',
      dataType: 'Texto',
      length: 50,
      nullable: false,
      lineage: 'Core.Clientes.Nombre',
      sampleValues: ['Ana María Pérez', 'Carlos Gómez'],
    },
  ];

  const proposals = proposeFieldMappings(outputFields, contractFields, 'CTR-TEST', true);

  const idProposal = proposals.proposals.find((p) => p.technicalName === 'numero_obligacion')!;
  const nomProposal = proposals.proposals.find((p) => p.technicalName === 'nombre_titular')!;

  // id_obligacion maps to numero_obligacion, NEVER to nombre_deudor
  assert.equal(idProposal.proposedSource, 'id_obligacion');
  // nombre_deudor maps to nombre_titular, NEVER to id_obligacion
  assert.equal(nomProposal.proposedSource, 'nombre_deudor');
});

test('Structure design can be drafted and saved even with zero data batches for the period', () => {
  const output = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const outputType = INITIAL_OUTPUT_TYPES.find((t) => t.id === output.outputTypeId)!;
  const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === output.dataContractId)!;

  // Evaluate output for 2026-12 (which has 0 data batches)
  const result = generateOutputArtifact({
    output,
    outputType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: { entidad: 'Entidad DEMO', formato: output.code, periodo: '2026-12', version: output.version },
    entidad: 'Entidad DEMO',
  });

  // Structural checks: fields, names, lengths are valid
  const structuralBlockers = result.findings.filter(
    (f) =>
      f.severity === 'Bloqueante' &&
      f.layer !== 'Datos del formato (DAQUE)' &&
      f.code !== 'CES-DAT-000'
  );
  assert.equal(structuralBlockers.length, 0);

  // In absence of data batch, 0 rows processed and CES-DAT-000 is emitted
  assert.equal(result.rowsProcessed, 0);
  assert.equal(result.findings.some((f) => f.code === 'CES-DAT-000'), true);

  // Physical download is blocked until batch is loaded
  assert.equal(result.readinessMatrix.downloadAvailabilityStatus.canDownload, false);
});

test('filterRegulatoryFormats filters correctly by country, entity type, and classification', () => {
  // Test country filtering
  const colombiaOnly = filterRegulatoryFormats(INITIAL_REGULATORY_FORMATS, { country: 'Colombia' });
  assert.equal(colombiaOnly.filtered.every((f) => f.country === 'Colombia'), true);
  assert.equal(colombiaOnly.filtered.length > 5, true);

  const peruOnly = filterRegulatoryFormats(INITIAL_REGULATORY_FORMATS, { country: 'Perú' });
  assert.equal(peruOnly.filtered.every((f) => f.country === 'Perú'), true);
  assert.equal(peruOnly.filtered.length >= 6, true);

  // Test entity type filtering: Establecimientos Bancarios in Colombia
  const bankFormats = filterRegulatoryFormats(INITIAL_REGULATORY_FORMATS, {
    country: 'Colombia',
    entityType: 'Establecimientos Bancarios',
    classificationStatus: 'Clasificado y validado',
  });
  // SFC format 239 applies to banks
  assert.equal(bankFormats.filtered.some((f) => f.code === '239'), true);
  // Unclassified format without entity type is excluded from strict bank list
  assert.equal(bankFormats.filtered.some((f) => f.id === 'FMT-CO-VACIO-01'), false);

  // Test classification filter
  const pendingOnly = filterRegulatoryFormats(INITIAL_REGULATORY_FORMATS, {
    classificationStatus: 'Pendiente de clasificación',
  });
  assert.equal(pendingOnly.filtered.every((f) => f.classificationStatus === 'Pendiente de clasificación'), true);
  assert.equal(pendingOnly.filtered.some((f) => f.id === 'FMT-CO-VACIO-01'), true);
  assert.equal(pendingOnly.filtered.some((f) => f.id === 'FMT-PE-715-PENDIENTE'), true);

  // Test text search matching Peru Nro Interno 410 or DIAN 410
  const search410 = filterRegulatoryFormats(INITIAL_REGULATORY_FORMATS, { searchQuery: '410' });
  assert.equal(search410.filtered.some((f) => f.id === 'FMT-PE-410'), true);
  assert.equal(search410.filtered.some((f) => f.id === 'FMT-CO-DIAN-410'), true);
});

test('validateAssociationContext blocks activation on unclassified formats and checks compatibility', () => {
  const unclassifiedFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-CO-VACIO-01')!;
  const csvOutput = INITIAL_CONFIGURED_OUTPUTS[0];
  const trn = INITIAL_TRANSMISSION_TYPES[0]; // TX-ORDINARIO (CSV, TXT)
  const outType = INITIAL_OUTPUT_TYPES[0]; // TYPE-CSV-01 (CSV)

  // 1. Trying to save as 'Activa' with unclassified format MUST be blocked
  const resBlockUnclassified = validateAssociationContext({
    format: unclassifiedFormat,
    configuredOutput: csvOutput,
    outputType: outType,
    transmissionType: trn,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedEnvironment: 'QA',
    proposedModality: 'Inicial',
  });
  assert.equal(resBlockUnclassified.canActivate, false);
  assert.equal(resBlockUnclassified.blockers.some((b) => b.includes('pendiente de clasificación')), true);

  // 2. Saving as 'Borrador' on unclassified format is allowed with warning
  const resDraftUnclassified = validateAssociationContext({
    format: unclassifiedFormat,
    configuredOutput: csvOutput,
    outputType: outType,
    transmissionType: trn,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Borrador',
    proposedEnvironment: 'QA',
    proposedModality: 'Inicial',
  });
  assert.equal(resDraftUnclassified.isValid, true);
  assert.equal(resDraftUnclassified.warnings.some((w) => w.includes('pendiente de clasificación')), true);

  // 3. Technical family incompatibility: TXT-only transmission with XBRL output
  const classifiedFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-CO-SFC-239')!;
  const xbrlType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'XBRL')!;
  const txtOnlyTransmission: TransmissionType = {
    id: 'TX-TXT-ONLY',
    code: 'TX-TXT-01',
    name: 'Transmisión Plano TXT',
    modality: 'Envío ordinario / Inicial',
    description: 'Canal exclusivo para archivos de texto plano',
    compatibleFamilies: ['TXT'],
    requiresAntecedentRef: false,
  };
  const resFamilyMismatch = validateAssociationContext({
    format: classifiedFormat,
    configuredOutput: csvOutput,
    outputType: xbrlType,
    transmissionType: txtOnlyTransmission,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Borrador',
    proposedEnvironment: 'QA',
    proposedModality: 'Inicial',
  });
  assert.equal(resFamilyMismatch.isValid, false);
  assert.equal(resFamilyMismatch.blockers.some((b) => b.includes('Incompatibilidad técnica')), true);
});

test('generateTotaliaFormatRecommendations provides context-aware guidance for destination formats', () => {
  const formatSfc = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-CO-SFC-239')!;
  const recommendation = generateTotaliaFormatRecommendations({
    format: formatSfc,
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
    outputTypes: INITIAL_OUTPUT_TYPES,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    entityType: 'Establecimientos Bancarios',
  });

  assert.equal(typeof recommendation.suggestedAction, 'string');
  assert.equal(recommendation.explanation.length > 10, true);
  assert.equal(recommendation.requirementsSummary.length > 0, true);
});

test('computeOrganismSummaries aggregates formats per receiving organism (SFC, DIAN, Fogafín, UIAF, SBS Perú) without inflating by versions', () => {
  const coSummaries = computeOrganismSummaries({
    organisms: INITIAL_RECEIVING_ORGANISMS,
    formats: INITIAL_REGULATORY_FORMATS,
    associations: INITIAL_ASSOCIATIONS,
    countryFilter: 'Colombia',
  });

  const sfc = coSummaries.find((s) => s.organism.code === 'SFC')!;
  const dian = coSummaries.find((s) => s.organism.code === 'DIAN')!;
  const fogafin = coSummaries.find((s) => s.organism.code === 'FOGAFIN')!;
  const uiaf = coSummaries.find((s) => s.organism.code === 'UIAF')!;

  assert.equal(Boolean(sfc && sfc.totalFormats >= 3), true);
  assert.equal(Boolean(dian && dian.totalFormats >= 4), true);
  assert.equal(Boolean(fogafin && fogafin.totalFormats >= 1), true);
  assert.equal(Boolean(uiaf && uiaf.totalFormats >= 2), true);

  // Verify UIAF ROS format distinguishes issuingOrganism (SFC) from receiving regulator (UIAF)
  const rosFormat = uiaf.formats.find((f) => f.id === 'FMT-CO-UIAF-ROS')!;
  assert.equal(rosFormat.regulator, 'UIAF - Unidad de Información y Análisis Financiero');
  assert.equal(rosFormat.issuingOrganism, 'SFC - Superintendencia Financiera de Colombia');
  assert.equal(rosFormat.reportingModality, 'Por evento');

  const peSummaries = computeOrganismSummaries({
    organisms: INITIAL_RECEIVING_ORGANISMS,
    formats: INITIAL_REGULATORY_FORMATS,
    associations: INITIAL_ASSOCIATIONS,
    countryFilter: 'Perú',
  });
  const sbs = peSummaries.find((s) => s.organism.code === 'SBS-PE')!;
  assert.equal(Boolean(sbs && sbs.totalFormats >= 6), true);
});

test('checkFormatDuplicateCandidates blocks exact duplicates within same organism and warns on shared codes across organisms', () => {
  // 1. Exact duplicate in Colombia DIAN 1001 -> Bloqueante
  const exactDup = checkFormatDuplicateCandidates(INITIAL_REGULATORY_FORMATS, {
    jurisdiction: 'Colombia',
    regulator: 'DIAN',
    code: '1001',
    name: 'Pagos o abonos en cuenta',
  });
  assert.equal(exactDup.hasExactDuplicate, true);

  // 2. Shared code 410 for a different regulator -> Advertencia, not Bloqueante
  const sharedCode = checkFormatDuplicateCandidates(INITIAL_REGULATORY_FORMATS, {
    jurisdiction: 'Colombia',
    regulator: 'Fogafín - Fondo de Garantías de Instituciones Financieras',
    code: '410',
    internalCode: 'FMT-CO-FOGAFIN-410-NEW',
    name: 'Reporte Especial Fogafín',
  });
  assert.equal(sharedCode.hasExactDuplicate, false);
  assert.equal(sharedCode.hasWarningCandidates, true);

  // 3. Format without official numeric code (identified by name/annex) is allowed with unique internalCode
  const noCodeFmt = checkFormatDuplicateCandidates(INITIAL_REGULATORY_FORMATS, {
    jurisdiction: 'Colombia',
    regulator: 'Fogafín - Fondo de Garantías de Instituciones Financieras',
    code: '',
    internalCode: 'FMT-CO-FOGAFIN-RESERVAS',
    name: 'Anexo de Reservas de Liquidez Garantizada',
  });
  assert.equal(noCodeFmt.hasExactDuplicate, false);
});

test('evaluateFormatDependencies blocks physical deletion when associations/runs exist and allows deletion on clean format', () => {
  // 1. Format with associations and runs (FMT-DEMO-01) CANNOT be deleted
  const fmtWithDeps = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-DEMO-01')!;
  const depCheck1 = evaluateFormatDependencies({
    format: fmtWithDeps,
    associations: INITIAL_ASSOCIATIONS,
    executionRuns: INITIAL_EXECUTION_RUNS,
  });
  assert.equal(depCheck1.canDelete, false);
  assert.equal(depCheck1.recommendedAction, 'Desactivar formato');
  assert.equal(depCheck1.linkedAssociations.length > 0, true);

  // 2. Clean format without associations, runs, or multiple versions CAN be deleted
  const fmtClean = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-CO-FOGAFIN-FDI')!;
  const depCheck2 = evaluateFormatDependencies({
    format: fmtClean,
    associations: INITIAL_ASSOCIATIONS,
    executionRuns: INITIAL_EXECUTION_RUNS,
  });
  assert.equal(depCheck2.canDelete, true);
  assert.equal(depCheck2.recommendedAction, 'Eliminar formato');
});

test('evaluateFormatEditImpact distinguishes descriptive correction from specification/applicability change', () => {
  const orig = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-DEMO-01')!;

  // 1. Descriptive edit only (description/obligation text)
  const descEdited = {
    ...orig,
    description: 'Descripción actualizada para mayor claridad documental.',
  };
  const descImpact = evaluateFormatEditImpact({
    original: orig,
    updated: descEdited,
    associations: INITIAL_ASSOCIATIONS,
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
  });
  assert.equal(descImpact.changeClassification, 'Corrección descriptiva');
  assert.equal(descImpact.requiresNewVersion, false);

  // 2. Specification / validity / applicability change
  const structEdited = {
    ...orig,
    normativeVersion: 'v2027.1',
    periodicity: 'Trimestral',
  };
  const structImpact = evaluateFormatEditImpact({
    original: orig,
    updated: structEdited,
    associations: INITIAL_ASSOCIATIONS,
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
  });
  assert.equal(
    structImpact.changeClassification,
    'Cambio de especificación, vigencia o aplicabilidad'
  );
  assert.equal(structImpact.requiresNewVersion, true);
  assert.equal(structImpact.impactedAssociations.length > 0, true);
  assert.equal(structImpact.impactedOutputs.length > 0, true);
});

test('validateAssociationContext blocks activating operational associations on inactive or future-validity formats', () => {
  const futureFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-PE-510-FUTURO')!;
  const csvOutput = INITIAL_CONFIGURED_OUTPUTS[0];
  const trn = INITIAL_TRANSMISSION_TYPES[0];
  const outType = INITIAL_OUTPUT_TYPES[0];

  // Future validity format cannot be activated as 'Activa'
  const resFutureActive = validateAssociationContext({
    format: futureFormat,
    configuredOutput: csvOutput,
    outputType: outType,
    transmissionType: trn,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedEnvironment: 'QA',
    proposedModality: 'Inicial',
  });
  assert.equal(resFutureActive.canActivate, false);
  assert.equal(resFutureActive.blockers.some((b) => b.includes('Vigencia futura')), true);

  // Inactive format cannot be activated as 'Activa'
  const inactiveFormat = { ...INITIAL_REGULATORY_FORMATS[0], lifecycleStatus: 'Inactivo' as const };
  const resInactive = validateAssociationContext({
    format: inactiveFormat,
    configuredOutput: csvOutput,
    outputType: outType,
    transmissionType: trn,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedEnvironment: 'QA',
    proposedModality: 'Inicial',
  });
  assert.equal(resInactive.canActivate, false);
  assert.equal(resInactive.blockers.some((b) => b.includes('Formato desactivado')), true);
});

test('buildAutoOutputCode and buildAutoTechnicalName generate clean collision-free identifiers', () => {
  const code1 = buildAutoOutputCode('Reporte Mensual de Cartera y Garantías', []);
  assert.equal(code1, 'SAL-REPORTE-MENSUAL-CA');

  const code2 = buildAutoOutputCode('Reporte Mensual de Cartera y Garantías', [code1]);
  assert.equal(code2, `${code1}-02`);

  const tech1 = buildAutoTechnicalName('Número de Obligación / Crédito', []);
  assert.equal(tech1, 'numero_de_obligacion_credito');

  const tech2 = buildAutoTechnicalName('Número de Obligación / Crédito', [tech1]);
  assert.equal(tech2, 'numero_de_obligacion_credito_2');

  const numericStart = buildAutoTechnicalName('1er Saldo Capital', []);
  assert.equal(numericStart, 'campo_1er_saldo_capital');
});

test('buildSmartStructureField auto-fills technical defaults and sequential TXT startPosition', () => {
  const existing = [
    buildSmartStructureField({
      label: 'Fecha de Corte',
      dataType: 'Fecha',
      family: 'TXT',
      existingFields: [],
      sourceContractId: 'DC-CARTERA-01',
    }),
  ];
  assert.equal(existing[0].technicalName, 'fecha_de_corte');
  assert.equal(existing[0].length, 10);
  assert.equal(existing[0].formatMask, 'dd-MM-yyyy');
  assert.equal(existing[0].startPosition, 1);

  const second = buildSmartStructureField({
    label: 'Saldo Capital',
    dataType: 'Decimal',
    family: 'TXT',
    existingFields: existing,
    sourceContractId: 'DC-CARTERA-01',
  });
  assert.equal(second.technicalName, 'saldo_capital');
  assert.equal(second.length, 18);
  assert.equal(second.precision, 18);
  assert.equal(second.scale, 2);
  assert.equal(second.alignment, 'Derecha');
  assert.equal(second.paddingChar, '0');
  assert.equal(second.startPosition, 11);
  assert.equal(second.mapping.mappingStatus, 'Sin asignar');
});

test('buildQuickOutputDefaults populates complete valid draft from minimal inputs while supporting overrides', () => {
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
  const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT')!;

  const quickCsv = buildQuickOutputDefaults({
    name: 'Anexo Liquidez Diaria',
    outputType: csvType,
    existingCodes: ['SAL-ANEXO-LIQUIDEZ-DIA'],
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  assert.equal(quickCsv.code, 'SAL-ANEXO-LIQUIDEZ-DIA-02');
  assert.equal(quickCsv.status, 'Borrador');
  assert.equal(quickCsv.version, '1.0');
  assert.equal(quickCsv.composition.delimiter, ';');
  assert.equal(quickCsv.composition.decimalSeparator, ',');
  assert.equal(quickCsv.composition.extension, 'csv');
  assert.equal(quickCsv.fields.length, 1);

  const quickTxtFive = buildQuickOutputDefaults({
    name: 'Plano Operaciones',
    outputType: txtType,
    starterMode: 'five',
    overrideCode: 'CUSTOM-TXT-99',
    overrideVersion: '2.0',
    regulator: 'DIAN',
    jurisdiction: 'Colombia',
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  assert.equal(quickTxtFive.code, 'CUSTOM-TXT-99');
  assert.equal(quickTxtFive.version, '2.0');
  assert.equal(quickTxtFive.regulator, 'DIAN');
  assert.equal(quickTxtFive.composition.delimiter, 'Ancho fijo');
  assert.equal(quickTxtFive.composition.includeFooter, true);
  assert.equal(quickTxtFive.fields.length, 5);
  assert.equal(quickTxtFive.fields[4].startPosition, 83);
  assert.equal(getSmartFieldDefaults('Entero', 'CSV').paddingChar, 'Ninguno');
});

test('recalculateStructureFieldsForFamily and buildQuickOutputDefaults preserve custom modal fields and TXT positions', () => {
  const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT')!;
  const f1 = buildSmartStructureField({
    label: 'Código Entidad',
    dataType: 'Texto',
    family: 'CSV',
    existingFields: [],
    sourceContractId: 'DC-CARTERA-01',
    customLength: 8,
  });
  const f2 = buildSmartStructureField({
    label: 'Saldo Mora',
    dataType: 'Decimal',
    family: 'CSV',
    existingFields: [f1],
    sourceContractId: 'DC-CARTERA-01',
    customLength: 14,
  });

  const normalizedTxt = recalculateStructureFieldsForFamily([f2, f1], 'TXT');
  assert.equal(normalizedTxt[0].order, 1);
  assert.equal(normalizedTxt[0].technicalName, 'saldo_mora');
  assert.equal(normalizedTxt[0].startPosition, 1);
  assert.equal(normalizedTxt[0].paddingChar, '0');
  assert.equal(normalizedTxt[1].order, 2);
  assert.equal(normalizedTxt[1].startPosition, 15);
  assert.equal(normalizedTxt[1].paddingChar, ' ');

  const draftFromModal = buildQuickOutputDefaults({
    name: 'Informe Mora Trimestral',
    outputType: txtType,
    customFields: [f1, f2],
    regulator: 'SFC / Ente Supervisor',
    jurisdiction: 'Colombia',
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  assert.equal(draftFromModal.fields.length, 2);
  assert.equal(draftFromModal.fields[0].startPosition, 1);
  assert.equal(draftFromModal.fields[1].startPosition, 9);
  assert.equal(draftFromModal.fields[1].paddingChar, '0');
});

test('getOrganismsForJurisdiction filters receiving organisms per country and includes all on Multirregulador', () => {
  const coOrgs = getOrganismsForJurisdiction(INITIAL_RECEIVING_ORGANISMS, 'Colombia');
  const peOrgs = getOrganismsForJurisdiction(INITIAL_RECEIVING_ORGANISMS, 'Perú');
  const multiOrgs = getOrganismsForJurisdiction(INITIAL_RECEIVING_ORGANISMS, 'Multirregulador');

  assert.equal(coOrgs.length, 7);
  assert.equal(coOrgs.every((o) => o.country === 'Colombia'), true);
  assert.equal(coOrgs.some((o) => o.shortName === 'DIAN'), true);

  assert.equal(peOrgs.length, 2);
  assert.equal(peOrgs.every((o) => o.country === 'Perú'), true);
  assert.equal(peOrgs.some((o) => o.shortName === 'SBS Perú'), true);

  assert.equal(multiOrgs.length, INITIAL_RECEIVING_ORGANISMS.length);
});

test('formatMatchesOrganism resolves full names, short names, and custom no-regulator outputs cleanly', () => {
  const sfcFmt = INITIAL_REGULATORY_FORMATS.find((f) => f.regulator.includes('Superintendencia Financiera'))!;
  const dianFmt = INITIAL_REGULATORY_FORMATS.find((f) => f.regulator === 'DIAN')!;
  const sbsFmt = INITIAL_REGULATORY_FORMATS.find((f) => f.regulator === 'SBS Perú')!;

  assert.equal(formatMatchesOrganism(sfcFmt, 'SFC - Superintendencia Financiera de Colombia', INITIAL_RECEIVING_ORGANISMS), true);
  assert.equal(formatMatchesOrganism(sfcFmt, 'SFC', INITIAL_RECEIVING_ORGANISMS), true);
  assert.equal(formatMatchesOrganism(dianFmt, 'SFC', INITIAL_RECEIVING_ORGANISMS), false);
  assert.equal(formatMatchesOrganism(dianFmt, 'DIAN', INITIAL_RECEIVING_ORGANISMS), true);
  assert.equal(formatMatchesOrganism(sbsFmt, 'SBS Perú', INITIAL_RECEIVING_ORGANISMS), true);
  assert.equal(formatMatchesOrganism(dianFmt, NO_REGULATOR_LABEL, INITIAL_RECEIVING_ORGANISMS), true);
});

test('buildWizardAssociationRecords supports custom outputs (0 formats), multiple formats, and respects canActivate rules', () => {
  const xmlType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'XML')!;
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;

  const customOut = buildQuickOutputDefaults({
    name: 'Extracto Gerencial Interno',
    outputType: csvType,
    regulator: NO_REGULATOR_LABEL,
    jurisdiction: 'Colombia',
    responsibleUser: 'Implementador técnico / regulatorio',
  });
  assert.equal(customOut.regulator, NO_REGULATOR_LABEL);

  const emptyAssoc = buildWizardAssociationRecords({
    selections: [],
    configuredOutput: customOut,
    outputType: csvType,
    formats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    existingAssociations: INITIAL_ASSOCIATIONS,
    entityScope: 'Banco Demo S.A.',
    environment: 'QA',
    deliveryChannelId: 'CHAN-MANUAL-01',
    activeUserRole: 'Implementador técnico / regulatorio',
  });
  assert.equal(emptyAssoc.records.length, 0);
  assert.equal(emptyAssoc.skipped.length, 0);

  // Pick 2 Colombia DIAN formats + 1 future Peru format to test multi-association and safety downgrade
  const dianFormats = INITIAL_REGULATORY_FORMATS.filter((f) => f.regulator === 'DIAN').slice(0, 2);
  assert.equal(dianFormats.length, 2);

  const multiOut = buildQuickOutputDefaults({
    name: 'Exógena XML Unificada',
    outputType: xmlType,
    regulator: 'DIAN',
    jurisdiction: 'Colombia',
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  const multiResult = buildWizardAssociationRecords({
    selections: dianFormats.map((f) => ({
      formatId: f.id,
      transmissionTypeId:
        getCompatibleTransmissionsForFormat(f, INITIAL_TRANSMISSION_TYPES, 'XML')[0]?.id ||
        'TX-ORDINARIO',
      modality: 'Inicial',
      proposedStatus: 'Borrador',
    })),
    configuredOutput: multiOut,
    outputType: xmlType,
    formats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    existingAssociations: INITIAL_ASSOCIATIONS,
    entityScope: 'Banco Demo S.A.',
    environment: 'QA',
    deliveryChannelId: 'CHAN-MANUAL-01',
    activeUserRole: 'Implementador técnico / regulatorio',
  });

  assert.equal(multiResult.records.length, 2);
  assert.notEqual(multiResult.records[0].code, multiResult.records[1].code);
  assert.equal(multiResult.records[0].configuredOutputId, multiOut.id);
  assert.equal(multiResult.records[1].configuredOutputId, multiOut.id);

  // Future validity format requested as 'Activa' must safely downgrade to 'Instalada sin activar'
  const futurePeFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-PE-510-FUTURO')!;
  const peOut = buildQuickOutputDefaults({
    name: 'Anexo Futuro SBS',
    outputType: csvType,
    regulator: 'SBS Perú',
    jurisdiction: 'Perú',
    responsibleUser: 'Implementador técnico / regulatorio',
  });
  const futureResult = buildWizardAssociationRecords({
    selections: [
      {
        formatId: futurePeFormat.id,
        transmissionTypeId: 'TX-ORDINARIO',
        modality: 'Inicial',
        proposedStatus: 'Activa',
      },
    ],
    configuredOutput: peOut,
    outputType: csvType,
    formats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    existingAssociations: INITIAL_ASSOCIATIONS,
    entityScope: 'Banco Demo S.A.',
    environment: 'QA',
    deliveryChannelId: 'CHAN-MANUAL-01',
    activeUserRole: 'Implementador técnico / regulatorio',
  });
  assert.equal(futureResult.records.length, 1);
  assert.equal(futureResult.records[0].status, 'Instalada sin activar');
});

test('AMERICAS_AND_EUROPE_COUNTRIES covers America and Europe with search and regulator resolution', () => {
  const america = AMERICAS_AND_EUROPE_COUNTRIES.filter((c) => c.region === 'América');
  const europe = AMERICAS_AND_EUROPE_COUNTRIES.filter((c) => c.region === 'Europa');
  assert.equal(america.length >= 25, true);
  assert.equal(europe.length >= 30, true);

  // Accent-insensitive country & acronym search
  const spainSearch = searchCountryEntries('espana');
  assert.equal(spainSearch.some((c) => c.country === 'España'), true);

  const bafinCountry = searchCountryEntries('BaFin', 'Europa');
  assert.equal(bafinCountry.some((c) => c.country === 'Alemania'), true);

  const cnbvCountry = searchCountryEntries('cnbv', 'América');
  assert.equal(cnbvCountry.some((c) => c.country === 'México'), true);

  // Colombia merges context organisms without duplicating SFC / DIAN
  const coRegs = resolveRegulatorsForCountry('Colombia', INITIAL_RECEIVING_ORGANISMS);
  const dianMatches = coRegs.filter((r) => r.shortName === 'DIAN');
  assert.equal(dianMatches.length, 1);
  assert.equal(coRegs.some((r) => r.shortName === 'BanRep'), true);

  // European country resolves its regulators and supports search by acronym or scope
  const esRegs = resolveRegulatorsForCountry('España', INITIAL_RECEIVING_ORGANISMS);
  assert.equal(esRegs.some((r) => r.shortName === 'BdE'), true);
  assert.equal(esRegs.some((r) => r.shortName === 'CNMV'), true);
  assert.equal(esRegs.some((r) => r.shortName === 'SEPBLAC'), true);

  const filteredSepblac = searchRegulatorOptions(esRegs, 'blanqueo');
  assert.equal(filteredSepblac.length, 1);
  assert.equal(filteredSepblac[0].shortName, 'SEPBLAC');
});

test('INITIAL_REGULATORY_FORMATS provides real formats across all Americas and Europe countries and entities', () => {
  // Every country in AMERICAS_AND_EUROPE_COUNTRIES must have at least 1 real format & entity type
  for (const entry of AMERICAS_AND_EUROPE_COUNTRIES) {
    const countryFormats = INITIAL_REGULATORY_FORMATS.filter(
      (f) => (f.country || f.jurisdiction) === entry.country
    );
    assert.equal(
      countryFormats.length >= 1,
      true,
      `Expected formats for ${entry.country}, got ${countryFormats.length}`
    );
    const countryEntityTypes = ENTITY_TYPES_CATALOG.filter(
      (et) => et.country === entry.country
    );
    assert.equal(
      countryEntityTypes.length >= 1,
      true,
      `Expected entity types for ${entry.country}`
    );
  }

  // Every regulator in America must match at least 1 format
  const americas = AMERICAS_AND_EUROPE_COUNTRIES.filter((c) => c.region === 'América');
  for (const country of americas) {
    const countryFormats = INITIAL_REGULATORY_FORMATS.filter(
      (f) => (f.country || f.jurisdiction) === country.country
    );
    for (const reg of country.regulators) {
      const matched = countryFormats.some((fmt) =>
        formatMatchesOrganism(fmt, reg.name, INITIAL_RECEIVING_ORGANISMS)
      );
      assert.equal(
        matched,
        true,
        `Expected at least 1 format for ${country.country} / ${reg.shortName} (${reg.name})`
      );
    }
  }

  // Verify well-known regional formats exist cleanly
  const mxR04 = INITIAL_REGULATORY_FORMATS.find(
    (f) => f.country === 'México' && (f.code || '').includes('R04')
  );
  assert.ok(mxR04, 'México must include CNBV Serie R04');

  const br3040 = INITIAL_REGULATORY_FORMATS.find(
    (f) => f.country === 'Brasil' && (f.code || '').includes('3040')
  );
  assert.ok(br3040, 'Brasil must include BCB CADOC 3040');

  const usCall = INITIAL_REGULATORY_FORMATS.find(
    (f) => f.country === 'Estados Unidos' && (f.code || '').includes('031')
  );
  assert.ok(usCall, 'Estados Unidos must include FFIEC 031/041');

  const euCorep = INITIAL_REGULATORY_FORMATS.find(
    (f) =>
      f.country === 'Unión Europea (Supranacional)' &&
      (f.code || '').includes('COREP')
  );
  assert.ok(euCorep, 'Unión Europea must include EBA COREP');
});

test('validateAnnexUploadFile accepts PDF, Word, Excel and Images and rejects invalid files', () => {
  assert.equal(validateAnnexUploadFile('anexo_tecnico.pdf', 'application/pdf', 1024).ok, true);
  assert.equal(
    validateAnnexUploadFile(
      'circular_cnbv.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      2048
    ).kind,
    'word_docx'
  );
  assert.equal(validateAnnexUploadFile('anexo_antiguo.doc', 'application/msword', 2048).kind, 'word_doc');
  assert.equal(
    validateAnnexUploadFile(
      'layout_bcp.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      4096
    ).kind,
    'excel'
  );
  assert.equal(validateAnnexUploadFile('especificacion.xls', '', 4096).kind, 'excel');
  assert.equal(validateAnnexUploadFile('tabla_campos.png', 'image/png', 1500).kind, 'image');
  assert.equal(validateAnnexUploadFile('captura.jpg', 'image/jpeg', 1500).kind, 'image');

  assert.equal(validateAnnexUploadFile('vacio.pdf', 'application/pdf', 0).ok, false);
  assert.equal(validateAnnexUploadFile('demasiado_grande.pdf', 'application/pdf', 20 * 1024 * 1024).ok, false);
  assert.equal(validateAnnexUploadFile('script.exe', 'application/octet-stream', 500).ok, false);
});

test('buildConfiguredOutputFromInterpretation builds structured draft, preserves uninterpreted items and matches formats', () => {
  assert.equal(resolveCanonicalCountry('Mexico'), 'México');
  assert.equal(resolveCanonicalCountry('USA'), 'Estados Unidos');

  const sampleInterpretation: NormativeAnnexInterpretation = {
    sourceFileName: 'Circular_CNBV_R04_Cartera.xlsx',
    sourceKind: 'excel',
    summary: 'Anexo regulatorio CNBV Serie R04 C-0411 para reporte mensual de cartera.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Anexo Técnico R04 Cartera de Crédito',
      normativeReference: 'CUB Anexo 36 CNBV',
      country: 'México',
      regulatorShortOrName: 'CNBV',
      formatCode: 'Serie R04 (C-0411)',
      formatName: 'Desagregado de Cartera de Crédito Comercial',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Instituciones de Banca Múltiple'],
    },
    suggestedOutputConfig: {
      outputName: 'CNBV Serie R04 Cartera Comercial',
      outputCode: 'MX-CNBV-R04',
      description: 'Archivo plano separado por punto y coma conforme a anexo R04.',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_R04_{periodo}.csv',
      delimiter: '|',
      decimalSeparator: '.',
      includeHeader: true,
      includeFooter: false,
      includeControlTotals: false,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: true,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: 'cve_institucion',
        label: 'Clave de Institución',
        description: 'Clave asignada por la CNBV a la entidad reportante',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 6,
        formatMask: 'Alfanumérico',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        defaultValue: '',
        evidenceNote: 'Hoja Layout R04 columna 1, longitud 6',
      },
      {
        technicalName: 'saldo_insoluto',
        label: 'Saldo Insoluto al Corte',
        description: 'Importe de capital pendiente de cobro',
        recordSection: 'Detalle',
        dataType: 'Decimal',
        length: 18,
        precision: 18,
        scale: 2,
        formatMask: '0.00',
        paddingChar: 'Ninguno',
        alignment: 'Derecha',
        required: true,
        defaultValue: '',
        evidenceNote: 'Inferido pendiente de confirmar si incluye intereses devengados',
      },
    ],
    suggestedValidations: [
      {
        name: 'Saldo insoluto positivo',
        layer: 'Datos del formato (DAQUE)',
        targetFieldTechnicalName: 'saldo_insoluto',
        conditionExpression: 'saldo_insoluto >= 0',
        severity: 'Bloqueante',
        diagnosticMessage: 'El saldo insoluto no puede ser negativo.',
        evidenceNote: 'Regla 4.2 del anexo',
      },
    ],
    uninterpretedItems: [
      {
        category: 'Transmisión y nomenclatura',
        aspect: 'Certificado SITI y cifrado PGP',
        reason: 'El libro Excel no especifica si la entrega requiere firma SITI v3 o empaquetado ZIP.',
        recommendedAction: 'Confirmar en Paso 5 o con el equipo de cumplimiento regulatorio.',
      },
    ],
  };

  const result = buildConfiguredOutputFromInterpretation({
    interpretation: sampleInterpretation,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: ['DEMO-CE-01'],
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  assert.equal(result.matchedCountry, 'México');
  assert.equal(result.draft.code, 'MX-CNBV-R04');
  assert.equal(result.draft.composition.delimiter, '|');
  assert.equal(result.draft.composition.decimalSeparator, '.');
  assert.equal(result.draft.composition.fileNamePattern, '{entidad}_R04_{periodo}.csv');
  assert.equal(result.draft.fields.length, 2);
  assert.equal(result.draft.fields[0].evidenceState, 'Sustento explícito');
  assert.equal(result.draft.fields[1].evidenceState, 'Requiere confirmación');
  assert.equal(result.draft.validationRules.length, 1);
  assert.equal(result.uninterpretedCount, 1);
  assert.equal(result.matchedFormats.some((f) => f.country === 'México'), true);
});

test('Colombia catalog includes comprehensive real formats across all Colombian supervisory and tax organisms without code collisions', () => {
  const coEntry = AMERICAS_AND_EUROPE_COUNTRIES.find((c) => c.country === 'Colombia')!;
  assert.ok(coEntry && coEntry.regulators.length >= 15, 'Colombia must list all main regulatory organisms');

  const coFormats = INITIAL_REGULATORY_FORMATS.filter(
    (f) => (f.country || f.jurisdiction) === 'Colombia'
  );
  assert.equal(coFormats.length >= 75, true, `Expected >= 75 Colombia formats, got ${coFormats.length}`);

  // No duplicate format IDs anywhere in INITIAL_REGULATORY_FORMATS
  const seenIds = new Set<string>();
  for (const fmt of INITIAL_REGULATORY_FORMATS) {
    assert.equal(seenIds.has(fmt.id), false, `Duplicate format ID: ${fmt.id}`);
    seenIds.add(fmt.id);
  }

  // No duplicate non-empty (regulator, code) within Colombia
  const seenRegCode = new Set<string>();
  for (const fmt of coFormats) {
    const c = (fmt.code || '').trim();
    if (!c) continue;
    const key = `${fmt.regulator}::${c.toLowerCase()}`;
    assert.equal(seenRegCode.has(key), false, `Duplicate Colombia format code in regulator: ${key}`);
    seenRegCode.add(key);
  }

  // Verify key official Colombian formats across organisms
  const hasCode = (regSubstr: string, codePart: string) =>
    coFormats.some(
      (f) =>
        f.regulator.toLowerCase().includes(regSubstr.toLowerCase()) &&
        (f.code || '').toLowerCase().includes(codePart.toLowerCase())
    );

  // SFC
  assert.equal(hasCode('superintendencia financiera', 'cuif'), true);
  assert.equal(hasCode('superintendencia financiera', '281'), true);
  assert.equal(hasCode('superintendencia financiera', '351'), true);
  assert.equal(hasCode('superintendencia financiera', '412'), true);
  assert.equal(hasCode('superintendencia financiera', '413'), true);
  assert.equal(hasCode('superintendencia financiera', '415'), true);
  assert.equal(hasCode('superintendencia financiera', '443'), true);
  assert.equal(hasCode('superintendencia financiera', '525'), true);
  assert.equal(hasCode('superintendencia financiera', 'f.1000-141'), true);

  // DIAN
  for (const code of ['1001', '1008', '1009', '1011', '1012', '2276', '1019', '1020', '2218', '2430', '2687', '110', '300', '350', 'UBL-FE-2.1', 'NE-XML-1.0']) {
    assert.equal(hasCode('dian', code), true, `Missing DIAN format ${code}`);
  }

  // UIAF SIREL Annexes 1..7 + Ausencia
  for (const anexo of ['anexo-1-ros', 'anexo-2-rte', 'anexo-3', 'anexo-4', 'anexo-5', 'anexo-6', 'anexo-7', 'ausencia']) {
    assert.equal(hasCode('uiaf', anexo), true, `Missing UIAF format ${anexo}`);
  }

  // Fogafín, Fogacoop, Supersolidaria, BanRep, Supersociedades, SHD, Supersalud, CGN, UGPP, Supertransporte, Coljuegos, BVC/AMV
  assert.equal(hasCode('fogafín', 'fdi'), true);
  assert.equal(hasCode('fogafín', 'prima-sd'), true);
  assert.equal(hasCode('fogacoop', 'sidcore'), true);
  assert.equal(hasCode('supersolidaria', 'forc'), true);
  assert.equal(hasCode('supersolidaria', '9083'), true);
  assert.equal(hasCode('banco de la república', 'form. 1'), true);
  assert.equal(hasCode('banco de la república', 'form. 6 / 15'), true);
  assert.equal(hasCode('supersociedades - superintendencia', 'inf-01'), true);
  assert.equal(hasCode('supersociedades - superintendencia', 'inf-75'), true);
  assert.equal(hasCode('bogotá / shd', 'pido-ing'), true);
  assert.equal(hasCode('supersalud', 'ft001'), true);
  assert.equal(hasCode('cgn', 'cgn2015_001'), true);
  assert.equal(hasCode('ugpp', 'pila-2388'), true);
  assert.equal(hasCode('supertransporte', 'vigia-eeff'), true);
  assert.equal(hasCode('coljuegos', 'colj-derechos'), true);
  assert.equal(hasCode('bvc / amv', 'rnve'), true);

  // Verify computeOrganismSummaries aggregates accurately across expanded Colombia organisms
  const mergedCoOrganisms = [
    ...INITIAL_RECEIVING_ORGANISMS.filter((o) => o.country === 'Colombia'),
    ...coEntry.regulators
      .filter(
        (r) =>
          !INITIAL_RECEIVING_ORGANISMS.some(
            (o) =>
              o.country === 'Colombia' &&
              (o.name.toLowerCase() === r.name.toLowerCase() ||
                o.shortName.toLowerCase() === r.shortName.toLowerCase())
          )
      )
      .map((r) => ({
        id: r.id,
        code: r.shortName,
        name: r.name,
        shortName: `${r.shortName} — ${r.name}`,
        country: 'Colombia',
        description: r.scope,
        officialUrl: '',
        referenceUrls: [],
        consultationDate: '2026-11-13',
        isSystemDefault: true,
      })),
  ];

  const summaries = computeOrganismSummaries({
    organisms: mergedCoOrganisms,
    formats: INITIAL_REGULATORY_FORMATS,
    associations: INITIAL_ASSOCIATIONS,
    countryFilter: 'Colombia',
  });

  for (const item of summaries) {
    assert.equal(
      item.totalFormats >= 1,
      true,
      `Organism ${item.organism.name} should have >= 1 format, got ${item.totalFormats}`
    );
  }
});

test('Scenario 1: Version adoption updates configuredOutputId and configuredOutputVersion unequivocally, executes v2.2 on adopted consumer while preserving v2.1 on other consumers, and blocks non-existent versions', () => {
  const rawBase = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const baseV21: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(rawBase)),
    version: '2.1',
    status: 'Publicada',
  };
  assert.equal(baseV21.version, '2.1');
  assert.equal(baseV21.status, 'Publicada');

  // Create revision v2.2 in Borrador
  const revV22Draft: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(baseV21)),
    id: 'OUT-CSV-DEMO-A-REV-2_2-TEST',
    version: '2.2',
    status: 'Borrador',
    baseOutputId: baseV21.id,
    derivationType: 'Revisión',
    composition: {
      ...baseV21.composition,
      fileNamePattern: 'REPORTE_{entidad}_{formato}_{periodo}_V22.csv',
    },
  };

  const baseOutputs = INITIAL_CONFIGURED_OUTPUTS.map((o) =>
    o.id === 'OUT-CSV-DEMO-A' ? baseV21 : o
  );
  const outputsWithDraftRev = [revV22Draft, ...baseOutputs];
  const initialAssocsV21 = INITIAL_ASSOCIATIONS.map((a) =>
    a.configuredOutputId === 'OUT-CSV-DEMO-A'
      ? { ...a, configuredOutputVersion: '2.1' }
      : a
  );
  const [assoc1, assoc2] = initialAssocsV21.filter(
    (a) => a.configuredOutputId === 'OUT-CSV-DEMO-A' && a.status === 'Activa'
  );
  assert.equal(assoc1.configuredOutputId, 'OUT-CSV-DEMO-A');
  assert.equal(assoc1.configuredOutputVersion, '2.1');
  assert.equal(assoc2.configuredOutputId, 'OUT-CSV-DEMO-A');
  assert.equal(assoc2.configuredOutputVersion, '2.1');

  // 1. Attempting to adopt v2.2 while still in Borrador into an Activa association MUST be blocked
  const blockedDraftAdoption = validateVersionAdoptionInAssociation({
    association: assoc1,
    newVersion: '2.2',
    targetOutputId: revV22Draft.id,
    configuredOutputs: outputsWithDraftRev,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    outputTypes: INITIAL_OUTPUT_TYPES,
    existingAssociations: initialAssocsV21,
  });
  assert.equal(blockedDraftAdoption.canAdopt, false);
  assert.equal(
    blockedDraftAdoption.blockers.some((b) => b.includes('Borrador')),
    true
  );

  // 2. Attempting to adopt an unrelated output with different logical identity MUST be blocked
  const unrelatedXml = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-XML-MOVIMIENTOS')!;
  const blockedIdentityAdoption = validateVersionAdoptionInAssociation({
    association: assoc1,
    newVersion: unrelatedXml.version,
    targetOutputId: unrelatedXml.id,
    configuredOutputs: outputsWithDraftRev,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    outputTypes: INITIAL_OUTPUT_TYPES,
    existingAssociations: initialAssocsV21,
  });
  assert.equal(blockedIdentityAdoption.canAdopt, false);
  assert.equal(
    blockedIdentityAdoption.blockers.some((b) => b.includes('identidad lógica')),
    true
  );

  // 3. Publish v2.2 and verify adoption succeeds, identifying assoc2 as preserved consumer
  const revV22Published: ConfiguredOutput = {
    ...revV22Draft,
    status: 'Publicada',
  };
  const outputsWithPublishedRev = [revV22Published, ...baseOutputs];

  const validAdoption = validateVersionAdoptionInAssociation({
    association: assoc1,
    newVersion: '2.2',
    targetOutputId: revV22Published.id,
    configuredOutputs: outputsWithPublishedRev,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    outputTypes: INITIAL_OUTPUT_TYPES,
    existingAssociations: initialAssocsV21,
  });
  assert.equal(validAdoption.canAdopt, true);
  assert.equal(validAdoption.targetOutput?.id, revV22Published.id);
  assert.equal(validAdoption.targetOutput?.version, '2.2');
  assert.equal(
    validAdoption.preservedConsumers.some((c) => c.id === assoc2.id),
    true
  );

  // 4. Apply adoption on assoc1 (updating both configuredOutputId and configuredOutputVersion)
  const updatedAssociations = initialAssocsV21.map((a) =>
    a.id === assoc1.id
      ? {
          ...a,
          configuredOutputId: validAdoption.targetOutput!.id,
          configuredOutputVersion: validAdoption.targetOutput!.version,
        }
      : a
  );

  const updatedAssoc1 = updatedAssociations.find((a) => a.id === assoc1.id)!;
  const untouchedAssoc2 = updatedAssociations.find((a) => a.id === assoc2.id)!;

  assert.equal(updatedAssoc1.configuredOutputId, 'OUT-CSV-DEMO-A-REV-2_2-TEST');
  assert.equal(updatedAssoc1.configuredOutputVersion, '2.2');
  assert.equal(untouchedAssoc2.configuredOutputId, 'OUT-CSV-DEMO-A');
  assert.equal(untouchedAssoc2.configuredOutputVersion, '2.1');

  // 5. Verify execution resolution: assoc1 resolves and executes v2.2; assoc2 resolves and executes v2.1
  const resolved1 = resolveExactOutputForAssociation(updatedAssoc1, outputsWithPublishedRev);
  const resolved2 = resolveExactOutputForAssociation(untouchedAssoc2, outputsWithPublishedRev);
  assert.equal(resolved1.output?.id, 'OUT-CSV-DEMO-A-REV-2_2-TEST');
  assert.equal(resolved1.output?.version, '2.2');
  assert.equal(resolved2.output?.id, 'OUT-CSV-DEMO-A');
  assert.equal(resolved2.output?.version, '2.1');

  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.id === baseV21.outputTypeId)!;
  const contract = INITIAL_DATA_CONTRACTS.find((c) => c.id === baseV21.dataContractId)!;
  const fmt1 = INITIAL_REGULATORY_FORMATS.find((f) => f.id === updatedAssoc1.formatId)!;
  const fmt2 = INITIAL_REGULATORY_FORMATS.find((f) => f.id === untouchedAssoc2.formatId)!;

  const artifact1 = generateOutputArtifact({
    output: resolved1.output!,
    outputType: csvType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: {
      entidad: 'Entidad_DEMO',
      formato: fmt1.code,
      periodo: '2026-11',
      version: resolved1.output!.version,
    },
    entidad: 'Entidad DEMO',
  });
  const artifact2 = generateOutputArtifact({
    output: resolved2.output!,
    outputType: csvType,
    contract,
    allContracts: INITIAL_DATA_CONTRACTS,
    context: {
      entidad: 'Entidad_DEMO',
      formato: fmt2.code,
      periodo: '2026-11',
      version: resolved2.output!.version,
    },
    entidad: 'Entidad DEMO',
  });

  assert.equal(artifact1.fileName.includes('_V22.csv'), true);
  assert.equal(artifact2.fileName.includes('_V22.csv'), false);

  // 6. Verify that an association pointing to a non-existent version NEVER falls back silently to v2.1
  const brokenVersionAssoc = {
    ...assoc1,
    configuredOutputVersion: '9.9',
  };
  const brokenResolution = resolveExactOutputForAssociation(
    brokenVersionAssoc,
    outputsWithPublishedRev
  );
  assert.equal(brokenResolution.output, null);
  assert.equal(Boolean(brokenResolution.error?.includes('v9.9')), true);
});

test('Scenario 2: Custom outputs without associated regulatory format execute independently without inheriting regulatoryFormats[0] or daqueProfiles[0]', () => {
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
  const baseContract = INITIAL_DATA_CONTRACTS.find((c) => c.id === 'DC-CARTERA-01')!;

  // Create a custom output with 0 regulatory format associations and its own validation rule
  const customOutput = buildQuickOutputDefaults({
    name: 'Extracto Gerencial Personalizado',
    outputType: csvType,
    regulator: NO_REGULATOR_LABEL,
    jurisdiction: 'Colombia',
    overrideCode: 'SAL-GERENCIAL-CUSTOM-01',
    responsibleUser: 'Implementador técnico / regulatorio',
  });

  // Map field to 'saldo' and add a custom output validation rule
  customOutput.dataContractId = baseContract.id;
  customOutput.fields = [
    {
      ...INITIAL_CONFIGURED_OUTPUTS[0].fields[1],
      id: 'FLD-CUST-OBL',
      technicalName: 'id_obligacion',
      label: 'Obligación',
      order: 1,
    },
    {
      ...INITIAL_CONFIGURED_OUTPUTS[0].fields[3],
      id: 'FLD-CUST-SALDO',
      technicalName: 'saldo_reportado',
      label: 'Saldo Reportado',
      order: 2,
    },
  ];
  customOutput.validationRules = [
    {
      ...INITIAL_CONFIGURED_OUTPUTS[0].validationRules[0],
      id: 'RULE-CUST-01',
      code: 'VAL-CUST-01',
      name: 'Obligación no vacía',
      conditionExpression: 'id_obligacion != ""',
      severity: 'Bloqueante',
      enabled: true,
      diagnosticMessage: 'La obligación no puede estar vacía en el extracto personalizado.',
    },
  ];

  // Inject a zero balance row in the contract (which DAQUE-PROF-02 would reject if a DAQUE profile were falsely attached)
  const contractWithZeroBalance = {
    ...baseContract,
    executionBatches: (baseContract.executionBatches || []).map((b) => ({
      ...b,
      rows: b.rows.map((r, idx) => (idx === 0 ? { ...r, saldo: 0 } : r)),
    })),
  };

  const artifact = generateOutputArtifact({
    output: customOutput,
    outputType: csvType,
    contract: contractWithZeroBalance,
    allContracts: [contractWithZeroBalance],
    daqueProfile: undefined,
    entidad: 'Entidad DEMO',
    context: {
      entidad: 'Entidad_DEMO',
      formato: customOutput.code,
      periodo: '2026-11',
      version: customOutput.version,
    },
  });

  // 1. File name uses customOutput.code ('SAL-GERENCIAL-CUSTOM-01'), NOT 'DEMO-01'
  assert.equal(artifact.fileName.includes('SAL-GERENCIAL-CUSTOM-01'), true);
  assert.equal(artifact.fileName.includes('DEMO-01'), false);

  // 2. No DAQUE findings are injected because daqueProfile is undefined
  assert.equal(
    artifact.findings.some((f) => f.layer === 'Datos del formato (DAQUE)'),
    false
  );

  // 3. Real physical CSV generation succeeds with 0 blocking errors
  assert.equal(artifact.isRealExecutableGeneration, true);
  assert.equal(artifact.readinessMatrix.downloadAvailabilityStatus.canDownload, true);
  assert.equal(artifact.rowsProcessed > 0, true);

  // 4. Existing regulatory generation with format + DAQUE-PROF-02 still applies DAQUE zero-balance rule
  const regOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const daqueProf02 = INITIAL_DAQUE_PROFILES.find((d) => d.id === 'DAQUE-PROF-02')!;
  const regArtifact = generateOutputArtifact({
    output: regOutput,
    outputType: csvType,
    contract: contractWithZeroBalance,
    allContracts: [contractWithZeroBalance],
    daqueProfile: daqueProf02,
    entidad: 'Entidad DEMO',
    context: {
      entidad: 'Entidad_DEMO',
      formato: 'DEMO-02',
      periodo: '2026-11',
      version: regOutput.version,
    },
  });
  assert.equal(regArtifact.fileName.includes('DEMO-02'), true);
  assert.equal(
    regArtifact.findings.some(
      (f) => f.layer === 'Datos del formato (DAQUE)' && f.severity === 'Bloqueante'
    ),
    true
  );
  assert.equal(regArtifact.readinessMatrix.dataValidationStatus.state, 'Bloqueada por DAQUE');
});

test('Scenario 3: Uniform association validation blocks Borrador/En revisión activation, incompatible family, overlapping active associations, invalid validity, and permits compatible published outputs consistently', () => {
  const activeFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-CO-SFC-239')!;
  const demoFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === 'FMT-DEMO-01')!;
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
  const trn = INITIAL_TRANSMISSION_TYPES.find((t) => t.id === 'TX-ORDINARIO')!;
  const trnCorr = INITIAL_TRANSMISSION_TYPES.find((t) => t.id === 'TX-CORRECCION')!;
  const publishedCsv = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;

  const draftOutput = buildQuickOutputDefaults({
    name: 'Salida Borrador en Diseño',
    outputType: csvType,
    regulator: 'SFC',
    jurisdiction: 'Colombia',
    responsibleUser: 'Implementador técnico / regulatorio',
  });
  assert.equal(draftOutput.status, 'Borrador');

  const inReviewOutput: ConfiguredOutput = {
    ...draftOutput,
    id: 'OUT-CSV-INREVIEW-TEST',
    code: 'SAL-CSV-ENREV',
    status: 'En revisión',
  };

  // 1. Proposing status 'Activa' on a 'Borrador' output in Producción MUST be blocked
  const activeAttempt = validateAssociationContext({
    format: activeFormat,
    transmissionType: trn,
    configuredOutput: draftOutput,
    outputType: csvType,
    country: 'Colombia',
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedModality: 'Inicial',
    proposedEnvironment: 'Producción',
    proposedValidFrom: '2026-01-01',
    proposedValidTo: 'Abierta',
  });
  assert.equal(activeAttempt.isValid, false);
  assert.equal(activeAttempt.canActivate, false);
  assert.equal(
    activeAttempt.blockers.some((b) => b.includes('Salida en borrador no activable')),
    true
  );

  // 2. Proposing status 'Activa' on an 'En revisión' output in Producción MUST be blocked
  const inReviewAttempt = validateAssociationContext({
    format: activeFormat,
    transmissionType: trn,
    configuredOutput: inReviewOutput,
    outputType: csvType,
    country: 'Colombia',
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedModality: 'Inicial',
    proposedEnvironment: 'Producción',
    proposedValidFrom: '2026-01-01',
    proposedValidTo: 'Abierta',
  });
  assert.equal(inReviewAttempt.isValid, false);
  assert.equal(inReviewAttempt.canActivate, false);
  assert.equal(
    inReviewAttempt.blockers.some((b) => b.includes('Salida en revisión no activable')),
    true
  );

  // 3. Proposing status 'Instalada sin activar' on 'Borrador' is valid for controlled testing
  const installedAttempt = validateAssociationContext({
    format: activeFormat,
    transmissionType: trn,
    configuredOutput: draftOutput,
    outputType: csvType,
    country: 'Colombia',
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Instalada sin activar',
    proposedModality: 'Inicial',
    proposedEnvironment: 'QA',
    proposedValidFrom: '2026-01-01',
    proposedValidTo: 'Abierta',
  });
  assert.equal(installedAttempt.isValid, true);
  assert.equal(installedAttempt.canActivate, false);
  assert.equal(
    installedAttempt.warnings.some((w) => w.includes('estado "Borrador"')),
    true
  );

  // 4. Incompatible technical family MUST be blocked
  const incompatibleTrn = INITIAL_TRANSMISSION_TYPES.find(
    (t) => !t.compatibleFamilies.includes('CSV')
  );
  if (incompatibleTrn) {
    const familyAttempt = validateAssociationContext({
      format: demoFormat,
      transmissionType: incompatibleTrn,
      configuredOutput: publishedCsv,
      outputType: csvType,
      country: demoFormat.country || demoFormat.jurisdiction,
      existingAssociations: [],
      proposedStatus: 'Activa',
      proposedModality: 'Inicial',
      proposedEnvironment: 'Producción',
    });
    assert.equal(familyAttempt.isValid, false);
    assert.equal(
      familyAttempt.blockers.some((b) => b.includes('Incompatibilidad técnica de serialización')),
      true
    );
  }

  // 5. Overlapping active associations MUST be blocked
  const existingCsvAssoc = INITIAL_ASSOCIATIONS.find(
    (a) => a.formatId === demoFormat.id && a.transmissionTypeId === trnCorr.id && a.status === 'Activa'
  )!;
  const overlapAttempt = validateAssociationContext({
    format: demoFormat,
    transmissionType: trnCorr,
    configuredOutput: publishedCsv,
    outputType: csvType,
    country: demoFormat.country || demoFormat.jurisdiction,
    existingAssociations: INITIAL_ASSOCIATIONS,
    proposedStatus: 'Activa',
    proposedModality: existingCsvAssoc.modality,
    proposedEnvironment: existingCsvAssoc.environment,
    proposedValidFrom: '2026-06-01',
    proposedValidTo: 'Abierta',
  });
  assert.equal(overlapAttempt.isValid, false);
  assert.equal(
    overlapAttempt.blockers.some((b) => b.includes('Conflicto de coincidencia única')),
    true
  );

  // 6. Invalid validity range (validTo < validFrom) MUST be blocked
  const invalidDatesAttempt = validateAssociationContext({
    format: activeFormat,
    transmissionType: trn,
    configuredOutput: publishedCsv,
    outputType: csvType,
    country: 'Colombia',
    existingAssociations: [],
    proposedStatus: 'Activa',
    proposedModality: 'Inicial',
    proposedEnvironment: 'Producción',
    proposedValidFrom: '2026-12-01',
    proposedValidTo: '2026-01-01',
  });
  assert.equal(invalidDatesAttempt.isValid, false);
  assert.equal(
    invalidDatesAttempt.blockers.some((b) => b.includes('Vigencia inválida')),
    true
  );

  // 7. Compatible Published output without overlap MUST be allowed and activatable identically across callers
  const publishedActiveAttempt = validateAssociationContext({
    format: activeFormat,
    transmissionType: trn,
    configuredOutput: publishedCsv,
    outputType: csvType,
    country: 'Colombia',
    existingAssociations: [],
    proposedStatus: 'Activa',
    proposedModality: 'Inicial',
    proposedEnvironment: 'Producción',
    proposedValidFrom: '2026-01-01',
    proposedValidTo: 'Abierta',
  });
  assert.equal(publishedActiveAttempt.isValid, true);
  assert.equal(publishedActiveAttempt.canActivate, true);
  assert.equal(publishedActiveAttempt.blockers.length, 0);
});

// ============================================================================
// INCREMENTO 2 — INCORPORACIÓN Y ACTUALIZACIÓN DE NORMATIVIDADES CON TOTALiA®
// ============================================================================

test('Incremento 2 — Prueba A: Nueva normatividad (organismo + formato nuevos), detección de duplicados, confirmación granular y salida en Borrador vinculada al documento', () => {
  const newNormInterpretation: NormativeAnnexInterpretation = {
    sourceFileName: 'Circular_CMF_Chile_F999_ESG_2026.pdf',
    sourceKind: 'pdf',
    sourceSha256: 'sha256:cmf999esg2026001',
    summary: 'Nueva obligación mensual de riesgo climático ESG para bancos en Chile (Formato F-999).',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Técnica ESG F-999',
      normativeReference: 'Circular N° 2345-2026 CMF',
      documentVersion: 'v1.0',
      publicationDate: '2026-10-15',
      country: 'Chile',
      regulatorShortOrName: 'Comisión para el Mercado Financiero Chile (CMF-ESG)',
      formatCode: 'F-999-ESG',
      formatName: 'Reporte Mensual de Exposición Climática ESG',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos comerciales', 'Cooperativas de ahorro y crédito'],
    },
    suggestedOutputConfig: {
      outputName: 'Reporte ESG F-999 CMF',
      outputCode: 'OUT-CMF-F999-ESG',
      description: 'Estructura CSV exigida por la Circular N° 2345-2026.',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_F999_{periodo}_v{version}.csv',
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      includeFooter: false,
      includeControlTotals: true,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: 'rut_entidad',
        label: 'RUT Entidad Reportante',
        description: 'Identificador tributario de la entidad',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 12,
        formatMask: '99999999-X',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 4, Tabla 1, fila 1',
        evidenceNote: 'Exigido literalmente en la Tabla 1 de cabecera operativa.',
      },
      {
        technicalName: 'emisiones_financiadas_tco2',
        label: 'Emisiones Financiadas (tCO2e)',
        description: 'Toneladas de CO2 equivalente asociadas a cartera',
        recordSection: 'Detalle',
        dataType: 'Decimal',
        length: 18,
        precision: 18,
        scale: 2,
        formatMask: '0.00',
        paddingChar: 'Ninguno',
        alignment: 'Derecha',
        required: true,
        defaultValue: '0.00',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 5, Tabla 1, fila 2',
        evidenceNote: 'Numeral 3.2: decimal con dos posiciones separadas por punto.',
      },
      {
        technicalName: 'observacion_opcional',
        label: 'Observación Interna Opcional',
        description: 'Campo auxiliar sugerido por IA',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 100,
        formatMask: 'Alfanumérico',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: false,
        defaultValue: '',
        evidenceLevel: 'Inferido',
        documentLocation: 'No especificada en el documento',
        evidenceNote: 'Campo inferido por conveniencia operativa.',
      },
    ],
    suggestedValidations: [
      {
        name: 'Emisiones financiadas no negativas',
        layer: 'Datos del formato (DAQUE)',
        targetFieldTechnicalName: 'emisiones_financiadas_tco2',
        conditionExpression: 'emisiones_financiadas_tco2 >= 0',
        severity: 'Bloqueante',
        diagnosticMessage: 'Las emisiones financiadas no pueden ser negativas.',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 8, Numeral 5.1',
        evidenceNote: 'Regla bloqueante definida en el numeral 5.1 del anexo.',
      },
      {
        name: 'Validación descartada por usuario',
        layer: 'Diseño y estructura',
        targetFieldTechnicalName: 'observacion_opcional',
        conditionExpression: 'LEN(observacion_opcional) <= 100',
        severity: 'Advertencia',
        diagnosticMessage: 'Longitud máxima 100.',
        evidenceLevel: 'Inferido',
        documentLocation: 'No especificada en el documento',
        evidenceNote: 'Inferida.',
      },
    ],
    uninterpretedItems: [
      {
        category: 'Transmisión y nomenclatura',
        aspect: 'Horario límite de transmisión mensual',
        reason: 'La circular remite a calendario anual separado.',
        recommendedAction: 'Confirmar fecha de corte con el calendario CMF vigente.',
      },
    ],
  };

  // 1. Duplicate check confirms format F-999-ESG is completely new (no exact duplicate)
  const dupCheck = checkFormatDuplicateCandidates(INITIAL_REGULATORY_FORMATS, {
    jurisdiction: 'Chile',
    regulator: newNormInterpretation.detectedDocumentMeta.regulatorShortOrName,
    code: 'F-999-ESG',
    name: newNormInterpretation.detectedDocumentMeta.formatName,
  });
  assert.equal(dupCheck.hasExactDuplicate, false);

  // 2. Register NormativeSourceDoc from interpretation
  const normDoc = createNormativeSourceDocFromInterpretation(newNormInterpretation, {
    registeredBy: 'Arquitecto Regulatorio',
    nowDate: '2026-11-20',
  });
  assert.equal(normDoc.sha256, 'sha256:cmf999esg2026001');
  assert.equal(normDoc.jurisdiction, 'Chile');
  assert.equal(normDoc.fileName, 'Circular_CMF_Chile_F999_ESG_2026.pdf');

  // 3. Apply granular human confirmation: accept fields [0, 1] (reject field [2]), edit field [1] length to 20, accept validation [0] (reject [1])
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: newNormInterpretation,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: INITIAL_CONFIGURED_OUTPUTS.map((o) => o.code),
    responsibleUser: 'Arquitecto Regulatorio',
    normativeSourceDoc: normDoc,
    deliveryChannels: INITIAL_DELIVERY_CHANNELS,
    selection: {
      acceptedFieldIndices: [0, 1],
      acceptedValidationIndices: [0],
      fieldOverrides: {
        1: { length: 20, label: 'Emisiones Financiadas Revisadas (tCO2e)' },
      },
    },
  });

  // 4. Verify Borrador status, only accepted items applied, inline override honored, and sourceDocIds linked
  assert.equal(applied.draft.status, 'Borrador');
  assert.equal(applied.draft.jurisdiction, 'Chile');
  assert.equal(applied.draft.fields.length, 2);
  assert.equal(
    applied.draft.fields.some((f) => f.technicalName === 'observacion_opcional'),
    false
  );
  const editedField = applied.draft.fields.find(
    (f) => f.technicalName === 'emisiones_financiadas_tco2'
  )!;
  assert.equal(editedField.length, 20);
  assert.equal(editedField.label, 'Emisiones Financiadas Revisadas (tCO2e)');
  assert.equal(applied.draft.validationRules.length, 1);
  assert.equal(applied.draft.sourceDocIds.includes(normDoc.id), true);
});

test('Incremento 2 — Prueba B: Actualización de normatividad existente detecta diffs Antes vs Después y aplica solo los aceptados en nueva revisión Borrador sin alterar la publicada ni las asociaciones', () => {
  const publishedBase = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  assert.equal(publishedBase.status, 'Publicada');
  const originalFieldsSnapshot = JSON.stringify(publishedBase.fields);
  const originalRulesCount = publishedBase.validationRules.length;
  const originalSourceDocIds = [...publishedBase.sourceDocIds];

  // Incoming annex updates existing format: modifies nombre_cliente length 50 -> 80, adds codigo_moneda, removes last field, adds 1 validation, changes delimiter ';' -> '|'
  const existingFields = publishedBase.fields;
  const firstField = existingFields[0];
  const secondField = existingFields[1];

  const updateInterpretation: NormativeAnnexInterpretation = {
    sourceFileName: 'Circular_Actualizacion_2026_v3.pdf',
    sourceKind: 'pdf',
    sourceSha256: 'sha256:upd2026v30000001',
    summary: 'Actualización normativa v3: amplía longitud de segundo campo, agrega codigo_moneda y añade regla de moneda ISO.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Actualización v3',
      normativeReference: 'Circular 028-2026',
      documentVersion: 'v3.0',
      publicationDate: '2026-11-10',
      country: publishedBase.jurisdiction,
      regulatorShortOrName: publishedBase.regulator,
      formatCode: publishedBase.code,
      formatName: publishedBase.name,
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos'],
    },
    suggestedOutputConfig: {
      outputName: publishedBase.name,
      outputCode: publishedBase.code,
      description: publishedBase.description,
      recommendedFamily: 'CSV',
      encoding: publishedBase.composition.encoding,
      fileNamePattern: publishedBase.composition.fileNamePattern,
      delimiter: '|', // Changed from ';' to '|'
      decimalSeparator: publishedBase.composition.decimalSeparator,
      includeHeader: publishedBase.composition.includeHeader,
      includeFooter: publishedBase.composition.includeFooter,
      includeControlTotals: publishedBase.composition.includeControlTotals,
      emptyDatasetPolicy: publishedBase.composition.emptyDatasetPolicy,
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: firstField.technicalName,
        label: firstField.label,
        description: firstField.description,
        recordSection: firstField.recordSection,
        dataType: firstField.dataType,
        length: firstField.length,
        formatMask: firstField.formatMask,
        paddingChar: firstField.paddingChar,
        alignment: firstField.alignment,
        required: firstField.required,
        defaultValue: firstField.defaultValue,
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 2, Tabla 1, fila 1',
        evidenceNote: 'Sin cambios respecto a la versión previa.',
      },
      {
        technicalName: secondField.technicalName,
        label: secondField.label,
        description: secondField.description,
        recordSection: secondField.recordSection,
        dataType: secondField.dataType,
        length: secondField.length + 30, // Modified length
        formatMask: secondField.formatMask,
        paddingChar: secondField.paddingChar,
        alignment: secondField.alignment,
        required: !secondField.required, // Modified required flag
        defaultValue: secondField.defaultValue,
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 2, Tabla 1, fila 2',
        evidenceNote: 'Ampliación de longitud normativa en 30 caracteres.',
      },
      // Keep remaining fields except the very last one to trigger a field_removed diff
      ...existingFields.slice(2, existingFields.length - 1).map((f, i) => ({
        technicalName: f.technicalName,
        label: f.label,
        description: f.description,
        recordSection: f.recordSection,
        dataType: f.dataType,
        length: f.length,
        formatMask: f.formatMask,
        paddingChar: f.paddingChar,
        alignment: f.alignment,
        required: f.required,
        defaultValue: f.defaultValue,
        evidenceLevel: 'Explícito' as const,
        documentLocation: `Página 3, fila ${i + 3}`,
        evidenceNote: 'Sin cambios.',
      })),
      {
        technicalName: 'codigo_moneda_iso',
        label: 'Código Moneda ISO-4217',
        description: 'Código alfabético de moneda',
        recordSection: 'Detalle',
        dataType: 'Catálogo',
        length: 3,
        formatMask: 'AAA',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: 'COP',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 4, Numeral 4.1',
        evidenceNote: 'Nuevo campo obligatorio de moneda.',
      },
    ],
    suggestedValidations: [
      {
        name: 'Moneda ISO-4217 obligatoria',
        layer: 'Datos del formato (DAQUE)',
        targetFieldTechnicalName: 'codigo_moneda_iso',
        conditionExpression: 'codigo_moneda_iso IN (COP, USD, EUR)',
        severity: 'Bloqueante',
        diagnosticMessage: 'Debe reportar un código ISO-4217 válido.',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 6, Numeral 6.2',
        evidenceNote: 'Control obligatorio de moneda en Circular 028-2026.',
      },
    ],
    uninterpretedItems: [],
  };

  // 1. Run before/after comparison
  const comparison = compareInterpretationWithExistingOutput({
    interpretation: updateInterpretation,
    existingOutput: publishedBase,
    outputTypes: INITIAL_OUTPUT_TYPES,
    deliveryChannels: INITIAL_DELIVERY_CHANNELS,
  });

  assert.equal(comparison.summaryCounts.fieldsAdded, 1);
  assert.equal(comparison.summaryCounts.fieldsModified, 1);
  assert.equal(comparison.summaryCounts.fieldsRemoved, 1);
  assert.equal(comparison.summaryCounts.structureChanges >= 1, true);
  assert.equal(comparison.summaryCounts.validationsAdded, 1);

  const addedDiff = comparison.diffs.find((d) => d.category === 'field_added')!;
  const modifiedDiff = comparison.diffs.find((d) => d.category === 'field_modified')!;
  const removedDiff = comparison.diffs.find((d) => d.category === 'field_removed')!;
  const delimiterDiff = comparison.diffs.find(
    (d) => d.structuralProperty === 'delimiter'
  )!;
  const valAddedDiff = comparison.diffs.find((d) => d.category === 'validation_added')!;

  assert.ok(addedDiff && modifiedDiff && removedDiff && delimiterDiff && valAddedDiff);

  // 2. Clone into a new Borrador revision and accept ONLY addedDiff, modifiedDiff, and valAddedDiff (REJECT removedDiff and delimiterDiff)
  const draftRevision: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(publishedBase)),
    id: 'OUT-CSV-DEMO-A-REV-1_5-UPD',
    version: '1.5',
    status: 'Borrador',
    baseOutputId: publishedBase.id,
    derivationType: 'Revisión',
  };

  const updateDoc = createNormativeSourceDocFromInterpretation(updateInterpretation);
  const { updatedRevision, appliedCount } = applyAcceptedNormativeDiffToRevision({
    baseRevisionDraft: draftRevision,
    interpretation: updateInterpretation,
    comparison,
    acceptedDiffIds: [addedDiff.id, modifiedDiff.id, valAddedDiff.id],
    normativeSourceDoc: updateDoc,
    outputTypes: INITIAL_OUTPUT_TYPES,
    deliveryChannels: INITIAL_DELIVERY_CHANNELS,
  });

  assert.equal(appliedCount, 3);
  assert.equal(updatedRevision.status, 'Borrador');
  // Accepted field added
  assert.equal(
    updatedRevision.fields.some((f) => f.technicalName === 'codigo_moneda_iso'),
    true
  );
  // Accepted field modified
  const modField = updatedRevision.fields.find(
    (f) => f.technicalName === secondField.technicalName
  )!;
  assert.equal(modField.length, secondField.length + 30);
  // REJECTED removal preserved the last field
  const lastOrigField = existingFields[existingFields.length - 1];
  assert.equal(
    updatedRevision.fields.some((f) => f.technicalName === lastOrigField.technicalName),
    true
  );
  // REJECTED delimiter change preserved original delimiter
  assert.equal(updatedRevision.composition.delimiter, publishedBase.composition.delimiter);
  // Accepted validation added
  assert.equal(updatedRevision.validationRules.length, originalRulesCount + 1);
  // Original published version is 100% untouched
  assert.equal(JSON.stringify(publishedBase.fields), originalFieldsSnapshot);
  assert.equal(publishedBase.status, 'Publicada');
  assert.deepEqual(publishedBase.sourceDocIds, originalSourceDocIds);
  // Consumer associations still point to publishedBase v1.4, not v1.5
  const impact = analyzeVersionImpact({
    output: publishedBase,
    associations: INITIAL_ASSOCIATIONS,
    formats: INITIAL_REGULATORY_FORMATS,
    allOutputs: [updatedRevision, ...INITIAL_CONFIGURED_OUTPUTS],
  });
  assert.equal(impact.affectedAssociations.length > 0, true);
  assert.equal(
    impact.affectedAssociations.every((a) => a.configuredOutputVersion === publishedBase.version),
    true
  );
});

test('Incremento 2 — Prueba C: Evidencia normativa completa (Explícito/Inferido/Contradictorio/Pendiente) en campos y reglas, preservada al crear revisiones', () => {
  assert.equal(mapEvidenceLevelToSupportState('Explícito'), 'Sustento explícito');
  assert.equal(mapEvidenceLevelToSupportState('Inferido'), 'Requiere confirmación');
  assert.equal(mapEvidenceLevelToSupportState('Pendiente'), 'Requiere confirmación');
  assert.equal(mapEvidenceLevelToSupportState('Contradictorio'), 'Fuentes en conflicto');

  const interp: NormativeAnnexInterpretation = {
    sourceFileName: 'Instructivo_Trazabilidad_PruebaC.pdf',
    sourceKind: 'pdf',
    sourceSha256: 'sha256:pruebac987654321',
    summary: 'Prueba de trazabilidad documental.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Instructivo Técnico Trazabilidad',
      normativeReference: 'Resolución 090-2026',
      documentVersion: 'v1.0',
      publicationDate: '2026-11-01',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F-TRZ-01',
      formatName: 'Formato Trazabilidad',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos'],
    },
    suggestedOutputConfig: {
      outputName: 'Salida Trazabilidad C',
      outputCode: 'OUT-TRZ-C',
      description: 'Prueba C',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_TRZ_{periodo}.csv',
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      includeFooter: false,
      includeControlTotals: false,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: 'id_operacion',
        label: 'ID Operación',
        description: 'Identificador único',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 20,
        formatMask: 'Alfanumérico',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 3, Tabla 2, fila 1',
        evidenceNote: 'Tabla 2 define longitud 20 obligatoria.',
      },
      {
        technicalName: 'tasa_referencia',
        label: 'Tasa Referencia',
        description: 'Tasa con conflicto entre página 4 y anexo B',
        recordSection: 'Detalle',
        dataType: 'Decimal',
        length: 10,
        precision: 10,
        scale: 4,
        formatMask: '0.0000',
        paddingChar: 'Ninguno',
        alignment: 'Derecha',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Contradictorio',
        documentLocation: 'Página 4 vs Anexo B',
        evidenceNote: 'Página 4 pide 4 decimales pero Anexo B indica 2.',
      },
    ],
    suggestedValidations: [
      {
        name: 'Identificador de operación obligatorio',
        layer: 'Diseño y estructura',
        targetFieldTechnicalName: 'id_operacion',
        conditionExpression: 'NO_NULO(id_operacion)',
        severity: 'Bloqueante',
        diagnosticMessage: 'id_operacion es obligatorio.',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 7, Numeral 4.3',
        evidenceNote: 'Numeral 4.3 establece bloqueo si id_operacion está vacío.',
      },
    ],
    uninterpretedItems: [],
  };

  const doc1 = createNormativeSourceDocFromInterpretation(interp);
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: interp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'Auditor Normativo',
    normativeSourceDoc: doc1,
  });

  // Field retains sourceDocId, documentLocation, evidenceState, and evidenceSourceRef
  const fld1 = applied.draft.fields[0];
  const fld2 = applied.draft.fields[1];
  assert.equal(fld1.sourceDocId, doc1.id);
  assert.equal(fld1.documentLocation, 'Página 3, Tabla 2, fila 1');
  assert.equal(fld1.evidenceState, 'Sustento explícito');
  assert.equal(fld1.evidenceSourceRef.includes('Página 3, Tabla 2, fila 1'), true);
  assert.equal(fld2.evidenceState, 'Fuentes en conflicto');

  // Validation rule retains sourceDocId, documentLocation, evidenceState, and evidenceSourceRef
  const rule1 = applied.draft.validationRules[0];
  assert.equal(rule1.sourceDocId, doc1.id);
  assert.equal(rule1.documentLocation, 'Página 7, Numeral 4.3');
  assert.equal(rule1.evidenceState, 'Sustento explícito');
  assert.equal(
    (rule1.evidenceSourceRef || '').includes('Página 7, Numeral 4.3'),
    true
  );

  // Creating a subsequent revision preserves doc1 in sourceDocIds AND retains field/rule evidence while appending doc2
  const doc2 = createNormativeSourceDocFromInterpretation({
    ...interp,
    sourceFileName: 'Adenda_PruebaC_v2.pdf',
    sourceSha256: 'sha256:adendac222222222',
  });
  const revBase: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(applied.draft)),
    id: `${applied.draft.id}-REV-1_1`,
    version: '1.1',
    baseOutputId: applied.draft.id,
    derivationType: 'Revisión',
  };
  const comp = compareInterpretationWithExistingOutput({
    interpretation: {
      ...interp,
      sourceFileName: 'Adenda_PruebaC_v2.pdf',
      suggestedFields: [
        ...interp.suggestedFields,
        {
          technicalName: 'fecha_liquidacion',
          label: 'Fecha Liquidación',
          description: 'Nueva fecha en adenda',
          recordSection: 'Detalle',
          dataType: 'Fecha',
          length: 10,
          formatMask: 'YYYY-MM-DD',
          paddingChar: 'Ninguno',
          alignment: 'Izquierda',
          required: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Adenda pág. 1',
          evidenceNote: 'Campo agregado en adenda.',
        },
      ],
    },
    existingOutput: applied.draft,
    outputTypes: INITIAL_OUTPUT_TYPES,
  });
  const addDiff = comp.diffs.find((d) => d.category === 'field_added')!;
  const { updatedRevision } = applyAcceptedNormativeDiffToRevision({
    baseRevisionDraft: revBase,
    interpretation: {
      ...interp,
      sourceFileName: 'Adenda_PruebaC_v2.pdf',
      suggestedFields: [
        ...interp.suggestedFields,
        {
          technicalName: 'fecha_liquidacion',
          label: 'Fecha Liquidación',
          description: 'Nueva fecha en adenda',
          recordSection: 'Detalle',
          dataType: 'Fecha',
          length: 10,
          formatMask: 'YYYY-MM-DD',
          paddingChar: 'Ninguno',
          alignment: 'Izquierda',
          required: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Adenda pág. 1',
          evidenceNote: 'Campo agregado en adenda.',
        },
      ],
    },
    comparison: comp,
    acceptedDiffIds: [addDiff.id],
    normativeSourceDoc: doc2,
    outputTypes: INITIAL_OUTPUT_TYPES,
  });

  // Both doc1 and doc2 are preserved in sourceDocIds
  assert.equal(updatedRevision.sourceDocIds.includes(doc1.id), true);
  assert.equal(updatedRevision.sourceDocIds.includes(doc2.id), true);
  // Original field & rule kept doc1 traceability; new field has doc2 traceability
  assert.equal(updatedRevision.fields[0].sourceDocId, doc1.id);
  assert.equal(updatedRevision.validationRules[0].sourceDocId, doc1.id);
  const newFld = updatedRevision.fields.find((f) => f.technicalName === 'fecha_liquidacion')!;
  assert.equal(newFld.sourceDocId, doc2.id);
  assert.equal(newFld.documentLocation, 'Adenda pág. 1');
});

test('Incremento 2 — Prueba D: Entrega multiarchivo (Principal + Detalle + Control) con ZIP, firma digital, cifrado y canal en modelo declarativo', () => {
  const multiFileInterp: NormativeAnnexInterpretation = {
    sourceFileName: 'Anexo_Multiarchivo_ZIP_Firma_2026.pdf',
    sourceKind: 'pdf',
    sourceSha256: 'sha256:multifilezip2026',
    summary: 'Entrega compuesta de 3 archivos empaquetados en ZIP con firma XAdES y envío SFTP.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Anexo Técnico Entrega Multiarchivo',
      normativeReference: 'Circular 044-2026',
      documentVersion: 'v1.0',
      publicationDate: '2026-11-05',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F-MULTI-44',
      formatName: 'Paquete Consolidado de Cartera y Control',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Establecimientos Bancarios'],
    },
    suggestedOutputConfig: {
      outputName: 'Paquete Multiarchivo F-MULTI-44',
      outputCode: 'OUT-MULTI-44',
      description: 'Entrega multiarchivo en ZIP firmado.',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_F44_{periodo}_PRINCIPAL.csv',
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      includeFooter: false,
      includeControlTotals: true,
      emptyDatasetPolicy: 'Bloquear generación',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: 'nit_entidad',
        label: 'NIT Entidad',
        description: 'NIT sin dígito de verificación',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 12,
        formatMask: 'Numérico',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Página 2, Tabla 1',
        evidenceNote: 'Campo obligatorio.',
      },
    ],
    suggestedValidations: [],
    deliveryRequirements: {
      isMultiFile: true,
      packageFiles: [
        {
          role: 'Principal',
          cardinality: '1..1 (Obligatorio)',
          fileNamePattern: '{entidad}_F44_{periodo}_PRINCIPAL.csv',
          description: 'Archivo maestro de saldos consolidados',
          includeInRegulatoryDelivery: true,
          evidenceNote: 'Numeral 7.1',
        },
        {
          role: 'Detalle',
          cardinality: '1..N (Segmentable)',
          fileNamePattern: '{entidad}_F44_{periodo}_DETALLE.csv',
          description: 'Desagregación por operación',
          includeInRegulatoryDelivery: true,
          evidenceNote: 'Numeral 7.2',
        },
        {
          role: 'Control / Resumen',
          cardinality: '1..1 (Obligatorio)',
          fileNamePattern: '{entidad}_F44_{periodo}_CONTROL.txt',
          description: 'Archivo de cifras de control y hash SHA-256',
          includeInRegulatoryDelivery: true,
          evidenceNote: 'Numeral 7.3',
        },
      ],
      packaging: 'ZIP',
      maxPackageSizeMb: 50,
      digitalSignatureRequired: true,
      digitalSignatureStandard: 'Firma XAdES-EPES con certificado institucional',
      encryptionRequired: true,
      encryptionPolicy: 'PGP / KMS institucional',
      encryptionDetail: 'Cifrado PGP llave pública del regulador',
      transmissionChannel: 'SFTP',
      namingConventionNotes: 'Sin espacios ni acentos; mayúsculas estrictas.',
      particularRestrictions: [
        'Ventana de envío hasta el quinto día hábil del mes siguiente',
        'No comprimir archivos vacíos sin registro de control',
      ],
      evidenceLevel: 'Explícito',
      documentLocation: 'Página 9, Sección 7',
      evidenceNote: 'Sección 7 especifica ZIP <= 50 MB, firma XAdES, PGP y SFTP.',
    },
    uninterpretedItems: [],
  };

  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: multiFileInterp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: [],
    responsibleUser: 'Arquitecto Regulatorio',
    deliveryChannels: INITIAL_DELIVERY_CHANNELS,
  });

  // Verify declarative multi-file & delivery fields populated cleanly
  assert.equal(applied.draft.composition.packaging, 'ZIP');
  assert.equal(applied.draft.composition.maxPackageBytes, 50 * 1024 * 1024);
  assert.equal(applied.draft.composition.packageMembers.length, 3);
  assert.deepEqual(
    applied.draft.composition.packageMembers.map((m) => m.role),
    ['Principal', 'Detalle', 'Control / Resumen']
  );
  assert.equal(
    applied.draft.signatureServiceRef,
    'Firma XAdES-EPES con certificado institucional'
  );
  assert.equal(applied.draft.encryptionPolicy, 'PGP / KMS institucional');
  const sftpChannel = INITIAL_DELIVERY_CHANNELS.find((c) =>
    c.protocol.toLowerCase().includes('sftp')
  );
  if (sftpChannel) {
    assert.equal(applied.draft.defaultDeliveryChannelId, sftpChannel.id);
  }
  assert.equal(
    (applied.draft.deliveryConditionsNote || '').includes('Entrega multiarchivo (3 archivo(s)'),
    true
  );
  assert.equal(
    (applied.draft.deliveryConditionsNote || '').includes('Empaquetado: ZIP (máx. 50 MB)'),
    true
  );
  assert.equal(
    (applied.draft.deliveryConditionsNote || '').includes('Ventana de envío'),
    true
  );
});

// ============================================================================
// INCREMENTO 3 — REUTILIZACIÓN INTELIGENTE, HERENCIA Y COMPATIBILIDAD
// ============================================================================

test('Incremento 3 — Prueba A: Similitud estructural detecta estructuras equivalentes con nombres parcialmente distintos y separa similitud, compatibilidad y equivalencia normativa', () => {
  const baseCsv = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  assert.ok(baseCsv, 'Seed output OUT-CSV-DEMO-A debe existir');

  // Construct an equivalent CSV structure with partially renamed technical names and another regulator/country
  const renamedFields: StructureField[] = [
    {
      ...baseCsv.fields[0],
      id: 'Q-F1',
      technicalName: 'fecha_corte',
      label: 'Fecha de corte del reporte',
    },
    {
      ...baseCsv.fields[1],
      id: 'Q-F2',
      technicalName: 'id_obligacion',
      label: 'Identificador de obligación',
    },
    {
      ...baseCsv.fields[2],
      id: 'Q-F3',
      technicalName: 'razon_social',
      label: 'Nombre o razón social del titular',
    },
    {
      ...baseCsv.fields[3],
      id: 'Q-F4',
      technicalName: 'saldo_capital',
      label: 'Importe de saldo de capital',
    },
  ];

  const report = findSimilarReusableOutputs({
    query: {
      name: 'Reporte de Cartera Mensual Equivalente',
      purpose: 'Entrega CSV mensual de saldos de cartera de crédito',
      jurisdiction: 'Perú',
      regulator: 'SBS Perú',
      family: 'CSV',
      composition: {
        encoding: baseCsv.composition.encoding,
        delimiter: baseCsv.composition.delimiter,
        decimalSeparator: baseCsv.composition.decimalSeparator,
        includeHeader: baseCsv.composition.includeHeader,
      },
      fields: renamedFields,
      validationRules: baseCsv.validationRules,
    },
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
    outputTypes: INITIAL_OUTPUT_TYPES,
    associations: INITIAL_ASSOCIATIONS,
    formats: INITIAL_REGULATORY_FORMATS,
    dataContracts: INITIAL_DATA_CONTRACTS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
  });

  assert.equal(report.semanticAnalysisMode, 'Determinista estructural');
  assert.ok(report.candidates.length >= 1, 'Debe detectar al menos una salida candidata');

  const csvCandidate = report.candidates.find((c) => c.output.id === 'OUT-CSV-DEMO-A');
  assert.ok(csvCandidate, 'Debe detectar OUT-CSV-DEMO-A pese a nombres parcialmente distintos');
  assert.equal(csvCandidate.similarityScore >= 65, true, `Similitud esperada >= 65%, obtenida ${csvCandidate.similarityScore}%`);
  assert.equal(csvCandidate.matchedFields.length >= 3, true, 'Debe emparejar al menos 3 de 4 campos renombrados');
  assert.equal(
    csvCandidate.matchedFields.some((mf) => mf.queryFieldName === 'fecha_corte' && mf.candidateFieldName === 'fecha'),
    true,
    'Debe emparejar semánticamente fecha_corte con fecha'
  );
  assert.equal(
    csvCandidate.matchedFields.some((mf) => mf.queryFieldName === 'saldo_capital' && mf.candidateFieldName === 'importe'),
    true,
    'Debe emparejar semánticamente saldo_capital con importe'
  );

  // Clear separation: high similarity + technical compatibility does NOT imply normative equivalence across different regulator/jurisdiction
  assert.notEqual(
    csvCandidate.normativeEquivalence,
    'Equivalente (mismo organismo y formato)',
    'Alta similitud entre distinto regulador/jurisdicción no puede declarar equivalencia normativa automática'
  );
  assert.equal(csvCandidate.matches.length > 0, true);
  assert.equal(csvCandidate.differences.length > 0, true);
  assert.equal(csvCandidate.operationAlternatives.length, 5, 'Debe explicar las 5 alternativas de reutilización');

  // Verify generateTotaliaFormatRecommendations also integrates structuralAnalysis cleanly
  const csvAssoc = INITIAL_ASSOCIATIONS.find((a) => a.configuredOutputId === 'OUT-CSV-DEMO-A')!;
  const targetFormat = INITIAL_REGULATORY_FORMATS.find((f) => f.id === csvAssoc.formatId)!;
  assert.ok(targetFormat, 'Debe existir el formato regulatorio CSV asociado a OUT-CSV-DEMO-A');
  const totaliaRec = generateTotaliaFormatRecommendations({
    format: targetFormat,
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
    outputTypes: INITIAL_OUTPUT_TYPES,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    associations: INITIAL_ASSOCIATIONS,
    dataContracts: INITIAL_DATA_CONTRACTS,
    allFormats: INITIAL_REGULATORY_FORMATS,
  });
  assert.ok(totaliaRec.similarityReport);
  assert.ok(totaliaRec.reusableOutputs.length > 0);
  assert.ok(totaliaRec.reusableOutputs[0].structuralAnalysis);
});

test('Incremento 3 — Prueba B: Reutilización desde TOTALiA® presenta candidata existente antes de crear nueva salida', () => {
  const annexInterp: NormativeAnnexInterpretation = {
    sourceFileName: 'Anexo_Cartera_Consolidada_2026.pdf',
    sourceKind: 'pdf',
    summary: 'Anexo técnico CSV para reporte consolidado de obligaciones de cartera.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Anexo Técnico Cartera Consolidada',
      normativeReference: 'Circular Externa 099-2026',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F-999-DEMO',
      formatName: 'Reporte Consolidado de Cartera',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Establecimientos Bancarios'],
    },
    suggestedOutputConfig: {
      outputName: 'Reporte Consolidado Cartera SFC',
      outputCode: 'SFC-CART-999',
      description: 'Salida CSV delimitada por punto y coma con fecha, identificador, nombre e importe.',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_F999_{periodo}.csv',
      delimiter: ';',
      decimalSeparator: ',',
      includeHeader: true,
      includeFooter: false,
      includeControlTotals: false,
      emptyDatasetPolicy: 'Bloquear generación',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: true,
      hasFooterControlRecord: false,
    },
    suggestedFields: [
      {
        technicalName: 'fecha_corte',
        label: 'Fecha de Corte',
        description: 'Fecha de corte en formato dd-MM-yyyy',
        recordSection: 'Detalle',
        dataType: 'Fecha',
        length: 10,
        formatMask: 'dd-MM-yyyy',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Pág. 1',
        evidenceNote: 'Numeral 2.1',
      },
      {
        technicalName: 'identificador',
        label: 'ID Obligación',
        description: 'Identificador numérico con ceros a la izquierda',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 6,
        formatMask: '000000',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Pág. 1',
        evidenceNote: 'Numeral 2.2',
      },
      {
        technicalName: 'nombre_cliente',
        label: 'Nombre Cliente',
        description: 'Razón social o nombre completo',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 60,
        formatMask: '',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Pág. 2',
        evidenceNote: 'Numeral 2.3',
      },
      {
        technicalName: 'importe_saldo',
        label: 'Saldo Importe',
        description: 'Valor de saldo decimal con coma',
        recordSection: 'Detalle',
        dataType: 'Decimal',
        length: 18,
        precision: 18,
        scale: 2,
        formatMask: '0,00',
        paddingChar: 'Ninguno',
        alignment: 'Derecha',
        required: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Pág. 2',
        evidenceNote: 'Numeral 2.4',
      },
    ],
    suggestedValidations: [],
    uninterpretedItems: [],
  };

  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: annexInterp,
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    existingCodes: INITIAL_CONFIGURED_OUTPUTS.map((o) => o.code),
    responsibleUser: 'Analista Normativo',
    deliveryChannels: INITIAL_DELIVERY_CHANNELS,
  });

  // Before creating a new output, run similarity search with TOTALiA® semantic complement
  const similarity = findSimilarReusableOutputs({
    query: {
      name: applied.draft.name,
      purpose: applied.draft.purpose,
      jurisdiction: applied.draft.jurisdiction,
      regulator: applied.draft.regulator,
      outputTypeId: applied.draft.outputTypeId,
      family: 'CSV',
      composition: applied.draft.composition,
      fields: applied.draft.fields,
      validationRules: applied.draft.validationRules,
    },
    configuredOutputs: INITIAL_CONFIGURED_OUTPUTS,
    outputTypes: INITIAL_OUTPUT_TYPES,
    associations: INITIAL_ASSOCIATIONS,
    formats: INITIAL_REGULATORY_FORMATS,
    dataContracts: INITIAL_DATA_CONTRACTS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    semanticNoteFromTotalia: `Complemento semántico TOTALiA® (${annexInterp.sourceFileName}): estructura CSV de cartera.`,
  });

  assert.equal(similarity.semanticAnalysisMode, 'Determinista + complemento TOTALiA®');
  assert.ok(similarity.topRecommendation, 'TOTALiA® debe presentar una candidata reutilizable');
  assert.equal(similarity.topRecommendation!.output.id, 'OUT-CSV-DEMO-A');
  assert.equal(similarity.topRecommendation!.similarityScore >= 70, true);
  assert.equal(
    similarity.topRecommendation!.operationAlternatives.some((a) => a.operation === 'associate_by_reference'),
    true
  );
  assert.equal(
    similarity.topRecommendation!.operationAlternatives.some((a) => a.operation === 'derive_variant'),
    true
  );
});

test('Incremento 3 — Prueba C: Variante heredada conserva referencia base exacta, diferencias explícitas y detecta ciclos/base inexistente', () => {
  const base = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  assert.ok(base);

  // Derive controlled variant modifying ONLY allowed properties (label of protected field + param field + added auxiliary field)
  const variantFields: StructureField[] = base.fields.map((f) => {
    if (f.technicalName === 'fecha') {
      return { ...JSON.parse(JSON.stringify(f)), label: 'Fecha Corte (Etiqueta Variante)' };
    }
    if (f.protectionClass === 'Parametrizable') {
      return { ...JSON.parse(JSON.stringify(f)), length: f.length + 10 };
    }
    return JSON.parse(JSON.stringify(f));
  });
  variantFields.push({
    ...JSON.parse(JSON.stringify(base.fields[2])),
    id: 'FLD-VAR-EXTRA',
    order: variantFields.length + 1,
    technicalName: 'codigo_sucursal_interno',
    label: 'Código Sucursal Interno',
    protectionClass: 'Editable',
    required: false,
    nullable: true,
  });

  const variant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(base)),
    id: 'OUT-VAR-C-01',
    code: 'DEMO-CE-02-VAR',
    name: `${base.name} (Variante Sucursal)`,
    version: '1.0',
    status: 'Borrador',
    derivationType: 'Variante autorizada',
    baseOutputId: base.id,
    baseOutputVersion: base.version,
    fields: variantFields,
  };
  variant.variantInheritance = buildVariantInheritanceSpec(base, variant, '2026-11-26 10:00');

  assert.equal(variant.variantInheritance.baseOutputId, base.id);
  assert.equal(variant.variantInheritance.baseOutputVersion, base.version);
  assert.equal(variant.variantInheritance.normativeProtectionEnforced, true);

  const inheritedCount = variant.variantInheritance.fieldOverrides.filter(
    (fo) => fo.origin === 'Heredado'
  ).length;
  const modifiedCount = variant.variantInheritance.fieldOverrides.filter(
    (fo) => fo.origin === 'Modificado en variante'
  ).length;
  const addedCount = variant.variantInheritance.fieldOverrides.filter(
    (fo) => fo.origin === 'Agregado en variante'
  ).length;

  assert.equal(inheritedCount >= 2, true, 'Debe preservar campos heredados sin duplicar cambios');
  assert.equal(modifiedCount >= 1, true, 'Debe identificar explícitamente los campos modificados en la variante');
  assert.equal(addedCount, 1, 'Debe identificar explícitamente el campo agregado en la variante');

  const integrityOk = validateVariantIntegrity(
    variant,
    [...INITIAL_CONFIGURED_OUTPUTS, variant],
    INITIAL_OUTPUT_TYPES
  );
  assert.equal(integrityOk.isValid, true);
  assert.equal(integrityOk.hasCycle, false);
  assert.equal(integrityOk.hasMissingBase, false);
  assert.equal(integrityOk.resolvedBase?.id, base.id);

  // Missing base reference must be flagged as blocking error
  const orphanVariant: ConfiguredOutput = {
    ...variant,
    id: 'OUT-VAR-ORPHAN',
    baseOutputId: 'OUT-INEXISTENTE-999',
    variantInheritance: {
      ...variant.variantInheritance,
      baseOutputId: 'OUT-INEXISTENTE-999',
    },
  };
  const missingBaseCheck = validateVariantIntegrity(
    orphanVariant,
    [...INITIAL_CONFIGURED_OUTPUTS, orphanVariant],
    INITIAL_OUTPUT_TYPES
  );
  assert.equal(missingBaseCheck.isValid, false);
  assert.equal(missingBaseCheck.hasMissingBase, true);
  assert.equal(
    missingBaseCheck.issues.some((i) => i.code === 'MISSING_BASE' && i.severity === 'Bloqueante'),
    true
  );

  // Dependency cycle (A -> B -> A) must be detected and blocked
  const cycleA: ConfiguredOutput = {
    ...variant,
    id: 'OUT-CYCLE-A',
    code: 'CYCLE-A',
    baseOutputId: 'OUT-CYCLE-B',
    variantInheritance: { ...variant.variantInheritance, baseOutputId: 'OUT-CYCLE-B' },
  };
  const cycleB: ConfiguredOutput = {
    ...variant,
    id: 'OUT-CYCLE-B',
    code: 'CYCLE-B',
    baseOutputId: 'OUT-CYCLE-A',
    variantInheritance: { ...variant.variantInheritance, baseOutputId: 'OUT-CYCLE-A' },
  };
  const cycleCheck = validateVariantIntegrity(
    cycleA,
    [...INITIAL_CONFIGURED_OUTPUTS, cycleA, cycleB],
    INITIAL_OUTPUT_TYPES
  );
  assert.equal(cycleCheck.isValid, false);
  assert.equal(cycleCheck.hasCycle, true);
  assert.equal(
    cycleCheck.issues.some((i) => i.code === 'CYCLE_DETECTED' && i.severity === 'Bloqueante'),
    true
  );
});

test('Incremento 3 — Prueba D: Protección normativa bloquea alterar/eliminar campos o reglas protegidas en variantes regulatorias, pero NO bloquea salidas personalizadas no regulatorias', () => {
  const base = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const protectedField = base.fields.find((f) => f.protectionClass === 'Normativa protegida')!;
  const protectedRule = base.validationRules.find((r) => r.isNormativeProtected)!;
  assert.ok(protectedField, 'Debe existir al menos un campo Normativa protegida en OUT-CSV-DEMO-A');
  assert.ok(protectedRule, 'Debe existir al menos una regla normativa protegida en OUT-CSV-DEMO-A');

  const regVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(base)),
    id: 'OUT-VAR-PROT-01',
    code: 'DEMO-CE-02-VPROT',
    name: 'Variante Regulatoria Protegida',
    version: '1.0',
    status: 'Borrador',
    derivationType: 'Variante autorizada',
    baseOutputId: base.id,
    baseOutputVersion: base.version,
  };

  // 1. Mutating protected field structural property (length & required) must be REJECTED
  const mutatedFieldVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(regVariant)),
    fields: regVariant.fields.map((f) =>
      f.id === protectedField.id ? { ...f, length: f.length + 5, required: false } : f
    ),
  };
  const fieldCheck = validateVariantNormativeProtection({
    candidateOutput: mutatedFieldVariant,
    baseOutput: base,
  });
  assert.equal(fieldCheck.allowed, false);
  assert.equal(fieldCheck.enforced, true);
  assert.equal(fieldCheck.violations.length >= 1, true);
  assert.equal(fieldCheck.violations[0].targetName, protectedField.technicalName);
  assert.equal(
    fieldCheck.violations[0].requiredProcedure.includes('revisión normativa'),
    true
  );

  // 2. Deleting a Normativa protegida field must be REJECTED
  const deletedFieldVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(regVariant)),
    fields: regVariant.fields.filter((f) => f.id !== protectedField.id),
  };
  const deleteCheck = validateVariantNormativeProtection({
    candidateOutput: deletedFieldVariant,
    baseOutput: base,
  });
  assert.equal(deleteCheck.allowed, false);
  assert.equal(deleteCheck.violations[0].attemptedAction, 'Eliminar');

  // 3. Disabling or deleting an isNormativeProtected rule must be REJECTED
  const disabledRuleVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(regVariant)),
    validationRules: regVariant.validationRules.map((r) =>
      r.id === protectedRule.id ? { ...r, enabled: false } : r
    ),
  };
  const ruleCheck = validateVariantNormativeProtection({
    candidateOutput: disabledRuleVariant,
    baseOutput: base,
  });
  assert.equal(ruleCheck.allowed, false);
  assert.equal(ruleCheck.violations[0].targetKind, 'validation');
  assert.equal(ruleCheck.violations[0].attemptedAction, 'Deshabilitar regla');

  // 4. Allowed modification (only label on protected field) must SUCCEED
  const allowedLabelVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(regVariant)),
    fields: regVariant.fields.map((f) =>
      f.id === protectedField.id ? { ...f, label: 'Etiqueta Operativa Permitida' } : f
    ),
  };
  const allowedCheck = validateVariantNormativeProtection({
    candidateOutput: allowedLabelVariant,
    baseOutput: base,
  });
  assert.equal(allowedCheck.allowed, true);
  assert.equal(allowedCheck.violations.length, 0);

  // 5. Custom NON-REGULATORY output must NEVER receive artificial regulatory locks
  const customBase: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(base)),
    id: 'OUT-CUSTOM-BASE',
    code: 'CUST-INT-01',
    name: 'Extracto Interno Personalizado',
    regulator: NO_REGULATOR_LABEL,
    purpose: 'Salida personalizada no regulatoria de conciliación interna',
  };
  assert.equal(isRegulatoryConfiguredOutput(customBase), false);

  const customVariant: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(customBase)),
    id: 'OUT-CUSTOM-VAR',
    code: 'CUST-INT-01-VAR',
    derivationType: 'Variante autorizada',
    baseOutputId: customBase.id,
    baseOutputVersion: customBase.version,
    fields: customBase.fields.map((f) =>
      f.id === protectedField.id ? { ...f, length: 50, required: false } : f
    ),
  };
  const customCheck = validateVariantNormativeProtection({
    candidateOutput: customVariant,
    baseOutput: customBase,
  });
  assert.equal(customCheck.allowed, true, 'Salida personalizada no regulatoria no debe sufrir bloqueos normativos');
  assert.equal(customCheck.isRegulatoryVariant, false);
});

test('Incremento 3 — Prueba E: Publicar nueva revisión de base NO altera automáticamente variantes ni asociaciones, y la adopción de base exige comparación explícita', () => {
  const baseV14 = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  assert.equal(baseV14.version, '1.4');

  // Active associations pointing to base v1.4
  const activeAssocsBefore = INITIAL_ASSOCIATIONS.filter(
    (a) => a.configuredOutputId === baseV14.id
  );
  assert.ok(activeAssocsBefore.length >= 1, 'Debe haber asociaciones activas sobre OUT-CSV-DEMO-A');

  // Derive variant on v1.4 with custom label + custom auxiliary field
  const variantV1: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(baseV14)),
    id: 'OUT-VAR-E-01',
    code: 'DEMO-CE-02-VARE',
    name: 'Variante Controlada Prueba E',
    version: '1.0',
    status: 'Borrador',
    derivationType: 'Variante autorizada',
    baseOutputId: baseV14.id,
    baseOutputVersion: baseV14.version,
    fields: [
      ...baseV14.fields.map((f) =>
        f.technicalName === 'fecha'
          ? { ...JSON.parse(JSON.stringify(f)), label: 'Fecha Corte Personalizada E' }
          : JSON.parse(JSON.stringify(f))
      ),
      {
        ...JSON.parse(JSON.stringify(baseV14.fields[2])),
        id: 'FLD-VAR-E-AUX',
        order: baseV14.fields.length + 1,
        technicalName: 'centro_costo_local',
        label: 'Centro de Costo Local',
        protectionClass: 'Editable',
        required: false,
        nullable: true,
      },
    ],
  };
  variantV1.variantInheritance = buildVariantInheritanceSpec(baseV14, variantV1, '2026-11-26 11:00');

  // Publish new base revision v1.5 (adds a new normative field + changes importe length)
  const baseV15: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(baseV14)),
    id: 'OUT-CSV-DEMO-A-V15',
    version: '1.5',
    status: 'Publicada',
    derivationType: 'Revisión',
    baseOutputId: baseV14.id,
    baseOutputVersion: baseV14.version,
    fields: [
      ...baseV14.fields.map((f) =>
        f.technicalName === 'importe'
          ? { ...JSON.parse(JSON.stringify(f)), length: 20, precision: 20 }
          : JSON.parse(JSON.stringify(f))
      ),
      {
        ...JSON.parse(JSON.stringify(baseV14.fields[1])),
        id: 'FLD-BASE-V15-MONEDA',
        order: baseV14.fields.length + 1,
        technicalName: 'codigo_moneda_iso',
        label: 'Código Moneda ISO',
        length: 3,
        protectionClass: 'Normativa protegida',
        required: true,
        nullable: false,
      },
    ],
  };

  const catalogWithV15 = [...INITIAL_CONFIGURED_OUTPUTS, baseV15, variantV1];

  // 1. Existing variant and associations remain untouched on v1.4
  assert.equal(variantV1.baseOutputId, baseV14.id);
  assert.equal(variantV1.baseOutputVersion, '1.4');
  for (const assoc of activeAssocsBefore) {
    assert.equal(assoc.configuredOutputVersion, '1.4');
    const resolved = resolveExactOutputForAssociation(assoc, catalogWithV15);
    assert.equal(resolved.output?.id, baseV14.id);
  }

  // 2. validateVariantIntegrity informs about newerPublishedBase (v1.5) WITHOUT mutating the variant
  const integrity = validateVariantIntegrity(variantV1, catalogWithV15, INITIAL_OUTPUT_TYPES);
  assert.equal(integrity.isValid, true);
  assert.equal(integrity.newerPublishedBase?.id, baseV15.id);
  assert.equal(integrity.newerPublishedBase?.version, '1.5');
  assert.equal(
    integrity.issues.some((i) => i.code === 'NEWER_BASE_AVAILABLE' && i.severity === 'Advertencia'),
    true
  );

  // 3. Explicit comparison detects base changes and preserved variant overrides
  const compatReport = compareVariantWithBaseVersion({
    variant: variantV1,
    currentBase: baseV14,
    candidateNewBase: baseV15,
    outputTypes: INITIAL_OUTPUT_TYPES,
  });
  assert.equal(compatReport.compatible, true);
  assert.equal(compatReport.candidateBaseVersion, '1.5');
  assert.equal(
    compatReport.changes.some((c) => c.target === 'codigo_moneda_iso'),
    true,
    'Debe informar el nuevo campo agregado en base v1.5'
  );
  assert.equal(
    compatReport.changes.some((c) => c.target === 'importe'),
    true,
    'Debe informar el cambio de longitud en importe'
  );
  assert.equal(
    compatReport.preservedVariantOverrides.some((p) => p.includes('centro_costo_local')),
    true,
    'Debe indicar que se conservará el campo auxiliar agregado en la variante'
  );

  // 4. Explicit adoption updates base reference to v1.5 while preserving allowed variant customizations
  const adoptedVariant = applyNewBaseToVariant({
    variant: variantV1,
    currentBase: baseV14,
    newBase: baseV15,
    responsibleUser: 'Arquitecto Regulatorio',
    nowDate: '2026-11-26',
    nowDateTime: '2026-11-26 12:00',
  });
  assert.equal(adoptedVariant.baseOutputId, baseV15.id);
  assert.equal(adoptedVariant.baseOutputVersion, '1.5');
  assert.equal(adoptedVariant.variantInheritance?.baseOutputVersion, '1.5');
  assert.equal(
    adoptedVariant.fields.some((f) => f.technicalName === 'codigo_moneda_iso'),
    true,
    'Debe incorporar el nuevo campo normativo de base v1.5'
  );
  assert.equal(
    adoptedVariant.fields.find((f) => f.technicalName === 'importe')?.length,
    20,
    'Debe actualizar la longitud normativa de importe a 20'
  );
  assert.equal(
    adoptedVariant.fields.find((f) => f.technicalName === 'fecha')?.label,
    'Fecha Corte Personalizada E',
    'Debe preservar la etiqueta funcional personalizada en la variante'
  );
  assert.equal(
    adoptedVariant.fields.some((f) => f.technicalName === 'centro_costo_local'),
    true,
    'Debe preservar el campo auxiliar agregado en la variante'
  );
});

test('Incremento 3 — Prueba F: Reutilización por referencia conserva ID+versión exactos, independencia de contexto DAQUE y no regresión en consumidores', () => {
  const sharedOutput = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  const sharedAssocs = INITIAL_ASSOCIATIONS.filter(
    (a) => a.configuredOutputId === sharedOutput.id
  );
  assert.equal(sharedAssocs.length >= 2, true, 'OUT-CSV-DEMO-A debe tener al menos 2 asociaciones consumidoras');

  // Verify each association shares the exact same ConfiguredOutput ID+version without duplicating definitions
  const [assoc1, assoc2] = sharedAssocs;
  assert.equal(assoc1.configuredOutputId, assoc2.configuredOutputId);
  assert.equal(assoc1.configuredOutputVersion, assoc2.configuredOutputVersion);
  assert.notEqual(assoc1.id, assoc2.id);

  // Verify independent context (environment / modality / format / DAQUE profile) validates uniformly via validateAssociationContext
  const fmt1 = INITIAL_REGULATORY_FORMATS.find((f) => f.id === assoc1.formatId)!;
  const tx1 = INITIAL_TRANSMISSION_TYPES.find((t) => t.id === assoc1.transmissionTypeId)!;
  const outType = INITIAL_OUTPUT_TYPES.find((t) => t.id === sharedOutput.outputTypeId)!;

  const ctxCheck = validateAssociationContext({
    format: fmt1,
    transmissionType: tx1,
    configuredOutput: sharedOutput,
    outputType: outType,
    entityType: assoc1.entityTypeScope,
    country: fmt1.country || fmt1.jurisdiction,
    existingAssociations: INITIAL_ASSOCIATIONS,
    currentAssociationId: assoc1.id,
    proposedStatus: assoc1.status === 'Retirada' ? 'Borrador' : assoc1.status,
    proposedModality: assoc1.modality,
    proposedEnvironment: assoc1.environment,
    proposedValidFrom: assoc1.validFrom,
    proposedValidTo: assoc1.validTo,
  });
  assert.equal(ctxCheck.isValid, true);

  // Publishing a revision v1.5 and adopting it ONLY on assoc1 must leave assoc2 strictly on v1.4
  const rev15: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(sharedOutput)),
    id: 'OUT-CSV-DEMO-A-REV15-F',
    version: '1.5',
    status: 'Publicada',
    derivationType: 'Revisión',
    baseOutputId: sharedOutput.id,
    baseOutputVersion: sharedOutput.version,
  };
  const allOutputs = [...INITIAL_CONFIGURED_OUTPUTS, rev15];

  const adoptValidation = validateVersionAdoptionInAssociation({
    association: assoc1,
    newVersion: '1.5',
    targetOutputId: rev15.id,
    configuredOutputs: allOutputs,
    regulatoryFormats: INITIAL_REGULATORY_FORMATS,
    transmissionTypes: INITIAL_TRANSMISSION_TYPES,
    outputTypes: INITIAL_OUTPUT_TYPES,
    existingAssociations: INITIAL_ASSOCIATIONS,
  });
  assert.equal(adoptValidation.canAdopt, true);
  assert.equal(adoptValidation.targetOutput?.id, rev15.id);
  assert.equal(
    adoptValidation.preservedConsumers.some((c) => c.id === assoc2.id),
    true,
    'Debe identificar que el consumidor hermano permanece sin modificación automática'
  );
});

