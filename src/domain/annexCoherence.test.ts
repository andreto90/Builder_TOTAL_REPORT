import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDocumentTextBudgets,
  reconcileAnnexOutputCoherence,
} from './annexCoherence.ts';
import {
  buildConfiguredOutputFromInterpretation,
  type NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import { INITIAL_OUTPUT_TYPES } from './seedData.ts';

function makePositionalMisclassifiedInterpretation(): NormativeAnnexInterpretation {
  return {
    sourceFileName: 'anexo_posicional_sfc_398.pdf',
    sourceKind: 'pdf',
    summary:
      'Anexo técnico de la SFC Colombia para el Formato 398. Exige archivo plano posicional de ancho fijo (.txt) con registro Tipo 1 (Cabecera), Tipo 2 (Detalle) y Tipo 9 (Cierre / Totales).',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Externa 019 — Anexo Técnico Formato 398',
      normativeReference: 'CE-019-2026',
      documentVersion: 'v3.0',
      publicationDate: '2026-04-15',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F398',
      formatName: 'Cartera Posicional',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos'],
    },
    suggestedOutputConfig: {
      outputName: 'SFC F398 Cartera Posicional',
      outputCode: 'SFC_F398',
      description: 'Reporte posicional de cartera SFC',
      // Deliberately incoherent model proposal: CSV + Ancho fijo + .csv extension + false header/footer flags
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_F398_{periodo}.csv',
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: false,
      includeFooter: false,
      includeControlTotals: false,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    // Deliberately empty sections even though fields declare Cabecera / Detalle / Cierre
    suggestedSections: [],
    suggestedFields: [
      {
        normativeOrder: 1,
        technicalName: 'tipo_registro_cab',
        label: 'Tipo Registro Cabecera',
        description: 'Constante 01',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        dataType: 'Texto',
        length: 0, // Missing length but explicit start/end positions
        startPosition: 1,
        endPosition: 2,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '01',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, Pos 1-2',
        evidenceNote: 'Explícito',
        pendingAttributes: ['length'],
      },
      {
        normativeOrder: 2,
        technicalName: 'codigo_entidad',
        label: 'Código Entidad',
        description: 'Código SFC',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        dataType: 'Texto',
        length: 6,
        startPosition: 1,
        endPosition: 6,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, Pos 1-6',
        evidenceNote: 'Explícito',
      },
      {
        normativeOrder: 3,
        technicalName: 'total_registros',
        label: 'Total Registros',
        description: 'Control de cierre',
        recordSection: 'Cierre / Totales',
        recordTypeCode: '09',
        dataType: 'Entero',
        length: 0,
        startPosition: 1,
        endPosition: 10,
        formatMask: '',
        paddingChar: '0',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 3, Pos 1-10',
        evidenceNote: 'Explícito',
        pendingAttributes: ['length'],
      },
    ],
    suggestedValidations: [],
    documentaryContradictions: [],
    uninterpretedItems: [],
  };
}

test('reconcileAnnexOutputCoherence aligns positional annex from CSV to TXT Ancho fijo, derives lengths, and rebuilds multi-record sections', () => {
  const input = makePositionalMisclassifiedInterpretation();
  const { interpretation, adjustments } = reconcileAnnexOutputCoherence(input);

  assert.equal(interpretation.suggestedOutputConfig.recommendedFamily, 'TXT');
  assert.equal(interpretation.suggestedOutputConfig.delimiter, 'Ancho fijo');
  assert.equal(
    interpretation.suggestedOutputConfig.fileNamePattern,
    '{entidad}_F398_{periodo}.txt'
  );
  assert.equal(interpretation.suggestedOutputConfig.hasHeaderRecord, true);
  assert.equal(interpretation.suggestedOutputConfig.hasFooterControlRecord, true);
  assert.equal(interpretation.suggestedOutputConfig.includeFooter, true);
  assert.equal(interpretation.suggestedOutputConfig.includeControlTotals, true);

  // Missing lengths derived from explicit startPosition/endPosition
  assert.equal(interpretation.suggestedFields[0].length, 2);
  assert.equal(interpretation.suggestedFields[0].pendingAttributes, undefined);
  assert.equal(interpretation.suggestedFields[2].length, 10);

  // Sections rebuilt in logical order: Cabecera -> Detalle -> Cierre / Totales
  assert.deepEqual(
    (interpretation.suggestedSections || []).map((s) => `${s.recordSection}:${s.recordTypeCode}`),
    ['Cabecera:01', 'Detalle:02', 'Cierre / Totales:09']
  );
  assert.ok(adjustments.length >= 2);
});

test('reconcileAnnexOutputCoherence resolves comma delimiter/decimal collision and XML delimiter mismatch', () => {
  const commaCollision: NormativeAnnexInterpretation = {
    ...makePositionalMisclassifiedInterpretation(),
    summary: 'Reporte CSV separado por comas.',
    suggestedOutputConfig: {
      ...makePositionalMisclassifiedInterpretation().suggestedOutputConfig,
      recommendedFamily: 'CSV',
      delimiter: ',',
      decimalSeparator: ',',
      fileNamePattern: '{entidad}_F100.csv',
    },
    suggestedFields: [
      {
        ...makePositionalMisclassifiedInterpretation().suggestedFields[1],
        startPosition: undefined,
        endPosition: undefined,
      },
    ],
  };

  const resCsv = reconcileAnnexOutputCoherence(commaCollision);
  assert.equal(resCsv.interpretation.suggestedOutputConfig.recommendedFamily, 'CSV');
  assert.equal(resCsv.interpretation.suggestedOutputConfig.delimiter, ',');
  assert.equal(resCsv.interpretation.suggestedOutputConfig.decimalSeparator, '.');

  const xmlMismatch: NormativeAnnexInterpretation = {
    ...commaCollision,
    summary: 'Reporte regulatorio en formato XML conforme a esquema XSD oficial.',
    suggestedOutputConfig: {
      ...commaCollision.suggestedOutputConfig,
      recommendedFamily: 'CSV',
      delimiter: ';',
      xmlRootElement: 'DeclaracionRegulatoria',
      fileNamePattern: '{entidad}_F100.xml',
    },
  };

  const resXml = reconcileAnnexOutputCoherence(xmlMismatch);
  assert.equal(resXml.interpretation.suggestedOutputConfig.recommendedFamily, 'XML');
  assert.equal(resXml.interpretation.suggestedOutputConfig.delimiter, 'N/A');
});

test('buildConfiguredOutputFromInterpretation applies reconciled TXT Ancho fijo draft and preserves sections without drift', () => {
  const applied = buildConfiguredOutputFromInterpretation({
    interpretation: makePositionalMisclassifiedInterpretation(),
    outputTypes: INITIAL_OUTPUT_TYPES,
    regulatoryFormats: [],
    existingCodes: [],
    responsibleUser: 'Arquitecto',
  });

  const matchedType = INITIAL_OUTPUT_TYPES.find((t) => t.id === applied.matchedOutputTypeId);
  assert.equal(matchedType?.family, 'TXT');
  assert.equal(applied.draft.composition.delimiter, 'Ancho fijo');
  assert.equal(applied.draft.txtParamsOverride?.mode, 'Ancho fijo');
  assert.equal(applied.draft.txtParamsOverride?.hasHeaderRecord, true);
  assert.equal(applied.draft.txtParamsOverride?.hasFooterControlRecord, true);
  assert.equal(applied.draft.sections?.length, 3);
  assert.equal(applied.draft.fields.length, 3);
  assert.equal(applied.draft.fields[0].length, 2);
  assert.equal(applied.draft.fields[2].length, 10);
});

test('computeDocumentTextBudgets supports up to 20 documents and prioritizes official annexes over sample files', () => {
  const roles = [
    'Anexo normativo oficial' as const,
    'Documento técnico / especificación' as const,
    'Análisis regulatorio interno' as const,
    ...Array.from({ length: 12 }, () => 'Documento técnico / especificación' as const),
    ...Array.from({ length: 5 }, () => 'Plantilla / archivo de ejemplo' as const),
  ];

  const budgets = computeDocumentTextBudgets(roles);
  assert.equal(budgets.length, 20);
  // Official annex gets strictly more budget than sample file
  assert.ok(budgets[0] > budgets[19]);
  // Every document gets at least the minimum floor
  assert.ok(budgets.every((b) => b >= 8_000));
});

test('reconcileAnnexOutputCoherence overrides LLM defaults using explicit sourceTexts and userNotes (delimiter, encoding, header, decimal, family)', () => {
  const base = makePositionalMisclassifiedInterpretation();
  const pipeIsoInterpretation: NormativeAnnexInterpretation = {
    ...base,
    sourceFileName: 'anexo_cartera_pipe.txt',
    summary: 'Reporte regulatorio de cartera mensual.',
    suggestedOutputConfig: {
      ...base.suggestedOutputConfig,
      recommendedFamily: 'CSV',
      delimiter: ';',
      encoding: 'UTF-8',
      includeHeader: true,
      decimalSeparator: '.',
      fileNamePattern: '{entidad}_CARTERA.csv',
    },
    suggestedFields: [
      {
        ...base.suggestedFields[1],
        startPosition: undefined,
        endPosition: undefined,
      },
    ],
  };

  const reconciled = reconcileAnnexOutputCoherence(pipeIsoInterpretation, {
    sourceTexts: [
      'ESPECIFICACION TECNICA OFICIAL: El archivo plano .txt deberá generarse en codificación ISO-8859-1, delimitado por pipe (|), sin fila de encabezados, usando coma decimal (,) para montos.',
    ],
    userNotes: 'Confirmar que el ente exige archivo .txt separado por | sin encabezados.',
    fileNames: ['anexo_cartera_pipe.txt'],
  });

  assert.equal(reconciled.interpretation.suggestedOutputConfig.recommendedFamily, 'TXT');
  assert.equal(reconciled.interpretation.suggestedOutputConfig.delimiter, '|');
  assert.equal(reconciled.interpretation.suggestedOutputConfig.encoding, 'ISO-8859-1');
  assert.equal(reconciled.interpretation.suggestedOutputConfig.includeHeader, false);
  assert.equal(reconciled.interpretation.suggestedOutputConfig.decimalSeparator, ',');
  assert.equal(
    reconciled.interpretation.suggestedOutputConfig.fileNamePattern,
    '{entidad}_CARTERA.txt'
  );
  assert.ok(reconciled.adjustments.length >= 4);
});

test('reconcileAnnexOutputCoherence reconciles UTF-8 con BOM and XML from raw annex text even when summary is generic', () => {
  const base = makePositionalMisclassifiedInterpretation();
  const genericSummaryInterp: NormativeAnnexInterpretation = {
    ...base,
    summary: 'Reporte de reporte regulatorio mensual.',
    suggestedOutputConfig: {
      ...base.suggestedOutputConfig,
      recommendedFamily: 'CSV',
      delimiter: ';',
      encoding: 'UTF-8',
      includeHeader: true,
      fileNamePattern: '{entidad}_F500.csv',
      xmlRootElement: '',
    },
    suggestedFields: [
      {
        ...base.suggestedFields[1],
        startPosition: undefined,
        endPosition: undefined,
      },
    ],
  };

  const bomCsv = reconcileAnnexOutputCoherence(genericSummaryInterp, {
    sourceTexts: [
      'Formato requerido: Archivo CSV delimitado por tabulador (\\t) con codificación UTF-8 con BOM y primera fila con nombres de columna.',
    ],
  });
  assert.equal(bomCsv.interpretation.suggestedOutputConfig.delimiter, '\t');
  assert.equal(bomCsv.interpretation.suggestedOutputConfig.encoding, 'UTF-8 con BOM');
  assert.equal(bomCsv.interpretation.suggestedOutputConfig.includeHeader, true);

  const xmlDoc = reconcileAnnexOutputCoherence(genericSummaryInterp, {
    sourceTexts: [
      'El reporte debe transmitirse como documento XML válido bajo esquema XSD oficial con etiqueta raíz <ReporteUIAF>.',
    ],
  });
  assert.equal(xmlDoc.interpretation.suggestedOutputConfig.recommendedFamily, 'XML');
  assert.equal(xmlDoc.interpretation.suggestedOutputConfig.delimiter, 'N/A');
  assert.equal(
    xmlDoc.interpretation.suggestedOutputConfig.fileNamePattern,
    '{entidad}_F500.xml'
  );
});

