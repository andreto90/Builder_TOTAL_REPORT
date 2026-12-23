import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildProcessedStructureCsvDictionaryExport,
  buildProcessedStructureJsonExport,
  buildProcessedStructureXlsxExport,
  type ProcessedStructureExportInput,
} from './structureExport.ts';
import type { NormativeAnnexInterpretation } from './annexInterpreterTypes.ts';
import type { StructureField } from './types.ts';

function makeTestField(overrides: Partial<StructureField> & Pick<StructureField, 'id' | 'order' | 'label' | 'technicalName' | 'dataType' | 'physicalType' | 'length'>): StructureField {
  return {
    description: '',
    recordSection: 'Detalle',
    lengthUnit: 'Caracteres',
    required: true,
    nullable: false,
    formatMask: '',
    defaultValue: '',
    paddingChar: ' ',
    alignment: 'Izquierda',
    overflowRule: 'Bloquear con error',
    protectionClass: 'Parametrizable',
    evidenceState: 'Sustento explícito',
    evidenceSourceRef: '',
    mapping: {
      transformationKind: 'Directo',
      sourceContractId: 'DC-001',
      sourceField: overrides.technicalName,
      expression: '',
      isParameterizedPoint: false,
      emptyTreatment: 'Error bloqueante',
    },
    ...overrides,
  };
}

function makeExportSampleInput(): ProcessedStructureExportInput {
  const interpretation: NormativeAnnexInterpretation = {
    sourceFileName: 'circular_019_sfc.pdf',
    sourceKind: 'pdf',
    summary: 'Anexo posicional SFC Formato 398.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Externa 019',
      normativeReference: 'CE-019-2026',
      documentVersion: 'v2.0',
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
      outputName: 'SFC Formato 398 Cartera',
      outputCode: 'SFC_F398',
      description: 'Salida posicional SFC',
      recommendedFamily: 'TXT',
      encoding: 'ISO-8859-1',
      fileNamePattern: '{entidad}_F398_{periodo}.txt',
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: false,
      includeFooter: true,
      includeControlTotals: true,
      emptyDatasetPolicy: 'Producir vacío válido',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: true,
      hasFooterControlRecord: true,
    },
    suggestedFields: [],
    suggestedValidations: [],
    documentaryContradictions: [],
    uninterpretedItems: [
      {
        aspect: 'Certificado de firma digital',
        category: 'Transmisión y nomenclatura',
        reason: 'El anexo no indica el algoritmo de firma.',
        recommendedAction: 'Confirmar con oficial de cumplimiento.',
      },
    ],
    sufficiencyAssessment: {
      status: 'Suficiente',
      summaryHeadline: 'Insumos completos para generar estructura posicional TXT.',
      formatRationale: 'El anexo exige TXT de ancho fijo ISO-8859-1.',
      coherenceSummary: 'Familia, codificación y secciones conciliadas al 100%.',
      coherenceIssues: [],
      foundItems: [{ area: 'Estructura', detail: 'Campos posicionales y secciones 01/02/09' }],
      missingRequirements: [],
    },
  };

  return {
    outputName: 'SFC Formato 398 Cartera',
    outputCode: 'SFC_F398',
    family: 'TXT',
    jurisdiction: 'Colombia',
    regulator: 'Superintendencia Financiera de Colombia (SFC)',
    fileNamePattern: '{entidad}_F398_{periodo}.txt',
    formatSettings: {
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: false,
      encoding: 'ISO-8859-1',
      quoteChar: '"',
      lineEnding: 'CRLF',
    },
    sections: [
      {
        id: 'SEC-1',
        name: 'Cabecera (01)',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        order: 1,
      },
      {
        id: 'SEC-2',
        name: 'Detalle (02)',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        order: 2,
      },
    ],
    fields: [
      makeTestField({
        id: 'F-1',
        order: 1,
        sectionId: 'SEC-1',
        recordSection: 'Cabecera',
        recordTypeCode: '01',
        label: 'Tipo Registro; Cabecera',
        technicalName: 'tipo_registro',
        dataType: 'Texto',
        physicalType: 'CHAR',
        length: 2,
        startPosition: 1,
        endPosition: 2,
        alignment: 'Derecha',
        paddingChar: '0',
        defaultValue: '01',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, Pos 1-2',
        description: 'Identificador de cabecera',
      }),
      makeTestField({
        id: 'F-2',
        order: 2,
        sectionId: 'SEC-2',
        recordSection: 'Detalle',
        recordTypeCode: '02',
        label: 'Saldo Capital',
        technicalName: 'saldo_capital',
        dataType: 'Decimal',
        physicalType: 'DECIMAL',
        length: 16,
        scale: 2,
        startPosition: 3,
        endPosition: 18,
        alignment: 'Derecha',
        paddingChar: '0',
        formatMask: '0.00',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 2, Pos 3-18',
        description: 'Saldo total de capital',
      }),
    ],
    validationRules: [
      {
        id: 'VAL-1',
        code: 'RV-001',
        name: 'Saldo positivo',
        layer: 'Datos del formato (DAQUE)',
        targetFieldOrRole: 'saldo_capital',
        severity: 'Bloqueante',
        isNormativeProtected: true,
        owner: 'Política de salida y entrega',
        conditionExpression: 'saldo_capital >= 0',
        diagnosticMessage: 'El saldo de capital no puede ser negativo.',
        enabled: true,
      },
    ],
    interpretation,
    exportedAtIso: '2026-12-22T14:00:00.000Z',
  };
}

test('buildProcessedStructureJsonExport generates complete structured JSON with normative traceability', () => {
  const artifact = buildProcessedStructureJsonExport(makeExportSampleInput());
  assert.equal(artifact.fileName, 'SFC_F398_estructura_procesada.json');
  assert.ok(artifact.mimeType.includes('application/json'));

  const parsed = JSON.parse(artifact.content);
  assert.equal(parsed.schemaVersion, '1.0');
  assert.equal(parsed.output.code, 'SFC_F398');
  assert.equal(parsed.output.family, 'TXT');
  assert.equal(parsed.output.formatParameters.delimiterRaw, 'Ancho fijo');
  assert.equal(parsed.output.formatParameters.encoding, 'ISO-8859-1');
  assert.equal(parsed.output.formatParameters.includeHeader, false);
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.fields.length, 2);
  assert.equal(parsed.fields[0].startPosition, 1);
  assert.equal(parsed.fields[0].endPosition, 2);
  assert.equal(parsed.validationRules.length, 1);
  assert.equal(parsed.validationRules[0].layer, 'Datos del formato (DAQUE)');
  assert.equal(parsed.normativeContext.normativeReference, 'CE-019-2026');
  assert.equal(parsed.uninterpretedItems.length, 1);
});

test('buildProcessedStructureCsvDictionaryExport outputs UTF-8 BOM semicolon CSV with proper quoting', () => {
  const artifact = buildProcessedStructureCsvDictionaryExport(makeExportSampleInput());
  assert.equal(artifact.fileName, 'SFC_F398_diccionario_estructura.csv');
  assert.ok(artifact.content.startsWith('\uFEFF'));

  const lines = artifact.content.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('Orden;Sección;Tipo Registro;Etiqueta;Nombre Técnico'));
  // Semicolon inside label must be safely quoted
  assert.ok(lines[1].includes('"Tipo Registro; Cabecera"'));
  assert.ok(lines[2].includes('saldo_capital'));
});

test('buildProcessedStructureXlsxExport adds formatted Vista_Previa_Estructura with sample data while preserving all existing sheets', () => {
  const input = makeExportSampleInput();
  const artifact = buildProcessedStructureXlsxExport({
    ...input,
    previewSampleRowCount: 13,
    previewThemeId: 'ice',
  });
  assert.equal(artifact.fileName, 'SFC_F398_estructura_procesada.xlsx');
  assert.ok(artifact.bytes instanceof Uint8Array);
  assert.ok(artifact.bytes.byteLength > 2000);

  const wb = XLSX.read(artifact.bytes, { type: 'array', cellStyles: true });
  assert.deepEqual(wb.SheetNames, [
    'Vista_Previa_Estructura',
    'Resumen_Salida',
    'Diccionario_Campos',
    'Validaciones',
    'Pendientes_Normativos',
  ]);

  // Verify Sheet 1: Vista_Previa_Estructura contains visible columns, 13 sample test rows, and serialized sample block
  const previewSheet = wb.Sheets['Vista_Previa_Estructura'];
  const previewRows = XLSX.utils.sheet_to_json<(string | number)[]>(previewSheet, {
    header: 1,
  });

  // Banner rows 0-1 + structured 4-row header (3..6)
  assert.ok(String(previewRows[0][0]).includes('Vista previa de estructura'));
  assert.equal(previewRows[3][0], '#');
  assert.ok(String(previewRows[3][1]).includes('#01'));
  assert.equal(previewRows[4][1], 'Tipo Registro; Cabecera');
  assert.equal(previewRows[4][2], 'Saldo Capital');
  assert.equal(previewRows[5][1], 'tipo_registro');
  assert.equal(previewRows[5][2], 'saldo_capital');

  // Verify 13 sample test rows exist starting at row index 7 with real generated test values
  assert.equal(previewRows[7][0], 1);
  assert.equal(previewRows[19][0], 13);
  assert.ok(String(previewRows[7][1]).trim().length > 0);
  assert.ok(String(previewRows[7][2]).trim().length > 0);

  // Verify serialized physical sample block appears beneath the table
  assert.ok(
    previewRows.some((r) => String(r[0] || '').includes('Muestra física serializada'))
  );

  // Verify formatting metadata (merges, column widths, row heights, autofilter)
  assert.ok(Array.isArray(previewSheet['!merges']) && previewSheet['!merges'].length >= 3);
  assert.ok(Array.isArray(previewSheet['!cols']) && previewSheet['!cols'].length === 3);
  assert.ok(previewSheet['!autofilter']);

  // Verify existing Sheet 2: Resumen_Salida preserved
  const summaryRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Resumen_Salida'], {
    header: 1,
  });
  assert.ok(summaryRows.some((r) => r[0] === 'Familia técnica' && r[1] === 'TXT'));
  assert.ok(summaryRows.some((r) => r[0] === 'Codificación' && r[1] === 'ISO-8859-1'));
  assert.ok(
    summaryRows.some(
      (r) => r[0] === 'Tema visual de vista previa' && r[1] === 'Azul institucional tenue'
    )
  );

  // Verify existing Sheet 3: Diccionario_Campos preserved
  const fieldRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Diccionario_Campos'], {
    header: 1,
  });
  assert.ok(fieldRows.some((r) => r[4] === 'tipo_registro'));
  assert.ok(fieldRows.some((r) => r[4] === 'saldo_capital'));

  // Verify existing Sheets 4 & 5 preserved
  const valRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Validaciones'], {
    header: 1,
  });
  assert.ok(valRows.some((r) => r[0] === 'RV-001'));

  const pendingRows = XLSX.utils.sheet_to_json<string[]>(
    wb.Sheets['Pendientes_Normativos'],
    { header: 1 }
  );
  assert.ok(pendingRows.some((r) => r[0] === 'Certificado de firma digital'));
});

test('buildProcessedStructureXlsxExport respects on-screen visibleFields order/subset while keeping full Diccionario_Campos', () => {
  const input = makeExportSampleInput();
  // Suppose the user filtered the on-screen preview to only the second field
  const artifact = buildProcessedStructureXlsxExport({
    ...input,
    visibleFields: [input.fields[1]],
    previewSampleRowCount: 8,
    previewThemeId: 'dark',
    previewFilterNote: 'Sección Detalle',
  });

  const wb = XLSX.read(artifact.bytes, { type: 'array', cellStyles: true });
  const previewRows = XLSX.utils.sheet_to_json<(string | number)[]>(
    wb.Sheets['Vista_Previa_Estructura'],
    { header: 1 }
  );

  // Only the visible field appears in Vista_Previa_Estructura (index col + 1 visible col)
  assert.equal(previewRows[4][1], 'Saldo Capital');
  assert.equal(previewRows[4][2], undefined);
  assert.ok(String(previewRows[1][0]).includes('Vista: Sección Detalle'));
  // 8 sample rows (row indices 7..14)
  assert.equal(previewRows[7][0], 1);
  assert.equal(previewRows[14][0], 8);

  // Diccionario_Campos still preserves ALL 2 fields of the output
  const dictRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Diccionario_Campos'], {
    header: 1,
  });
  assert.ok(dictRows.some((r) => r[4] === 'tipo_registro'));
  assert.ok(dictRows.some((r) => r[4] === 'saldo_capital'));
});
