import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PACKAGE_DOCUMENTS,
  evaluateAnnexSufficiency,
  inferDocumentRoleFromFileName,
  validateImportPackage,
} from './annexSufficiency.ts';
import type { NormativeAnnexInterpretation } from './annexInterpreterTypes.ts';

function makeBaseInterpretation(
  overrides: Partial<NormativeAnnexInterpretation> = {}
): NormativeAnnexInterpretation {
  return {
    sourceFileName: 'anexo_circular_024.pdf',
    sourceKind: 'pdf',
    summary: 'Anexo normativo SFC Formato 240 en CSV delimitado por punto y coma.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Externa 024 - Anexo Técnico',
      normativeReference: 'CE-024-2026',
      documentVersion: 'v2.0',
      publicationDate: '2026-06-01',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F240',
      formatName: 'Operaciones de Tesorería',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: ['Bancos'],
    },
    suggestedOutputConfig: {
      outputName: 'SFC F240 Tesorería',
      outputCode: 'SFC_F240',
      description: 'Reporte mensual de tesorería',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      fileNamePattern: '{entidad}_F240_{periodo}.csv',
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
    suggestedSections: [
      {
        recordSection: 'Detalle',
        recordTypeCode: '',
        name: 'Detalle principal',
        evidenceLevel: 'Explícito',
      },
    ],
    suggestedFields: [
      {
        normativeOrder: 1,
        technicalName: 'codigo_entidad',
        label: 'Código Entidad',
        description: 'Código asignado por la SFC',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 6,
        formatMask: '',
        paddingChar: 'Ninguno',
        alignment: 'Izquierda',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, fila 1',
        evidenceNote: 'Explícito en anexo',
        pendingAttributes: [],
      },
      {
        normativeOrder: 2,
        technicalName: 'valor_operacion',
        label: 'Valor Operación',
        description: 'Monto en COP',
        recordSection: 'Detalle',
        dataType: 'Decimal',
        length: 18,
        precision: 18,
        scale: 2,
        formatMask: '',
        paddingChar: 'Ninguno',
        alignment: 'Derecha',
        required: true,
        requiredSpecified: true,
        defaultValue: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, fila 2',
        evidenceNote: 'Explícito en anexo',
        pendingAttributes: [],
      },
    ],
    suggestedValidations: [
      {
        name: 'Monto positivo',
        layer: 'Datos del formato (DAQUE)',
        targetFieldTechnicalName: 'valor_operacion',
        conditionExpression: 'valor_operacion > 0',
        severity: 'Bloqueante',
        diagnosticMessage: 'El monto debe ser positivo',
        evidenceLevel: 'Explícito',
        documentLocation: 'Sección 5',
        evidenceNote: 'Regla 5.1',
      },
    ],
    documentaryContradictions: [],
    uninterpretedItems: [],
    ...overrides,
  };
}

test('inferDocumentRoleFromFileName classifies official annex, technical doc, internal analysis, and samples', () => {
  assert.equal(
    inferDocumentRoleFromFileName('analisis_regulatorio_interno_sfc.docx', false),
    'Análisis regulatorio interno'
  );
  assert.equal(
    inferDocumentRoleFromFileName('diccionario_tecnico_campos.xlsx', false),
    'Documento técnico / especificación'
  );
  assert.equal(
    inferDocumentRoleFromFileName('diccionario_tecnico_campos.csv', false),
    'Documento técnico / especificación'
  );
  assert.equal(
    inferDocumentRoleFromFileName('archivo_ejemplo_salida.csv', false),
    'Plantilla / archivo de ejemplo'
  );
  assert.equal(
    inferDocumentRoleFromFileName('circular_externa_024.pdf', false),
    'Circular / instructivo'
  );
  assert.equal(
    inferDocumentRoleFromFileName('formato_240.pdf', false),
    'Anexo normativo oficial'
  );
  assert.equal(
    inferDocumentRoleFromFileName('anexo_complementario.pdf', true),
    'Documento técnico / especificación'
  );
});

test('validateImportPackage accepts multi-document + written context and detects Scenario A vs B readiness', () => {
  const res = validateImportPackage({
    documents: [
      {
        fileName: 'anexo_oficial.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 400_000,
        role: 'Anexo normativo oficial',
      },
      {
        fileName: 'diccionario_tecnico.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: 120_000,
        role: 'Documento técnico / especificación',
      },
      {
        fileName: 'analisis_interno.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 90_000,
        role: 'Análisis regulatorio interno',
      },
    ],
    writtenContext: 'Separador punto y coma, entrega mensual por SFTP.',
  });

  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.hasOfficialAnnex, true);
  assert.equal(res.hasInternalAnalysis, true);
  assert.equal(res.hasWrittenContext, true);
  assert.equal(res.canRunScenarioABComparison, true);
});

test('validateImportPackage accepts written-only specifications when sufficiently detailed and rejects empty input', () => {
  const emptyRes = validateImportPackage({
    documents: [],
    writtenContext: 'muy corto',
  });
  assert.equal(emptyRes.ok, false);
  assert.ok(emptyRes.errors[0].includes('al menos'));

  const writtenOnly = validateImportPackage({
    documents: [],
    writtenContext:
      'Reporte mensual SFC Colombia en formato CSV separado por punto y coma con campos codigo_entidad (texto 6), fecha_corte (YYYY-MM-DD) y saldo_total (decimal 18,2).',
  });
  assert.equal(writtenOnly.ok, true);
  assert.equal(writtenOnly.hasWrittenContext, true);
  assert.equal(writtenOnly.canRunScenarioABComparison, false);
});

test('evaluateAnnexSufficiency classifies complete coherent multi-source interpretation as Suficiente', () => {
  const interp = makeBaseInterpretation({
    additionalSources: [
      { fileName: 'anexo_circular_024.pdf', role: 'Anexo normativo oficial', kind: 'pdf' },
      { fileName: 'diccionario_tecnico.xlsx', role: 'Documento técnico / especificación', kind: 'excel' },
    ],
    writtenContextProvided: true,
  });

  const assessment = evaluateAnnexSufficiency(interp);
  assert.equal(assessment.status, 'Suficiente');
  assert.equal(assessment.coherenceIssues.length, 0);
  assert.equal(
    assessment.missingRequirements.filter((m) => m.impact === 'Bloqueante').length,
    0
  );
  assert.ok(assessment.foundItems.some((f) => f.area === 'Fuentes analizadas'));
  assert.ok(assessment.foundItems.some((f) => f.area === 'Estructura de campos y secciones'));
  assert.ok(assessment.formatRationale.includes('CSV'));
});

test('evaluateAnnexSufficiency flags Insuficiente when 0 fields are extracted and explains what was found vs what is missing', () => {
  const interp = makeBaseInterpretation({
    confidenceLevel: 'Baja',
    suggestedFields: [],
    suggestedValidations: [],
    uninterpretedItems: [
      {
        category: 'Campos y longitudes',
        aspect: 'Tabla de campos ausente',
        reason: 'El documento solo contiene considerandos legales sin anexo técnico.',
        recommendedAction: 'Adjuntar el anexo técnico con la definición de columnas.',
      },
    ],
  });

  const assessment = evaluateAnnexSufficiency(interp);
  assert.equal(assessment.status, 'Insuficiente');
  assert.ok(assessment.foundItems.some((f) => f.area === 'Jurisdicción y organismo receptor'));
  assert.ok(
    assessment.missingRequirements.some(
      (m) => m.impact === 'Bloqueante' && /campos/i.test(m.area)
    )
  );
});

test('evaluateAnnexSufficiency flags Parcial and coherence issues when TXT fixed-width lacks field lengths or CSV lacks delimiter', () => {
  const fixedWithoutLengths = makeBaseInterpretation({
    suggestedOutputConfig: {
      ...makeBaseInterpretation().suggestedOutputConfig,
      recommendedFamily: 'TXT',
      delimiter: 'Ancho fijo',
    },
    suggestedFields: [
      {
        ...makeBaseInterpretation().suggestedFields[0],
        length: 0,
        pendingAttributes: ['length'],
        evidenceLevel: 'Pendiente',
      },
    ],
  });

  const fixedAssessment = evaluateAnnexSufficiency(fixedWithoutLengths);
  assert.equal(fixedAssessment.status, 'Parcial');
  assert.ok(
    fixedAssessment.coherenceIssues.some((c) => /ancho fijo/i.test(c))
  );
  assert.ok(
    fixedAssessment.missingRequirements.some(
      (m) => m.impact === 'Bloqueante' && /longitudes/i.test(m.area)
    )
  );

  const csvWithoutDelimiter = makeBaseInterpretation({
    suggestedOutputConfig: {
      ...makeBaseInterpretation().suggestedOutputConfig,
      recommendedFamily: 'CSV',
      delimiter: 'Ancho fijo',
    },
  });

  const csvAssessment = evaluateAnnexSufficiency(csvWithoutDelimiter);
  assert.equal(csvAssessment.status, 'Parcial');
  assert.ok(csvAssessment.coherenceIssues.some((c) => /CSV/i.test(c)));
});

test('validateImportPackage allows up to 20 regulatory/technical documents and rejects 21', () => {
  assert.equal(MAX_PACKAGE_DOCUMENTS, 20);

  const twentyDocs = Array.from({ length: 20 }, (_, i) => ({
    fileName: i === 0 ? 'anexo_oficial.pdf' : `especificacion_${i}.txt`,
    mimeType: i === 0 ? 'application/pdf' : 'text/plain',
    sizeBytes: 150_000,
    role:
      i === 0
        ? ('Anexo normativo oficial' as const)
        : ('Documento técnico / especificación' as const),
  }));

  const ok20 = validateImportPackage({ documents: twentyDocs, writtenContext: '' });
  assert.equal(ok20.ok, true);
  assert.equal(ok20.errors.length, 0);

  const fail21 = validateImportPackage({
    documents: [
      ...twentyDocs,
      {
        fileName: 'extra_21.txt',
        mimeType: 'text/plain',
        sizeBytes: 10_000,
        role: 'Documento técnico / especificación',
      },
    ],
    writtenContext: '',
  });
  assert.equal(fail21.ok, false);
  assert.ok(fail21.errors[0].includes('20'));
});

