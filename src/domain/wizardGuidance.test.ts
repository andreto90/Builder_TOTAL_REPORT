import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWizardGuidance } from './wizardGuidance.ts';
import { buildQuickOutputDefaults } from './engine.ts';
import { INITIAL_OUTPUT_TYPES } from './seedData.ts';
import { getDefaultWizardFormatSettings } from './wizardStructurePreview.ts';

const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;

test('computeWizardGuidance flags default name and missing custom regulator on Step 1', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Reporte Regulatorio de Cartera',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const guidance = computeWizardGuidance({
    step: 1,
    name: 'Reporte Regulatorio de Cartera',
    family: 'CSV',
    isCustomRegulatorMode: true,
    customRegulatorName: '',
    isCustomNoRegulator: false,
    hasAppliedAnnex: false,
    structureOrigin: 'template',
    fields: draft.fields,
    formatSettings: getDefaultWizardFormatSettings(csvType),
    selectedFormatCount: 0,
    uninterpretedAnnexCount: 0,
  });

  assert.ok(guidance.items.some((i) => i.id === 'step1-custom-regulator-empty' && i.severity === 'warning'));
  assert.ok(guidance.items.some((i) => i.id === 'step1-name-default' && i.severity === 'tip'));
  assert.equal(guidance.stepBadges[1], 1);
  assert.equal(guidance.readinessChecklist[0].status, 'pending');
});

test('computeWizardGuidance detects CSV comma delimiter + comma decimal conflict and missing date mask on Step 2', () => {
  const draft = buildQuickOutputDefaults({
    name: 'Reporte Cartera Mensual SFC',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const fieldsWithoutDateMask = draft.fields.map((f) =>
    f.dataType === 'Fecha' ? { ...f, formatMask: '' } : f
  );

  const guidance = computeWizardGuidance({
    step: 2,
    name: 'Reporte Cartera Mensual SFC',
    family: 'CSV',
    isCustomRegulatorMode: false,
    customRegulatorName: '',
    isCustomNoRegulator: false,
    hasAppliedAnnex: false,
    structureOrigin: 'template',
    fields: fieldsWithoutDateMask,
    formatSettings: {
      ...getDefaultWizardFormatSettings(csvType),
      delimiter: ',',
      decimalSeparator: ',',
    },
    selectedFormatCount: 0,
    uninterpretedAnnexCount: 0,
  });

  const conflictItem = guidance.items.find((i) => i.id === 'step2-comma-conflict');
  assert.ok(conflictItem);
  assert.equal(conflictItem.severity, 'warning');
  assert.equal(conflictItem.actionKey, 'fix-comma-conflict');

  const dateMaskItem = guidance.items.find((i) => i.id === 'step2-date-mask-tip');
  assert.ok(dateMaskItem);
  assert.ok(dateMaskItem.targetFieldId);
  assert.equal(guidance.stepBadges[2], 1);
});

test('computeWizardGuidance flags 0 fields on Step 2 & Step 4 and marks checklist ready when complete', () => {
  const emptyGuidance = computeWizardGuidance({
    step: 4,
    name: 'Informe Liquidez 2026',
    family: 'CSV',
    isCustomRegulatorMode: false,
    customRegulatorName: '',
    isCustomNoRegulator: false,
    hasAppliedAnnex: false,
    structureOrigin: 'empty',
    fields: [],
    formatSettings: getDefaultWizardFormatSettings(csvType),
    selectedFormatCount: 1,
    uninterpretedAnnexCount: 0,
  });

  assert.ok(emptyGuidance.items.some((i) => i.id === 'step4-missing-fields'));
  assert.equal(emptyGuidance.readinessChecklist[1].status, 'pending');

  const draft = buildQuickOutputDefaults({
    name: 'Informe Liquidez 2026',
    outputType: csvType,
    existingCodes: [],
    starterMode: 'five',
    responsibleUser: 'Tester',
    defaultContractId: 'DC-CARTERA-01',
    defaultChannelId: 'CHAN-MANUAL-01',
  });

  const readyGuidance = computeWizardGuidance({
    step: 4,
    name: 'Informe Liquidez 2026',
    family: 'CSV',
    isCustomRegulatorMode: false,
    customRegulatorName: '',
    isCustomNoRegulator: false,
    hasAppliedAnnex: true,
    structureOrigin: 'annex',
    fields: draft.fields,
    formatSettings: getDefaultWizardFormatSettings(csvType),
    selectedFormatCount: 1,
    uninterpretedAnnexCount: 0,
  });

  assert.equal(readyGuidance.items.length, 0);
  assert.ok(readyGuidance.readinessChecklist.every((c) => c.status === 'complete'));
});
