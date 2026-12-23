import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWizardLiveOutputPreview,
  buildWizardPreviewExportPayload,
  computeRecommendedPreviewRows,
  evaluateColumnPreviewQuality,
  extractFormatSettingsFromDraft,
  getColumnTypeBadgeMeta,
  getDefaultWizardFormatSettings,
  reorderWizardFields,
} from './wizardStructurePreview.ts';
import { buildQuickOutputDefaults } from './engine.ts';
import { INITIAL_OUTPUT_TYPES } from './seedData.ts';

const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT')!;
const xmlType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'XML')!;

test('reorderWizardFields moves columns vertically, updates correlative order, and preserves normative evidence', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Cartera Demo',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  // Simulate TOTALiA annex provenance on one of the fields
  const annexFields = draft.fields.map((f, idx) =>
    idx === 3
      ? {
          ...f,
          evidenceLevel: 'Explícito' as const,
          sourceDocId: 'DOC-ANNEX-01',
          protectionClass: 'Normativa protegida' as const,
        }
      : f
  );

  // Move column index 3 (4th column) to index 0 (1st column)
  const reordered = reorderWizardFields(annexFields, 3, 0, {
    family: 'CSV',
    delimiter: ';',
  });

  assert.equal(reordered.length, annexFields.length);
  assert.equal(reordered[0].technicalName, annexFields[3].technicalName);
  assert.equal(reordered[0].order, 1);
  assert.equal(reordered[0].evidenceLevel, 'Explícito');
  assert.equal(reordered[0].sourceDocId, 'DOC-ANNEX-01');
  assert.equal(reordered[0].protectionClass, 'Normativa protegida');
  assert.deepEqual(
    reordered.map((f) => f.order),
    [1, 2, 3, 4, 5]
  );
  // Original array must remain untouched (immutable)
  assert.equal(annexFields[0].technicalName, draft.fields[0].technicalName);
});

test('reorderWizardFields recalculates contiguous fixed-width positions when moving columns in Ancho fijo mode', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Reporte TXT Posicional',
    outputType: txtType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const reordered = reorderWizardFields(draft.fields, 0, 2, {
    family: 'TXT',
    delimiter: 'Ancho fijo',
  });

  assert.equal(reordered[0].startPosition, 1);
  for (let i = 1; i < reordered.length; i++) {
    const prev = reordered[i - 1];
    const curr = reordered[i];
    assert.equal(curr.startPosition, (prev.endPosition || 0) + 1);
    assert.equal(curr.endPosition, (curr.startPosition || 1) + curr.length - 1);
  }
});

test('buildWizardLiveOutputPreview updates delimiter and column sequence in real time for CSV/TXT', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Reporte Delimitado',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const settingsPipe = {
    ...getDefaultWizardFormatSettings(csvType),
    delimiter: '|' as const,
    includeHeader: true,
    decimalSeparator: ',' as const,
  };

  const previewBefore = buildWizardLiveOutputPreview({
    fields: draft.fields,
    family: 'CSV',
    settings: settingsPipe,
    sampleRowCount: 3,
  });

  assert.equal(previewBefore.mode, 'delimited');
  assert.ok(previewBefore.headerLine);
  assert.equal(
    previewBefore.headerLine,
    draft.fields.map((f) => f.technicalName).join('|')
  );
  assert.equal(previewBefore.rows.length, 3);
  assert.equal(previewBefore.rows[0].serializedLine.split('|').length, draft.fields.length);
  // Decimal separator ',' must appear in decimal column
  const decimalIdx = draft.fields.findIndex((f) => f.dataType === 'Decimal');
  if (decimalIdx >= 0) {
    assert.ok(previewBefore.rows[0].cells[decimalIdx].rawValue.includes(','));
  }

  // Reorder columns: move last column to first position
  const movedFields = reorderWizardFields(draft.fields, draft.fields.length - 1, 0, {
    family: 'CSV',
    delimiter: '|',
  });

  const previewAfter = buildWizardLiveOutputPreview({
    fields: movedFields,
    family: 'CSV',
    settings: { ...settingsPipe, delimiter: '\t' },
    sampleRowCount: 3,
  });

  assert.equal(
    previewAfter.headerLine,
    movedFields.map((f) => f.technicalName).join('\t')
  );
  assert.equal(previewAfter.rows[0].cells[0].technicalName, movedFields[0].technicalName);
  assert.equal(previewAfter.separatorTokenSymbol, '⇥');
});

test('buildWizardLiveOutputPreview renders fixed-width padded slices and character ruler for TXT Ancho fijo', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Anexo TXT',
    outputType: txtType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const preview = buildWizardLiveOutputPreview({
    fields: draft.fields,
    family: 'TXT',
    settings: getDefaultWizardFormatSettings(txtType),
    sampleRowCount: 2,
  });

  assert.equal(preview.mode, 'fixed-width');
  assert.ok(preview.characterRuler.length > 0);
  assert.equal(preview.rows.length, 2);
  const expectedRowLen = preview.headerTokens.reduce((sum, t) => sum + t.width, 0);
  assert.equal(preview.rows[0].serializedLine.length, expectedRowLen);
});

test('buildWizardLiveOutputPreview renders XML elements in column order and extractFormatSettingsFromDraft preserves TOTALiA settings', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Anexo XML',
    outputType: xmlType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const preview = buildWizardLiveOutputPreview({
    fields: draft.fields,
    family: 'XML',
    settings: getDefaultWizardFormatSettings(xmlType),
    sampleRowCount: 2,
  });

  assert.equal(preview.mode, 'xml');
  assert.ok(preview.rows[0].serializedLine.startsWith('<Registro>'));
  assert.ok(preview.rows[0].serializedLine.includes(`<${draft.fields[0].technicalName}>`));

  const annexCsvDraft = {
    ...buildQuickOutputDefaults({
      name: 'TOTALiA Annex CSV',
      outputType: csvType,
      existingCodes: [],
      starterMode: 'five',
      responsibleUser: 'Tester',
      defaultContractId: 'DC-CARTERA-01',
      defaultChannelId: 'CHAN-MANUAL-01',
    }),
    composition: {
      ...draft.composition,
      delimiter: '|' as const,
      decimalSeparator: ',' as const,
      includeHeader: false,
      encoding: 'ISO-8859-1' as const,
    },
  };

  const extracted = extractFormatSettingsFromDraft(annexCsvDraft, csvType);
  assert.equal(extracted.delimiter, '|');
  assert.equal(extracted.decimalSeparator, ',');
  assert.equal(extracted.includeHeader, false);
  assert.equal(extracted.encoding, 'ISO-8859-1');
});

test('computeRecommendedPreviewRows scales sample rows to match columns panel height and expanded view', () => {
  const inlineRows = computeRecommendedPreviewRows({
    columnsPanelHeightPx: 480,
    fieldCount: 5,
    isExpanded: false,
    includeHeader: true,
  });
  assert.ok(inlineRows >= 12, `Expected >= 12 inline rows to fill 480px panel, got ${inlineRows}`);

  const expandedRows = computeRecommendedPreviewRows({
    columnsPanelHeightPx: 480,
    fieldCount: 5,
    isExpanded: true,
    includeHeader: true,
  });
  assert.ok(expandedRows >= 18, `Expected >= 18 expanded rows, got ${expandedRows}`);
});

test('buildWizardLiveOutputPreview reflects per-field format mask, alignment, padding, and supports 16+ rows', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Reporte Posicional Ajustado',
    outputType: txtType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const customizedFields = draft.fields.map((f) => {
    if (f.dataType === 'Fecha') {
      return { ...f, formatMask: 'YYYYMMDD', length: 8 };
    }
    if (f.dataType === 'Decimal') {
      return {
        ...f,
        defaultValue: '',
        scale: 3,
        alignment: 'Derecha' as const,
        paddingChar: '0' as const,
        length: 14,
      };
    }
    return f;
  });

  const preview = buildWizardLiveOutputPreview({
    fields: customizedFields,
    family: 'TXT',
    settings: { ...getDefaultWizardFormatSettings(txtType), decimalSeparator: ',' },
    sampleRowCount: 16,
  });

  assert.equal(preview.rows.length, 16);
  const dateIdx = customizedFields.findIndex((f) => f.dataType === 'Fecha');
  assert.match(preview.rows[0].cells[dateIdx].rawValue, /^\d{8}$/);

  const decIdx = customizedFields.findIndex((f) => f.dataType === 'Decimal');
  assert.ok(preview.rows[0].cells[decIdx].formattedValue.startsWith('0'));
  assert.equal(preview.rows[0].cells[decIdx].formattedValue.length, 14);
  assert.ok(preview.rows[0].cells[decIdx].rawValue.includes(','));
});

test('buildWizardPreviewExportPayload generates BOM-aware sample files and escaped visual HTML reference sheets', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Cartera <Regulatoria> & Créditos',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const samplePayload = buildWizardPreviewExportPayload({
    fields: draft.fields,
    family: 'CSV',
    settings: {
      ...getDefaultWizardFormatSettings(csvType),
      delimiter: '|',
      encoding: 'UTF-8 con BOM',
      lineEnding: 'CRLF',
    },
    outputName: 'Cartera <Regulatoria> & Créditos',
    outputCode: 'CAR-01',
    jurisdiction: 'Colombia',
    regulator: 'SFC',
    kind: 'sample-file',
    sampleRowCount: 15,
  });

  assert.equal(samplePayload.fileName, 'CAR-01_muestra.csv');
  assert.equal(samplePayload.rowCount, 15);
  assert.ok(samplePayload.content.startsWith('\uFEFF'));
  assert.ok(samplePayload.content.includes('|'));
  assert.ok(samplePayload.content.includes('\r\n'));

  const htmlPayload = buildWizardPreviewExportPayload({
    fields: draft.fields,
    family: 'CSV',
    settings: {
      ...getDefaultWizardFormatSettings(csvType),
      delimiter: '|',
    },
    outputName: 'Cartera <Regulatoria> & Créditos',
    outputCode: 'CAR-01',
    jurisdiction: 'Colombia',
    regulator: 'SFC',
    kind: 'visual-reference-html',
    sampleRowCount: 15,
  });

  assert.equal(htmlPayload.fileName, 'CAR-01_referencia_visual.html');
  assert.ok(htmlPayload.content.includes('<!DOCTYPE html>'));
  assert.ok(htmlPayload.content.includes('Cartera &lt;Regulatoria&gt; &amp; Créditos'));
  assert.ok(htmlPayload.content.includes('Estructura de columnas'));
  assert.ok(htmlPayload.content.includes(draft.fields[0].technicalName));
});

test('Power Query column metadata exposes type codes, quality statuses, and multi-section filtering', () => {
  assert.equal(getColumnTypeBadgeMeta('Texto').code, 'ABC');
  assert.equal(getColumnTypeBadgeMeta('Entero').code, '123');
  assert.equal(getColumnTypeBadgeMeta('Decimal').code, '1.2');
  assert.equal(getColumnTypeBadgeMeta('Fecha').code, 'FEC');
  assert.equal(getColumnTypeBadgeMeta('Booleano').code, 'S/N');
  assert.equal(getColumnTypeBadgeMeta('Catálogo').code, 'CAT');

  const draft = buildQuickOutputDefaults({
    name: 'Multi Sección Demo',
    outputType: txtType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const multiSectionFields = draft.fields.map((f, idx) => ({
    ...f,
    recordSection: idx === 0 ? ('Cabecera' as const) : ('Detalle' as const),
    recordTypeCode: idx === 0 ? '01' : '02',
    formatMask: f.dataType === 'Fecha' ? '' : f.formatMask,
    evidenceLevel: idx === 1 ? ('Inferido' as const) : ('Explícito' as const),
  }));

  const dateField = multiSectionFields.find((f) => f.dataType === 'Fecha');
  if (dateField) {
    assert.equal(
      evaluateColumnPreviewQuality(dateField, { isFixedWidth: true }).status,
      'warning'
    );
  }
  assert.equal(
    evaluateColumnPreviewQuality(multiSectionFields[1], { isFixedWidth: true }).status,
    'pending'
  );

  const fullPreview = buildWizardLiveOutputPreview({
    fields: multiSectionFields,
    family: 'TXT',
    settings: getDefaultWizardFormatSettings(txtType),
    sampleRowCount: 4,
  });
  assert.equal(fullPreview.availableSections.length, 2);
  assert.equal(fullPreview.headerTokens.length, 5);

  const cabeceraOnly = buildWizardLiveOutputPreview({
    fields: multiSectionFields,
    family: 'TXT',
    settings: getDefaultWizardFormatSettings(txtType),
    sampleRowCount: 4,
    sectionFilter: 'Cabecera',
  });
  assert.equal(cabeceraOnly.headerTokens.length, 1);
  assert.equal(cabeceraOnly.headerTokens[0].recordSection, 'Cabecera');
  assert.equal(cabeceraOnly.summaryStats.totalFieldCount, 5);
});


