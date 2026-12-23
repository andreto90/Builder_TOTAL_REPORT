import type {
  ConfiguredOutput,
  CsvParameters,
  OutputSectionDefinition,
  OutputType,
  OutputValidationRule,
  PdfParameters,
  ReceivingOrganismDefinition,
  StructureField,
  TxtParameters,
  XmlParameters,
} from './types.ts';
import type {
  AnnexPackageDocumentRole,
  NormativeAnnexInterpretation,
  NormativeFieldOverride,
  NormativeValidationOverride,
} from './annexInterpreterTypes.ts';
import { NO_REGULATOR_LABEL, type WizardFormatSelection } from './engine.ts';
import { normalizeSearchText, resolveRegulatorsForCountry } from './jurisdictionsCatalog.ts';
import {
  type WizardOutputFormatSettings,
  extractFormatSettingsFromDraft,
} from './wizardStructurePreview.ts';

export const CUSTOM_REGULATOR_SENTINEL = '__CUSTOM_REGULATOR__';

export interface PersistedAttachedImportDoc {
  id: string;
  file: File;
  role: AnnexPackageDocumentRole;
  uploadStatus: 'uploading' | 'ready' | 'error';
  uploadProgress: number;
  loadedBytes: number;
  uploadId?: string;
  uploadError?: string;
}

export interface TotaliaPersistedPackageState {
  attachedDocs: PersistedAttachedImportDoc[];
  userNotes: string;
  interpretation: NormativeAnnexInterpretation | null;
  scenarioAInterpretation: NormativeAnnexInterpretation | null;
  scenarioBInterpretation: NormativeAnnexInterpretation | null;
  lastAnalyzeModeWasAB: boolean;
  acceptedFieldIndices: number[];
  acceptedValidationIndices: number[];
  fieldOverrides: Record<number, NormativeFieldOverride>;
  validationOverrides: Record<number, NormativeValidationOverride>;
  applyDeliveryRequirements: boolean;
  acceptedDiffIds: string[];
}

export interface WizardAppliedAiMeta {
  outputCode?: string;
  purpose?: string;
  description?: string;
  dataContractId?: string;
  sections?: OutputSectionDefinition[];
  composition?: Partial<ConfiguredOutput['composition']>;
  validationRules?: OutputValidationRule[];
  defaultDeliveryChannelId?: string;
  signatureServiceRef?: string;
  encryptionPolicy?: ConfiguredOutput['encryptionPolicy'];
  deliveryConditionsNote?: string;
  sourceDocIds?: string[];
  csvParamsOverride?: Partial<CsvParameters>;
  txtParamsOverride?: Partial<TxtParameters>;
  xmlParamsOverride?: Partial<XmlParameters>;
  pdfParamsOverride?: Partial<PdfParameters>;
  versionHistory?: ConfiguredOutput['versionHistory'];
  baseDraft?: ConfiguredOutput;
}

export interface WizardSessionSnapshot {
  /** Reused output ID when hopping to Opciones Avanzadas so returning never creates duplicates */
  draftOutputId?: string;
  returnStep: 1 | 2 | 3 | 4;
  creationMode: 'totalia' | 'manual';
  name: string;
  outputTypeId: string;
  jurisdiction: ConfiguredOutput['jurisdiction'];
  regulatorSelect: string;
  customRegulatorName: string;
  starterMode: 'single' | 'five' | 'empty';
  structureOrigin: 'annex' | 'template' | 'empty';
  annexZeroFieldsDetected: boolean;
  fields: StructureField[];
  formatSettings: WizardOutputFormatSettings;
  formatSelections: WizardFormatSelection[];
  appliedInterpretation: NormativeAnnexInterpretation | null;
  appliedAiMeta: WizardAppliedAiMeta | null;
  totaliaState: TotaliaPersistedPackageState;
}

export function createEmptyTotaliaPackageState(): TotaliaPersistedPackageState {
  return {
    attachedDocs: [],
    userNotes: '',
    interpretation: null,
    scenarioAInterpretation: null,
    scenarioBInterpretation: null,
    lastAnalyzeModeWasAB: false,
    acceptedFieldIndices: [],
    acceptedValidationIndices: [],
    fieldOverrides: {},
    validationOverrides: {},
    applyDeliveryRequirements: true,
    acceptedDiffIds: [],
  };
}

/**
 * Pure synchronization helper invoked when returning from Opciones Avanzadas
 * (VisualOutputBuilderView) back to the SimplifiedOutputWizardModal.
 * Merges all edits made to the draft (name, output type, jurisdiction, regulator,
 * fields, sections, composition, format parameters, and validation rules) while
 * preserving the exact wizard returnStep, uploaded TOTALiA® package, and Step 3 format links.
 */
export function syncAdvancedBuilderDraftIntoWizardSession(params: {
  session: WizardSessionSnapshot;
  builderDraft: ConfiguredOutput;
  outputTypes: OutputType[];
  receivingOrganisms: ReceivingOrganismDefinition[];
}): WizardSessionSnapshot {
  const { session, builderDraft, outputTypes, receivingOrganisms } = params;

  const matchedOutputType =
    outputTypes.find((t) => t.id === builderDraft.outputTypeId) ||
    outputTypes.find((t) => t.id === session.outputTypeId) ||
    outputTypes[0];

  const nextJurisdiction = builderDraft.jurisdiction || session.jurisdiction;
  const countryRegs = resolveRegulatorsForCountry(nextJurisdiction, receivingOrganisms);
  const rawRegulator = (builderDraft.regulator || '').trim();

  let regulatorSelect = session.regulatorSelect;
  let customRegulatorName = session.customRegulatorName;

  if (!rawRegulator || rawRegulator === NO_REGULATOR_LABEL) {
    regulatorSelect = NO_REGULATOR_LABEL;
    customRegulatorName = '';
  } else {
    const normReg = normalizeSearchText(rawRegulator);
    const matchedReg = countryRegs.find(
      (r) =>
        normalizeSearchText(r.name) === normReg ||
        normalizeSearchText(r.shortName) === normReg
    );
    if (matchedReg) {
      regulatorSelect = matchedReg.name;
      customRegulatorName = '';
    } else {
      regulatorSelect = CUSTOM_REGULATOR_SENTINEL;
      customRegulatorName = rawRegulator;
    }
  }

  const nextFormatSettings = extractFormatSettingsFromDraft(
    builderDraft,
    matchedOutputType
  );

  const mergedAiMeta: WizardAppliedAiMeta = {
    ...(session.appliedAiMeta || {}),
    outputCode: builderDraft.code,
    purpose: builderDraft.purpose,
    description: builderDraft.description,
    dataContractId: builderDraft.dataContractId,
    sections: builderDraft.sections,
    composition: builderDraft.composition,
    validationRules: builderDraft.validationRules,
    defaultDeliveryChannelId: builderDraft.defaultDeliveryChannelId,
    signatureServiceRef: builderDraft.signatureServiceRef,
    encryptionPolicy: builderDraft.encryptionPolicy,
    deliveryConditionsNote: builderDraft.deliveryConditionsNote,
    sourceDocIds: builderDraft.sourceDocIds,
    csvParamsOverride: builderDraft.csvParamsOverride,
    txtParamsOverride: builderDraft.txtParamsOverride,
    xmlParamsOverride: builderDraft.xmlParamsOverride,
    pdfParamsOverride: builderDraft.pdfParamsOverride,
    versionHistory: builderDraft.versionHistory,
    baseDraft: builderDraft,
  };

  return {
    ...session,
    draftOutputId: builderDraft.id,
    name: builderDraft.name,
    outputTypeId: matchedOutputType?.id || builderDraft.outputTypeId,
    jurisdiction: nextJurisdiction,
    regulatorSelect,
    customRegulatorName,
    fields: builderDraft.fields.map((f, idx) => ({ ...f, order: idx + 1 })),
    formatSettings: nextFormatSettings,
    appliedAiMeta: mergedAiMeta,
  };
}
