import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_REGULATOR_SENTINEL,
  createEmptyTotaliaPackageState,
  syncAdvancedBuilderDraftIntoWizardSession,
  type WizardSessionSnapshot,
} from './wizardSessionTypes.ts';
import {
  INITIAL_OUTPUT_TYPES,
  INITIAL_RECEIVING_ORGANISMS,
} from './seedData.ts';
import type { ConfiguredOutput, StructureField } from './types.ts';

function makeTestField(
  overrides: Partial<StructureField> &
    Pick<StructureField, 'id' | 'order' | 'label' | 'technicalName' | 'dataType' | 'physicalType' | 'length'>
): StructureField {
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

test('syncAdvancedBuilderDraftIntoWizardSession merges Advanced Builder edits while preserving wizard returnStep, TOTALiA package, and Step 3 selections', () => {
  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
  const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT')!;

  const initialSession: WizardSessionSnapshot = {
    draftOutputId: 'OUT-TEMP-1',
    returnStep: 2,
    creationMode: 'totalia',
    name: 'Salida Borrador Original',
    outputTypeId: csvType.id,
    jurisdiction: 'Colombia',
    regulatorSelect: 'Superintendencia Financiera de Colombia (SFC)',
    customRegulatorName: '',
    starterMode: 'five',
    structureOrigin: 'annex',
    annexZeroFieldsDetected: false,
    fields: [
      makeTestField({
        id: 'F-1',
        order: 1,
        label: 'Código Entidad',
        technicalName: 'codigo_entidad',
        dataType: 'Texto',
        physicalType: 'VARCHAR',
        length: 6,
      }),
    ],
    formatSettings: {
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      encoding: 'UTF-8',
      quoteChar: '"',
      lineEnding: 'LF',
    },
    formatSelections: [
      {
        formatId: 'FMT-398',
        transmissionTypeId: 'TT-1',
        modality: 'Inicial',
        proposedStatus: 'Borrador',
      },
    ],
    appliedInterpretation: null,
    appliedAiMeta: {
      outputCode: 'SBO_01',
    },
    totaliaState: {
      ...createEmptyTotaliaPackageState(),
      userNotes: 'Mantener estas notas y archivos cargados tras volver de Opciones Avanzadas.',
    },
  };

  const editedDraft: ConfiguredOutput = {
    id: 'OUT-TEMP-1',
    code: 'SFC_398_EDIT',
    name: 'SFC F398 Ajustado en Diagramador',
    purpose: 'Envío oficial ajustado',
    description: 'Ajustado con parámetros avanzados',
    outputTypeId: txtType.id,
    jurisdiction: 'Colombia',
    regulator: 'Entidad Especial Custom',
    status: 'Borrador',
    version: '1.0.0',
    derivationType: 'Original',
    responsibleUser: 'Arquitecto',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
    updatedAt: '2026-12-22',
    fingerprint: 'FP-TEST-1',
    dataContractId: 'DC-001',
    composition: {
      fileNamePattern: '{entidad}_F398_{periodo}.txt',
      extension: 'txt',
      encoding: 'ISO-8859-1',
      delimiter: '|',
      decimalSeparator: '.',
      includeHeader: false,
      includeFooter: true,
      includeControlTotals: true,
      emptyDatasetPolicy: 'Producir vacío válido',
      packaging: 'Sin empaquetar',
      maxPackageBytes: 10 * 1024 * 1024,
      packageMembers: [],
    },
    txtParamsOverride: {
      mode: 'Delimitado',
      hasHeaderRecord: false,
      hasFooterControlRecord: true,
    },
    fields: [
      makeTestField({
        id: 'F-1',
        order: 1,
        label: 'Código Entidad',
        technicalName: 'codigo_entidad',
        dataType: 'Texto',
        physicalType: 'VARCHAR',
        length: 6,
      }),
      makeTestField({
        id: 'F-2',
        order: 2,
        label: 'Saldo Total',
        technicalName: 'saldo_total',
        dataType: 'Decimal',
        physicalType: 'DECIMAL',
        length: 18,
        scale: 2,
      }),
    ],
    validationRules: [
      {
        id: 'V-1',
        code: 'VR-01',
        name: 'Saldo >= 0',
        layer: 'Datos del formato (DAQUE)',
        targetFieldOrRole: 'saldo_total',
        severity: 'Bloqueante',
        isNormativeProtected: true,
        owner: 'Política de salida y entrega',
        conditionExpression: 'saldo_total >= 0',
        diagnosticMessage: 'Saldo negativo',
        enabled: true,
      },
    ],
    defaultDeliveryChannelId: 'CH-1',
    signatureServiceRef: '',
    encryptionPolicy: 'Sin cifrado adicional (TLS canal)',
    sourceDocIds: ['DOC-1'],
    versionHistory: [],
  };

  const synced = syncAdvancedBuilderDraftIntoWizardSession({
    session: initialSession,
    builderDraft: editedDraft,
    outputTypes: INITIAL_OUTPUT_TYPES,
    receivingOrganisms: INITIAL_RECEIVING_ORGANISMS,
  });

  // Exact wizard step, TOTALiA package, and Step 3 format selections preserved
  assert.equal(synced.returnStep, 2);
  assert.equal(synced.creationMode, 'totalia');
  assert.equal(synced.draftOutputId, 'OUT-TEMP-1');
  assert.equal(
    synced.totaliaState.userNotes,
    'Mantener estas notas y archivos cargados tras volver de Opciones Avanzadas.'
  );
  assert.deepEqual(synced.formatSelections, initialSession.formatSelections);

  // Builder edits synced back accurately
  assert.equal(synced.name, 'SFC F398 Ajustado en Diagramador');
  assert.equal(synced.outputTypeId, txtType.id);
  assert.equal(synced.regulatorSelect, CUSTOM_REGULATOR_SENTINEL);
  assert.equal(synced.customRegulatorName, 'Entidad Especial Custom');
  assert.equal(synced.fields.length, 2);
  assert.equal(synced.fields[1].technicalName, 'saldo_total');
  assert.equal(synced.formatSettings.delimiter, '|');
  assert.equal(synced.formatSettings.encoding, 'ISO-8859-1');
  assert.equal(synced.formatSettings.includeHeader, false);
  assert.equal(synced.appliedAiMeta?.validationRules?.length, 1);
  assert.equal(synced.appliedAiMeta?.outputCode, 'SFC_398_EDIT');
});
