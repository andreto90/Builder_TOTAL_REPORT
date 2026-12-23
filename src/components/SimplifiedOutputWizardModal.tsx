import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileCode2,
  Layers,
  Link2,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import {
  ConfiguredOutput,
  CsvParameters,
  FormatOutputAssociation,
  OutputSectionDefinition,
  OutputType,
  OutputValidationRule,
  PdfParameters,
  ReceivingOrganismDefinition,
  RegulatoryFormat,
  StructureField,
  TechnicalFamily,
  TransmissionType,
  TxtParameters,
  XmlParameters,
} from '../domain/types';
import {
  NO_REGULATOR_LABEL,
  WizardFormatSelection,
  buildAutoOutputCode,
  buildAutoTechnicalName,
  buildQuickOutputDefaults,
  buildSmartStructureField,
  findSimilarReusableOutputs,
  formatMatchesOrganism,
  getCompatibleTransmissionsForFormat,
  getSmartFieldDefaults,
  recalculateStructureFieldsForFamily,
  resolveDynamicFileName,
  validateAssociationContext,
} from '../domain/engine';
import { computeCanonicalOutputFingerprint } from '../domain/cryptoIntegrity';
import {
  AMERICAS_AND_EUROPE_COUNTRIES,
  normalizeSearchText,
  resolveRegulatorsForCountry,
} from '../domain/jurisdictionsCatalog';
import { useConfigurator } from '../context/ConfiguratorContext';
import {
  AppliedAnnexInterpretationResult,
  NormativeAnnexInterpretation,
  buildConfiguredOutputFromInterpretation,
} from '../domain/annexInterpreterTypes';
import { NormativeAnnexImportPanel } from './NormativeAnnexImportPanel';
import { ProcessedStructureExportMenu } from './ProcessedStructureExportMenu';
import { SearchableSelector, SearchableSelectorOption } from './SearchableSelector';
import { SimilarOutputsRecommendationPanel } from './SimilarOutputsRecommendationPanel';
import { TotalReportLogo } from './TotalReportLogo';
import {
  WizardFieldUpdatePatch,
  WizardGraphicalStructureEditor,
} from './WizardGraphicalStructureEditor';
import {
  WizardGuidanceStrip,
  WizardHelpTooltip,
  WizardReadinessSummary,
} from './WizardGuidance';
import {
  WizardGuidanceActionKey,
  computeWizardGuidance,
} from '../domain/wizardGuidance';
import {
  WizardOutputFormatSettings,
  buildWizardLiveOutputPreview,
  extractFormatSettingsFromDraft,
  getDefaultWizardFormatSettings,
  getSeparatorMetadata,
  reorderWizardFields,
} from '../domain/wizardStructurePreview';
import {
  CUSTOM_REGULATOR_SENTINEL,
  TotaliaPersistedPackageState,
  WizardAppliedAiMeta,
  WizardSessionSnapshot,
  createEmptyTotaliaPackageState,
} from '../domain/wizardSessionTypes';

interface SimplifiedOutputWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  resumeSession?: WizardSessionSnapshot | null;
  outputTypes: OutputType[];
  receivingOrganisms: ReceivingOrganismDefinition[];
  regulatoryFormats: RegulatoryFormat[];
  transmissionTypes: TransmissionType[];
  existingAssociations: FormatOutputAssociation[];
  existingCodes: string[];
  responsibleUser: string;
  globalEntity: string;
  globalPeriod: string;
  globalEnvironment?: 'QA' | 'Producción';
  defaultContractId?: string;
  defaultChannelId?: string;
  defaultContractName?: string;
  defaultChannelName?: string;
  onOpenAdvancedOptions?: (
    draft: ConfiguredOutput,
    snapshot: WizardSessionSnapshot,
    targetBuilderStep?: number
  ) => void;
  onCreateOutput: (
    created: ConfiguredOutput,
    formatSelections: WizardFormatSelection[],
    openAdvancedBuilder: boolean
  ) => void;
}

const FAMILY_DESCRIPTIONS: Record<TechnicalFamily, string> = {
  CSV: 'Delimitado por carácter',
  TXT: 'Ancho fijo posicional',
  XML: 'Estructura jerárquica',
  AVRO: 'Esquema binario tipado',
  XBRL: 'Taxonomía financiera',
  PDF: 'Documento estructurado',
  XLSX: 'Hoja de cálculo tabular',
};

const WIZARD_STEPS = [
  { id: 1 as const, label: 'Definición inicial', detail: 'Anexo o identidad' },
  { id: 2 as const, label: 'Estructura y vista previa', detail: 'Columnas y formato' },
  { id: 3 as const, label: 'Asociar formatos', detail: 'Destinos regulatorios' },
  { id: 4 as const, label: 'Revisión y creación', detail: 'Resumen y exportación' },
];

export const SimplifiedOutputWizardModal: React.FC<SimplifiedOutputWizardModalProps> = ({
  isOpen,
  onClose,
  resumeSession = null,
  outputTypes,
  receivingOrganisms,
  regulatoryFormats,
  transmissionTypes,
  existingAssociations,
  existingCodes,
  responsibleUser,
  globalEntity,
  globalPeriod,
  globalEnvironment = 'QA',
  defaultContractId = 'DC-CARTERA-01',
  defaultChannelId = 'CHAN-MANUAL-01',
  defaultContractName = 'Cartera y Operaciones',
  defaultChannelName = 'Descarga controlada (Manual)',
  onOpenAdvancedOptions,
  onCreateOutput,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [creationMode, setCreationMode] = useState<'totalia' | 'manual'>('totalia');
  const [draftOutputId, setDraftOutputId] = useState<string | undefined>(undefined);
  const [name, setName] = useState<string>('Reporte Regulatorio de Cartera');
  const [outputTypeId, setOutputTypeId] = useState<string>(outputTypes[0]?.id || 'TYPE-CSV-01');
  const [jurisdiction, setJurisdiction] =
    useState<ConfiguredOutput['jurisdiction']>('Colombia');
  const [countryRegionTab, setCountryRegionTab] = useState<'ALL' | 'América' | 'Europa'>('ALL');
  const [regulatorSelect, setRegulatorSelect] = useState<string>('');
  const [customRegulatorName, setCustomRegulatorName] = useState<string>('');
  const [starterMode, setStarterMode] = useState<'single' | 'five' | 'empty'>('five');
  const [structureOrigin, setStructureOrigin] = useState<'annex' | 'template' | 'empty'>('template');
  const [showManualStarterOverride, setShowManualStarterOverride] = useState<boolean>(false);
  const [annexZeroFieldsDetected, setAnnexZeroFieldsDetected] = useState<boolean>(false);
  const [fields, setFields] = useState<StructureField[]>([]);
  const [nameError, setNameError] = useState<string>('');
  const [formatSettings, setFormatSettings] = useState<WizardOutputFormatSettings>(() =>
    getDefaultWizardFormatSettings(outputTypes[0])
  );
  const [requestedFormatFieldId, setRequestedFormatFieldId] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const customRegulatorInputRef = useRef<HTMLInputElement>(null);

  // Step 3: Multi-format association state
  const [formatSelections, setFormatSelections] = useState<WizardFormatSelection[]>([]);
  const [formatSearch, setFormatSearch] = useState<string>('');
  const [formatScopeFilter, setFormatScopeFilter] = useState<'organism' | 'country' | 'all'>(
    'organism'
  );

  const {
    deliveryChannels,
    configuredOutputs,
    associations,
    dataContracts,
    registerNormativeSourceDoc,
    openOutputInBuilder,
    openAssociationForOutput,
    deriveVariantFromOutput,
    duplicateOutputIndependently,
  } = useConfigurator();

  // TOTALiA® Normative Annex Import State (persisted across steps & Opciones Avanzadas hops)
  const [showAnnexImporter, setShowAnnexImporter] = useState<boolean>(true);
  const [totaliaState, setTotaliaState] = useState<TotaliaPersistedPackageState>(() =>
    createEmptyTotaliaPackageState()
  );
  const [externalAnalyzeTrigger, setExternalAnalyzeTrigger] = useState<number>(0);
  const [pendingStepGuard, setPendingStepGuard] = useState<{
    kind: 'unanalyzed' | 'unapplied';
    targetStep: 1 | 2 | 3 | 4;
  } | null>(null);
  const [appliedInterpretation, setAppliedInterpretation] =
    useState<NormativeAnnexInterpretation | null>(null);
  const [appliedAiMeta, setAppliedAiMeta] = useState<WizardAppliedAiMeta | null>(null);

  const selectedOutputType = useMemo(
    () => outputTypes.find((t) => t.id === outputTypeId) || outputTypes[0],
    [outputTypes, outputTypeId]
  );

  const regulatorsForCountry = useMemo(
    () => resolveRegulatorsForCountry(jurisdiction, receivingOrganisms),
    [jurisdiction, receivingOrganisms]
  );

  const effectiveRegulator = useMemo(() => {
    if (regulatorSelect === NO_REGULATOR_LABEL) return NO_REGULATOR_LABEL;
    if (regulatorSelect === CUSTOM_REGULATOR_SENTINEL) {
      return customRegulatorName.trim() || NO_REGULATOR_LABEL;
    }
    return regulatorSelect || regulatorsForCountry[0]?.name || NO_REGULATOR_LABEL;
  }, [regulatorSelect, customRegulatorName, regulatorsForCountry]);

  const isCustomNoRegulator = effectiveRegulator === NO_REGULATOR_LABEL;

  const wizardSimilarityReport = useMemo(() => {
    if (!isOpen || configuredOutputs.length === 0) return null;
    return findSimilarReusableOutputs({
      query: {
        name,
        purpose: isCustomNoRegulator
          ? `Salida personalizada no regulatoria: ${name}`
          : name,
        jurisdiction,
        regulator: effectiveRegulator,
        outputTypeId,
        composition: appliedAiMeta?.composition,
        fields,
        validationRules: appliedAiMeta?.validationRules,
        defaultDeliveryChannelId: appliedAiMeta?.defaultDeliveryChannelId,
        signatureServiceRef: appliedAiMeta?.signatureServiceRef,
        encryptionPolicy: appliedAiMeta?.encryptionPolicy,
        dataContractId: defaultContractId,
      },
      configuredOutputs,
      outputTypes,
      transmissionTypes,
      associations,
      formats: regulatoryFormats,
      dataContracts,
      minScore: 45,
    });
  }, [
    isOpen,
    name,
    isCustomNoRegulator,
    jurisdiction,
    effectiveRegulator,
    outputTypeId,
    appliedAiMeta,
    fields,
    defaultContractId,
    configuredOutputs,
    outputTypes,
    transmissionTypes,
    associations,
    regulatoryFormats,
    dataContracts,
  ]);

  const buildInitialFieldsForMode = (
    mode: 'single' | 'five' | 'empty',
    outType: OutputType
  ): StructureField[] => {
    if (mode === 'empty') return [];
    const preview = buildQuickOutputDefaults({
      name: name || 'Nueva Salida',
      outputType: outType,
      existingCodes,
      starterMode: mode,
      responsibleUser,
      defaultContractId,
      defaultChannelId,
    });
    return preview.fields;
  };

  // Initialize fresh state or hydrate resumed session whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    setPendingStepGuard(null);
    setNameError('');
    setShowManualStarterOverride(false);
    setFormatSearch('');

    if (resumeSession) {
      setStep(resumeSession.returnStep);
      setCreationMode(resumeSession.creationMode);
      setDraftOutputId(resumeSession.draftOutputId);
      setName(resumeSession.name);
      setOutputTypeId(resumeSession.outputTypeId);
      setJurisdiction(resumeSession.jurisdiction);
      setCountryRegionTab('ALL');
      setRegulatorSelect(resumeSession.regulatorSelect);
      setCustomRegulatorName(resumeSession.customRegulatorName);
      setStarterMode(resumeSession.starterMode);
      setStructureOrigin(resumeSession.structureOrigin);
      setAnnexZeroFieldsDetected(resumeSession.annexZeroFieldsDetected);
      setFields(resumeSession.fields);
      setFormatSettings(resumeSession.formatSettings);
      setFormatSelections(resumeSession.formatSelections);
      setAppliedInterpretation(resumeSession.appliedInterpretation);
      setAppliedAiMeta(resumeSession.appliedAiMeta);
      setTotaliaState(resumeSession.totaliaState || createEmptyTotaliaPackageState());
      setShowAnnexImporter(
        resumeSession.creationMode === 'totalia' && !resumeSession.appliedInterpretation
      );
      return;
    }

    const defaultType = outputTypes[0];
    const initialCountryRegs = resolveRegulatorsForCountry('Colombia', receivingOrganisms);
    setStep(1);
    setCreationMode('totalia');
    setDraftOutputId(undefined);
    setName('Reporte Regulatorio de Cartera');
    setOutputTypeId(defaultType?.id || 'TYPE-CSV-01');
    setJurisdiction('Colombia');
    setCountryRegionTab('ALL');
    setRegulatorSelect(initialCountryRegs[0]?.name || NO_REGULATOR_LABEL);
    setCustomRegulatorName('');
    setStarterMode('five');
    setStructureOrigin('template');
    setAnnexZeroFieldsDetected(false);
    setFormatSettings(getDefaultWizardFormatSettings(defaultType));
    setFormatSelections([]);
    setFormatScopeFilter('organism');
    setShowAnnexImporter(true);
    setTotaliaState(createEmptyTotaliaPackageState());
    setAppliedInterpretation(null);
    setAppliedAiMeta(null);
    if (defaultType) {
      setFields(
        buildQuickOutputDefaults({
          name: 'Reporte Regulatorio de Cartera',
          outputType: defaultType,
          existingCodes,
          starterMode: 'five',
          responsibleUser,
          defaultContractId,
          defaultChannelId,
        }).fields
      );
    }
  }, [isOpen, resumeSession]);

  const autoCode = useMemo(() => {
    if (
      appliedAiMeta?.outputCode &&
      !existingCodes.some((c) => c.toUpperCase() === appliedAiMeta.outputCode?.toUpperCase())
    ) {
      return appliedAiMeta.outputCode;
    }
    return buildAutoOutputCode(name || 'Nueva Salida', existingCodes);
  }, [name, existingCodes, appliedAiMeta?.outputCode]);

  const resolvedFileNamePreview = useMemo(() => {
    const ext =
      selectedOutputType?.extension.replace(/^\./, '').toLowerCase() ||
      selectedOutputType?.family.toLowerCase() ||
      'csv';
    const pattern =
      appliedAiMeta?.composition?.fileNamePattern ||
      `{entidad}_${autoCode}_{periodo}_v{version}.${ext}`;
    return resolveDynamicFileName(pattern, {
      entidad: globalEntity || 'DEMO',
      formato: autoCode,
      periodo: globalPeriod || '2026-11',
      version: '1.0',
      consecutivo: '01',
    });
  }, [autoCode, selectedOutputType, globalEntity, globalPeriod, appliedAiMeta?.composition?.fileNamePattern]);

  const buildFormatOverrides = (
    family: TechnicalFamily,
    baseCsv?: Partial<CsvParameters>,
    baseTxt?: Partial<TxtParameters>
  ): {
    compositionPatch: Partial<ConfiguredOutput['composition']>;
    csvParamsOverride?: Partial<CsvParameters>;
    txtParamsOverride?: Partial<TxtParameters>;
  } => {
    const isDelimitedFamily = family === 'CSV' || family === 'TXT';
    const resolvedDelimiter: ConfiguredOutput['composition']['delimiter'] = isDelimitedFamily
      ? formatSettings.delimiter
      : 'N/A';

    const compositionPatch: Partial<ConfiguredOutput['composition']> = {
      delimiter: resolvedDelimiter,
      decimalSeparator: formatSettings.decimalSeparator,
      includeHeader: formatSettings.includeHeader,
      encoding: formatSettings.encoding,
    };

    const csvParamsOverride: Partial<CsvParameters> | undefined =
      family === 'CSV'
        ? {
            ...(baseCsv || {}),
            delimiter:
              formatSettings.delimiter === 'Ancho fijo'
                ? ';'
                : formatSettings.delimiter,
            decimalSeparator: formatSettings.decimalSeparator,
            includeHeader: formatSettings.includeHeader,
            quoteChar: formatSettings.quoteChar,
            lineEnding: formatSettings.lineEnding,
            bom: formatSettings.encoding === 'UTF-8 con BOM',
          }
        : baseCsv;

    const txtParamsOverride: Partial<TxtParameters> | undefined =
      family === 'TXT'
        ? {
            ...(baseTxt || {}),
            mode:
              formatSettings.delimiter === 'Ancho fijo'
                ? 'Ancho fijo'
                : 'Delimitado',
            hasHeaderRecord: formatSettings.includeHeader,
            lineEnding: formatSettings.lineEnding,
          }
        : baseTxt;

    return { compositionPatch, csvParamsOverride, txtParamsOverride };
  };

  // Draft snapshot used exclusively for real-time validation in Step 3
  const livePreviewOutput = useMemo<ConfiguredOutput | undefined>(() => {
    if (!selectedOutputType) return undefined;
    const base = buildQuickOutputDefaults({
      name: name.trim() || 'Nueva Salida Regulatoria',
      outputType: selectedOutputType,
      existingCodes,
      overrideCode: autoCode,
      regulator: effectiveRegulator,
      jurisdiction,
      starterMode: structureOrigin === 'empty' ? 'empty' : starterMode,
      customFields: fields,
      preserveExplicitPositions: structureOrigin === 'annex',
      responsibleUser,
      defaultContractId,
      defaultChannelId,
    });
    const { compositionPatch, csvParamsOverride, txtParamsOverride } =
      buildFormatOverrides(
        selectedOutputType.family,
        appliedAiMeta?.csvParamsOverride ?? base.csvParamsOverride,
        appliedAiMeta?.txtParamsOverride ?? base.txtParamsOverride
      );

    return {
      ...base,
      purpose: appliedAiMeta?.purpose || base.purpose,
      description: appliedAiMeta?.description || base.description,
      sections:
        appliedAiMeta?.sections && appliedAiMeta.sections.length > 0
          ? appliedAiMeta.sections
          : base.sections,
      composition: {
        ...base.composition,
        ...(appliedAiMeta?.composition || {}),
        ...compositionPatch,
      },
      sourceDocIds: appliedAiMeta?.sourceDocIds ?? base.sourceDocIds,
      csvParamsOverride,
      txtParamsOverride,
      xmlParamsOverride: appliedAiMeta?.xmlParamsOverride ?? base.xmlParamsOverride,
      pdfParamsOverride: appliedAiMeta?.pdfParamsOverride ?? base.pdfParamsOverride,
      validationRules: appliedAiMeta?.validationRules ?? base.validationRules,
    };
  }, [
    name,
    selectedOutputType,
    existingCodes,
    autoCode,
    effectiveRegulator,
    jurisdiction,
    starterMode,
    structureOrigin,
    fields,
    responsibleUser,
    defaultContractId,
    defaultChannelId,
    appliedAiMeta,
    formatSettings,
  ]);

  const step4PreviewSnippet = useMemo(() => {
    if (!selectedOutputType || fields.length === 0) return null;
    return buildWizardLiveOutputPreview({
      fields,
      family: selectedOutputType.family,
      settings: formatSettings,
      sampleRowCount: 4,
    });
  }, [fields, selectedOutputType, formatSettings]);

  const wizardGuidance = useMemo(
    () =>
      computeWizardGuidance({
        step,
        name,
        family: selectedOutputType?.family || 'CSV',
        isCustomRegulatorMode: regulatorSelect === CUSTOM_REGULATOR_SENTINEL,
        customRegulatorName,
        isCustomNoRegulator,
        hasAppliedAnnex: Boolean(appliedInterpretation),
        structureOrigin,
        fields,
        formatSettings,
        selectedFormatCount: formatSelections.length,
        uninterpretedAnnexCount: appliedInterpretation?.uninterpretedItems.length || 0,
      }),
    [
      step,
      name,
      selectedOutputType?.family,
      regulatorSelect,
      customRegulatorName,
      isCustomNoRegulator,
      appliedInterpretation,
      structureOrigin,
      fields,
      formatSettings,
      formatSelections.length,
    ]
  );

  // Candidate formats shown in Step 3
  const candidateFormats = useMemo(() => {
    const q = formatSearch.trim().toLowerCase();
    const canFilterByOrganism =
      formatScopeFilter === 'organism' &&
      !isCustomNoRegulator &&
      regulatorSelect !== CUSTOM_REGULATOR_SENTINEL &&
      jurisdiction !== 'Multirregulador';

    return regulatoryFormats.filter((fmt) => {
      if (fmt.lifecycleStatus === 'Inactivo') return false;
      const fmtCountry = fmt.country || fmt.jurisdiction;
      if (
        formatScopeFilter !== 'all' &&
        jurisdiction !== 'Multirregulador' &&
        fmtCountry !== jurisdiction
      ) {
        return false;
      }
      if (canFilterByOrganism && !formatMatchesOrganism(fmt, effectiveRegulator, receivingOrganisms)) {
        return false;
      }
      if (!q) return true;
      return (
        (fmt.code || '').toLowerCase().includes(q) ||
        (fmt.internalCode || '').toLowerCase().includes(q) ||
        fmt.name.toLowerCase().includes(q) ||
        fmt.regulator.toLowerCase().includes(q)
      );
    });
  }, [
    regulatoryFormats,
    jurisdiction,
    formatScopeFilter,
    isCustomNoRegulator,
    regulatorSelect,
    effectiveRegulator,
    receivingOrganisms,
    formatSearch,
  ]);

  const selectedOrganismShortLabel = useMemo(() => {
    const match = regulatorsForCountry.find((r) => r.name === regulatorSelect);
    return match?.shortName || regulatorSelect;
  }, [regulatorsForCountry, regulatorSelect]);

  // Options for Searchable Country Selector (América + Europa + Multirregulador)
  const countryOptions = useMemo<SearchableSelectorOption[]>(() => {
    const filtered = AMERICAS_AND_EUROPE_COUNTRIES.filter(
      (entry) => countryRegionTab === 'ALL' || entry.region === countryRegionTab
    );
    const list: SearchableSelectorOption[] = filtered.map((entry) => ({
      value: entry.country,
      label: entry.country,
      meta: `${entry.subregion} · ${entry.regulators.length} entidad(es)`,
      group: entry.region,
      keywords: `${entry.country} ${entry.region} ${entry.subregion} ${entry.regulators
        .map((r) => `${r.shortName} ${r.name}`)
        .join(' ')}`,
    }));

    if (countryRegionTab === 'ALL') {
      list.push({
        value: 'Multirregulador',
        label: 'Multirregulador (Alcance regional / global)',
        meta: 'Habilita entidades y formatos de América y Europa',
        group: 'Global',
        keywords: 'multirregulador global regional todos america europa',
      });
    }
    return list;
  }, [countryRegionTab]);

  const selectedCountryMeta = useMemo(() => {
    if (jurisdiction === 'Multirregulador') return 'Alcance regional / global';
    const match = AMERICAS_AND_EUROPE_COUNTRIES.find(
      (c) => normalizeSearchText(c.country) === normalizeSearchText(jurisdiction)
    );
    return match ? `${match.region} · ${match.subregion}` : 'Jurisdicción personalizada';
  }, [jurisdiction]);

  // Options for Searchable Regulatory Entity Selector
  const regulatorOptions = useMemo<SearchableSelectorOption[]>(() => {
    return regulatorsForCountry.map((reg) => {
      const displayLabel = normalizeSearchText(reg.name).startsWith(
        normalizeSearchText(reg.shortName)
      )
        ? reg.name
        : `${reg.shortName} — ${reg.name}`;
      return {
        value: reg.name,
        label: displayLabel,
        meta: reg.scope,
        group:
          jurisdiction === 'Multirregulador'
            ? 'Entidades de América y Europa'
            : `Entidades de control (${jurisdiction})`,
        keywords: `${reg.shortName} ${reg.name} ${reg.scope}`,
      };
    });
  }, [regulatorsForCountry, jurisdiction]);

  const regulatorDisplayLabel = useMemo(() => {
    if (regulatorSelect === NO_REGULATOR_LABEL) {
      return 'Sin entidad reguladora (Salida personalizada)';
    }
    if (regulatorSelect === CUSTOM_REGULATOR_SENTINEL) {
      return customRegulatorName.trim()
        ? `Personalizada: ${customRegulatorName.trim()}`
        : 'Otra entidad supervisora (especificar)';
    }
    const found = regulatorsForCountry.find((r) => r.name === regulatorSelect);
    if (!found) return regulatorSelect || NO_REGULATOR_LABEL;
    return normalizeSearchText(found.name).startsWith(normalizeSearchText(found.shortName))
      ? found.name
      : `${found.shortName} — ${found.name}`;
  }, [regulatorSelect, customRegulatorName, regulatorsForCountry]);

  if (!isOpen) return null;

  const handleJurisdictionChange = (nextJur: ConfiguredOutput['jurisdiction']) => {
    setJurisdiction(nextJur);
    const nextRegs = resolveRegulatorsForCountry(nextJur, receivingOrganisms);

    if (regulatorSelect !== NO_REGULATOR_LABEL && regulatorSelect !== CUSTOM_REGULATOR_SENTINEL) {
      const stillValid = nextRegs.some((r) => r.name === regulatorSelect);
      if (!stillValid) {
        setRegulatorSelect(nextRegs[0]?.name || NO_REGULATOR_LABEL);
      }
    }

    if (nextJur === 'Multirregulador' || regulatorSelect === NO_REGULATOR_LABEL) {
      setFormatScopeFilter('country');
    }

    // Prune any selected formats from another country when narrowing to a single country
    if (nextJur !== 'Multirregulador') {
      setFormatSelections((prev) =>
        prev.filter((sel) => {
          const fmt = regulatoryFormats.find((f) => f.id === sel.formatId);
          if (!fmt) return false;
          return (fmt.country || fmt.jurisdiction) === nextJur;
        })
      );
    }
  };

  const handleRegulatorSelectChange = (nextVal: string) => {
    setRegulatorSelect(nextVal);
    if (nextVal === NO_REGULATOR_LABEL || nextVal === CUSTOM_REGULATOR_SENTINEL) {
      setFormatScopeFilter('country');
    } else {
      setFormatScopeFilter('organism');
    }
  };

  const preserveOrRecalculateFields = (
    nextFields: StructureField[],
    family: TechnicalFamily
  ): StructureField[] => {
    const hasExplicitAnnexPositions =
      structureOrigin === 'annex' &&
      nextFields.some(
        (f) => typeof f.startPosition === 'number' && typeof f.endPosition === 'number'
      );
    if (hasExplicitAnnexPositions) {
      return nextFields.map((f, idx) => ({ ...f, order: idx + 1 }));
    }
    return recalculateStructureFieldsForFamily(nextFields, family);
  };

  const handleSelectOutputType = (nextType: OutputType) => {
    setOutputTypeId(nextType.id);
    setFormatSettings(getDefaultWizardFormatSettings(nextType));
    setFields((prev) => preserveOrRecalculateFields(prev, nextType.family));
  };

  const handleChangeFormatSettings = (
    patch: Partial<WizardOutputFormatSettings>
  ) => {
    setFormatSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleStarterModeChange = (nextMode: 'single' | 'five' | 'empty') => {
    setStarterMode(nextMode);
    setStructureOrigin(nextMode === 'empty' ? 'empty' : 'template');
    setShowManualStarterOverride(false);
    if (nextMode !== 'empty') {
      setAnnexZeroFieldsDetected(false);
    }
    if (selectedOutputType) {
      setFields(buildInitialFieldsForMode(nextMode, selectedOutputType));
    }
  };

  const handleQuickAddField = (params: {
    label: string;
    dataType: StructureField['dataType'];
    required: boolean;
  }) => {
    if (!selectedOutputType) return;
    const labelToUse = params.label.trim() || `Campo ${fields.length + 1}`;
    const newField = buildSmartStructureField({
      label: labelToUse,
      dataType: params.dataType,
      family: selectedOutputType.family,
      existingFields: fields,
      sourceContractId: defaultContractId,
      required: params.required,
    });
    setFields((prev) =>
      preserveOrRecalculateFields([...prev, newField], selectedOutputType.family)
    );
  };

  const handleUpdateModalField = (
    fieldId: string,
    patch: WizardFieldUpdatePatch
  ) => {
    if (!selectedOutputType) return;
    setFields((prev) => {
      const updated = prev.map((f) => {
        if (f.id !== fieldId) return f;
        const next: StructureField = { ...f };
        if (typeof patch.label === 'string') {
          const prevAuto = buildAutoTechnicalName(f.label, []);
          const isAutoTech =
            structureOrigin !== 'annex' &&
            (/^campo_\d+$/.test(f.technicalName) ||
              f.technicalName === prevAuto ||
              f.technicalName.startsWith(`${prevAuto}_`));
          next.label = patch.label;
          if (isAutoTech && patch.label.trim().length > 0 && typeof patch.technicalName !== 'string') {
            const others = prev.filter((o) => o.id !== f.id).map((o) => o.technicalName);
            next.technicalName = buildAutoTechnicalName(patch.label, others);
          }
        }
        if (typeof patch.technicalName === 'string') {
          next.technicalName = patch.technicalName.replace(/\s+/g, '_');
        }
        if (patch.dataType && patch.dataType !== f.dataType) {
          const smart = getSmartFieldDefaults(patch.dataType, selectedOutputType.family);
          next.dataType = patch.dataType;
          next.length = smart.length;
          next.physicalType = smart.physicalType;
          next.precision = smart.precision;
          next.scale = smart.scale;
          next.alignment = smart.alignment;
          next.paddingChar = smart.paddingChar;
          next.formatMask = smart.formatMask;
          next.avroLogicalType = smart.avroLogicalType;
        }
        if (typeof patch.length === 'number') {
          next.length = Math.max(1, patch.length || 1);
        }
        if (typeof patch.required === 'boolean') {
          next.required = patch.required;
          next.nullable = !patch.required;
        }
        if (typeof patch.formatMask === 'string') {
          next.formatMask = patch.formatMask;
        }
        if (typeof patch.scale === 'number') {
          next.scale = Math.max(0, Math.min(4, patch.scale));
        }
        if (patch.alignment) {
          next.alignment = patch.alignment;
        }
        if (patch.paddingChar) {
          next.paddingChar = patch.paddingChar;
        }
        if (typeof patch.defaultValue === 'string') {
          next.defaultValue = patch.defaultValue;
        }
        return next;
      });
      return preserveOrRecalculateFields(updated, selectedOutputType.family);
    });
  };

  const handleGuidanceAction = (
    actionKey: WizardGuidanceActionKey,
    targetFieldId?: string
  ) => {
    if (actionKey === 'focus-name') {
      setStep(1);
      window.setTimeout(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      }, 40);
    } else if (actionKey === 'focus-custom-regulator') {
      setStep(1);
      window.setTimeout(() => customRegulatorInputRef.current?.focus(), 40);
    } else if (actionKey === 'open-annex-importer') {
      setStep(1);
      setCreationMode('totalia');
      setShowAnnexImporter(true);
    } else if (actionKey === 'fix-comma-conflict') {
      handleChangeFormatSettings({ delimiter: ';' });
    } else if (actionKey === 'focus-first-missing-date-mask' && targetFieldId) {
      setRequestedFormatFieldId(targetFieldId);
    } else if (actionKey === 'load-standard-template') {
      handleStarterModeChange('five');
    } else if (actionKey === 'go-step-1') {
      setStep(1);
    } else if (actionKey === 'go-step-2') {
      if (validateBeforeAdvance()) setStep(2);
    } else if (actionKey === 'go-step-3') {
      if (validateBeforeAdvance()) setStep(3);
    }
  };

  const handleReorderModalFields = (fromIndex: number, toIndex: number) => {
    if (!selectedOutputType) return;
    setFields((prev) =>
      reorderWizardFields(prev, fromIndex, toIndex, {
        family: selectedOutputType.family,
        delimiter: formatSettings.delimiter,
        preserveExplicitPositions:
          structureOrigin === 'annex' &&
          formatSettings.delimiter !== 'Ancho fijo',
      })
    );
  };

  const handleDeleteModalField = (fieldId: string) => {
    if (!selectedOutputType) return;
    if (structureOrigin !== 'empty' && fields.length <= 1) return;
    setFields((prev) =>
      preserveOrRecalculateFields(
        prev.filter((f) => f.id !== fieldId),
        selectedOutputType.family
      )
    );
  };

  const toggleFormatSelection = (fmt: RegulatoryFormat) => {
    setFormatSelections((prev) => {
      const exists = prev.some((s) => s.formatId === fmt.id);
      if (exists) {
        return prev.filter((s) => s.formatId !== fmt.id);
      }
      const compatibleTrans = getCompatibleTransmissionsForFormat(
        fmt,
        transmissionTypes,
        selectedOutputType?.family
      );
      const defaultTransId = compatibleTrans[0]?.id || transmissionTypes[0]?.id || 'TX-ORDINARIO';
      const canDefaultActivate =
        fmt.classificationStatus !== 'Pendiente de clasificación' &&
        fmt.normativeAvailability !== 'Por entrar en vigencia' &&
        fmt.lifecycleStatus !== 'Borrador' &&
        fmt.lifecycleStatus !== 'Inactivo';
      return [
        ...prev,
        {
          formatId: fmt.id,
          transmissionTypeId: defaultTransId,
          modality: 'Inicial',
          proposedStatus: canDefaultActivate ? 'Borrador' : 'Instalada sin activar',
        },
      ];
    });
  };

  const updateFormatSelection = (
    formatId: string,
    patch: Partial<WizardFormatSelection>
  ) => {
    setFormatSelections((prev) =>
      prev.map((sel) => (sel.formatId === formatId ? { ...sel, ...patch } : sel))
    );
  };

  const handleApplyAnnexInterpretation = (
    interp: NormativeAnnexInterpretation,
    applied: AppliedAnnexInterpretationResult
  ) => {
    const registeredDoc = applied.normativeSourceDoc
      ? registerNormativeSourceDoc(applied.normativeSourceDoc)
      : undefined;
    const resolvedSourceDocIds = registeredDoc
      ? Array.from(new Set([...(applied.draft.sourceDocIds || []), registeredDoc.id]))
      : applied.draft.sourceDocIds;

    const extractedFieldCount = interp.suggestedFields.length;
    const hasInterpretedFields =
      extractedFieldCount > 0 && applied.draft.fields.length > 0;

    const interpretedFieldsWithDoc = hasInterpretedFields
      ? applied.draft.fields.map((f) => ({
          ...f,
          sourceDocId: f.sourceDocId || registeredDoc?.id,
        }))
      : [];

    const interpretedRulesWithDoc = applied.draft.validationRules.map((r) => ({
      ...r,
      sourceDocId: r.sourceDocId || registeredDoc?.id,
    }));

    setAppliedInterpretation(interp);
    setAppliedAiMeta({
      outputCode: applied.draft.code,
      purpose: applied.draft.purpose,
      description: applied.draft.description,
      dataContractId: applied.draft.dataContractId,
      sections: applied.draft.sections,
      composition: applied.draft.composition,
      validationRules: interpretedRulesWithDoc,
      defaultDeliveryChannelId: applied.draft.defaultDeliveryChannelId,
      signatureServiceRef: applied.draft.signatureServiceRef,
      encryptionPolicy: applied.draft.encryptionPolicy,
      deliveryConditionsNote: applied.draft.deliveryConditionsNote,
      sourceDocIds: resolvedSourceDocIds,
      csvParamsOverride: applied.draft.csvParamsOverride,
      txtParamsOverride: applied.draft.txtParamsOverride,
      xmlParamsOverride: applied.draft.xmlParamsOverride,
      pdfParamsOverride: applied.draft.pdfParamsOverride,
      versionHistory: applied.draft.versionHistory,
      baseDraft: {
        ...applied.draft,
        sourceDocIds: resolvedSourceDocIds,
        fields: interpretedFieldsWithDoc,
        validationRules: interpretedRulesWithDoc,
      },
    });

    setName(applied.draft.name);
    setNameError('');
    setOutputTypeId(applied.matchedOutputTypeId);
    setJurisdiction(applied.matchedCountry);

    if (hasInterpretedFields) {
      setStructureOrigin('annex');
      setAnnexZeroFieldsDetected(false);
      setShowManualStarterOverride(false);
      setFields(interpretedFieldsWithDoc);
    } else {
      setStructureOrigin('empty');
      setStarterMode('empty');
      setAnnexZeroFieldsDetected(true);
      setShowManualStarterOverride(false);
      setFields([]);
    }

    const countryRegs = resolveRegulatorsForCountry(applied.matchedCountry, receivingOrganisms);
    const normDetected = normalizeSearchText(applied.matchedRegulatorName);
    if (!applied.matchedRegulatorName || applied.matchedRegulatorName === NO_REGULATOR_LABEL) {
      setRegulatorSelect(NO_REGULATOR_LABEL);
      setCustomRegulatorName('');
    } else {
      const matchedReg = countryRegs.find((r) => {
        const nShort = normalizeSearchText(r.shortName);
        const nName = normalizeSearchText(r.name);
        return (
          nShort === normDetected ||
          nName === normDetected ||
          (normDetected.length >= 2 && (nName.includes(normDetected) || normDetected.includes(nShort)))
        );
      });
      if (matchedReg) {
        setRegulatorSelect(matchedReg.name);
        setCustomRegulatorName('');
      } else {
        setRegulatorSelect(CUSTOM_REGULATOR_SENTINEL);
        setCustomRegulatorName(applied.matchedRegulatorName);
      }
    }

    const outTypeForCompat =
      outputTypes.find((t) => t.id === applied.matchedOutputTypeId) || selectedOutputType;

    setFormatSettings(extractFormatSettingsFromDraft(applied.draft, outTypeForCompat));

    if (applied.matchedFormats.length > 0) {
      const autoSelections: WizardFormatSelection[] = applied.matchedFormats
        .slice(0, 2)
        .map((fmt) => {
          const compat = getCompatibleTransmissionsForFormat(
            fmt,
            transmissionTypes,
            outTypeForCompat?.family
          );
          const defaultTransId =
            compat[0]?.id || transmissionTypes[0]?.id || 'TX-ORDINARIO';
          const canDefaultActivate =
            fmt.classificationStatus !== 'Pendiente de clasificación' &&
            fmt.normativeAvailability !== 'Por entrar en vigencia' &&
            fmt.lifecycleStatus !== 'Borrador' &&
            fmt.lifecycleStatus !== 'Inactivo';
          return {
            formatId: fmt.id,
            transmissionTypeId: defaultTransId,
            modality: 'Inicial',
            proposedStatus: canDefaultActivate ? 'Borrador' : 'Instalada sin activar',
          };
        });
      setFormatSelections(autoSelections);
      setFormatScopeFilter('country');
    }

    setPendingStepGuard(null);
    setCreationMode('totalia');
    setShowAnnexImporter(false);
    // Advance directly to Step 2 so the user immediately reviews the real interpreted structure
    setStep(2);
  };

  const buildFinalDraft = (): ConfiguredOutput => {
    const today = new Date().toISOString().slice(0, 10);
    const activeFamily = selectedOutputType?.family || 'CSV';

    // Path A: Structure originated directly from TOTALiA® normative annex interpretation.
    // Build directly from the normalized interpreted draft so NO generic template can ever
    // substitute fields, sections, positions, validations, or documentary evidence.
    if (structureOrigin === 'annex' && appliedAiMeta?.baseDraft) {
      const interpretedBase = appliedAiMeta.baseDraft;
      const ext =
        selectedOutputType?.extension.replace(/^\./, '').toLowerCase() ||
        interpretedBase.composition.extension ||
        'csv';
      const { compositionPatch, csvParamsOverride, txtParamsOverride } =
        buildFormatOverrides(
          activeFamily,
          appliedAiMeta.csvParamsOverride ?? interpretedBase.csvParamsOverride,
          appliedAiMeta.txtParamsOverride ?? interpretedBase.txtParamsOverride
        );

      const resolvedDraft: ConfiguredOutput = {
        ...interpretedBase,
        id: draftOutputId || `OUT-${Date.now().toString(36).toUpperCase()}`,
        code: autoCode,
        name: name.trim() || interpretedBase.name || 'Nueva Salida Regulatoria',
        purpose: appliedAiMeta.purpose || interpretedBase.purpose,
        description: appliedAiMeta.description || interpretedBase.description,
        jurisdiction,
        regulator: effectiveRegulator,
        outputTypeId: selectedOutputType?.id || interpretedBase.outputTypeId,
        responsibleUser,
        status: 'Borrador',
        updatedAt: today,
        sections:
          appliedAiMeta.sections && appliedAiMeta.sections.length > 0
            ? appliedAiMeta.sections
            : interpretedBase.sections,
        fields: fields.map((f, idx) => ({ ...f, order: idx + 1 })),
        validationRules: appliedAiMeta.validationRules ?? interpretedBase.validationRules,
        sourceDocIds: appliedAiMeta.sourceDocIds ?? interpretedBase.sourceDocIds,
        composition: {
          ...interpretedBase.composition,
          ...(appliedAiMeta.composition || {}),
          ...compositionPatch,
          extension: ext,
        },
        defaultDeliveryChannelId:
          appliedAiMeta.defaultDeliveryChannelId || interpretedBase.defaultDeliveryChannelId,
        signatureServiceRef:
          appliedAiMeta.signatureServiceRef || interpretedBase.signatureServiceRef,
        encryptionPolicy: appliedAiMeta.encryptionPolicy || interpretedBase.encryptionPolicy,
        deliveryConditionsNote:
          appliedAiMeta.deliveryConditionsNote ?? interpretedBase.deliveryConditionsNote,
        csvParamsOverride,
        txtParamsOverride,
        xmlParamsOverride: appliedAiMeta.xmlParamsOverride ?? interpretedBase.xmlParamsOverride,
        pdfParamsOverride: appliedAiMeta.pdfParamsOverride ?? interpretedBase.pdfParamsOverride,
        versionHistory: appliedAiMeta.versionHistory ?? interpretedBase.versionHistory,
      };
      resolvedDraft.fingerprint = computeCanonicalOutputFingerprint(resolvedDraft);
      return resolvedDraft;
    }

    const base = buildQuickOutputDefaults({
      name: name.trim() || 'Nueva Salida Regulatoria',
      outputType: selectedOutputType,
      existingCodes,
      overrideCode: autoCode,
      regulator: effectiveRegulator,
      jurisdiction,
      starterMode: structureOrigin === 'empty' ? 'empty' : starterMode,
      customFields: fields,
      preserveExplicitPositions: false,
      responsibleUser,
      defaultContractId,
      defaultChannelId,
      nowDate: today,
      nowDateTime: `${today} 09:00`,
    });

    const { compositionPatch, csvParamsOverride, txtParamsOverride } =
      buildFormatOverrides(
        activeFamily,
        appliedAiMeta?.csvParamsOverride ?? base.csvParamsOverride,
        appliedAiMeta?.txtParamsOverride ?? base.txtParamsOverride
      );

    const merged: ConfiguredOutput = {
      ...base,
      id: draftOutputId || base.id,
      purpose: appliedAiMeta?.purpose || base.purpose,
      description: appliedAiMeta?.description || base.description,
      sections:
        appliedAiMeta?.sections && appliedAiMeta.sections.length > 0
          ? appliedAiMeta.sections
          : base.sections,
      composition: {
        ...base.composition,
        ...(appliedAiMeta?.composition || {}),
        ...compositionPatch,
      },
      defaultDeliveryChannelId:
        appliedAiMeta?.defaultDeliveryChannelId || base.defaultDeliveryChannelId,
      signatureServiceRef:
        appliedAiMeta?.signatureServiceRef || base.signatureServiceRef,
      encryptionPolicy: appliedAiMeta?.encryptionPolicy || base.encryptionPolicy,
      deliveryConditionsNote:
        appliedAiMeta?.deliveryConditionsNote ?? base.deliveryConditionsNote,
      sourceDocIds: appliedAiMeta?.sourceDocIds ?? base.sourceDocIds,
      csvParamsOverride,
      txtParamsOverride,
      xmlParamsOverride: appliedAiMeta?.xmlParamsOverride ?? base.xmlParamsOverride,
      pdfParamsOverride: appliedAiMeta?.pdfParamsOverride ?? base.pdfParamsOverride,
      validationRules: appliedAiMeta?.validationRules ?? base.validationRules,
      versionHistory: appliedAiMeta?.versionHistory ?? base.versionHistory,
    };
    merged.fingerprint = computeCanonicalOutputFingerprint(merged);
    return merged;
  };

  const hasLoadedTotaliaInputs =
    totaliaState.attachedDocs.length > 0 || totaliaState.userNotes.trim().length > 0;
  const hasUnappliedTotaliaResult = Boolean(
    totaliaState.interpretation && totaliaState.interpretation !== appliedInterpretation
  );
  const hasUnanalyzedTotaliaInputs = Boolean(
    hasLoadedTotaliaInputs && !totaliaState.interpretation && !appliedInterpretation
  );

  const buildSessionSnapshot = (returnStepOverride?: 1 | 2 | 3 | 4): WizardSessionSnapshot => ({
    draftOutputId,
    returnStep: returnStepOverride ?? step,
    creationMode,
    name,
    outputTypeId,
    jurisdiction,
    regulatorSelect,
    customRegulatorName,
    starterMode,
    structureOrigin,
    annexZeroFieldsDetected,
    fields,
    formatSettings,
    formatSelections,
    appliedInterpretation,
    appliedAiMeta,
    totaliaState,
  });

  const handleApplyPendingTotaliaAndAdvance = () => {
    const interp = totaliaState.interpretation;
    if (!interp) return;
    const applied = buildConfiguredOutputFromInterpretation({
      interpretation: interp,
      outputTypes,
      regulatoryFormats,
      existingCodes,
      responsibleUser,
      defaultContractId,
      defaultChannelId,
      fallbackJurisdiction: jurisdiction,
      fallbackRegulator: effectiveRegulator,
      deliveryChannels,
      selection: {
        acceptedFieldIndices:
          totaliaState.acceptedFieldIndices.length > 0
            ? totaliaState.acceptedFieldIndices
            : undefined,
        acceptedValidationIndices:
          totaliaState.acceptedValidationIndices.length > 0
            ? totaliaState.acceptedValidationIndices
            : undefined,
        fieldOverrides: totaliaState.fieldOverrides,
        validationOverrides: totaliaState.validationOverrides,
        applyDeliveryRequirements: totaliaState.applyDeliveryRequirements,
      },
    });
    handleApplyAnnexInterpretation(interp, applied);
  };

  const validateBeforeAdvance = (): boolean => {
    if (!name.trim()) {
      setNameError('Ingrese un nombre descriptivo para identificar la salida.');
      setStep(1);
      return false;
    }
    setNameError('');
    return true;
  };

  const navigateToWizardStep = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep === 1) {
      setPendingStepGuard(null);
      setStep(1);
      return;
    }
    if (step === 1 && creationMode === 'totalia') {
      if (hasUnappliedTotaliaResult) {
        setPendingStepGuard({ kind: 'unapplied', targetStep });
        return;
      }
      if (hasUnanalyzedTotaliaInputs) {
        setPendingStepGuard({ kind: 'unanalyzed', targetStep });
        return;
      }
    }
    if (!validateBeforeAdvance()) return;
    setPendingStepGuard(null);
    setStep(targetStep);
  };

  const handleGoNext = () => {
    const nextStep = (step < 4 ? step + 1 : 4) as 1 | 2 | 3 | 4;
    navigateToWizardStep(nextStep);
  };

  const handleGoPrev = () => {
    setPendingStepGuard(null);
    setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : prev));
  };

  const handleOpenAdvancedOptions = () => {
    if (!validateBeforeAdvance()) return;
    const created = buildFinalDraft();
    setDraftOutputId(created.id);
    if (onOpenAdvancedOptions) {
      onOpenAdvancedOptions(created, buildSessionSnapshot(step), 2);
      return;
    }
    onCreateOutput(created, formatSelections, true);
  };

  const handleFinishCreate = () => {
    if (!validateBeforeAdvance()) return;
    const created = buildFinalDraft();
    onCreateOutput(created, formatSelections, structureOrigin === 'annex');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="simplified-wizard-title"
    >
      <div
        className={`bg-white border border-slate-200 rounded-lg shadow-2xl w-full max-h-[92vh] flex flex-col overflow-hidden transition-[max-width] duration-200 ${
          step === 2 ? 'max-w-[94vw] xl:max-w-[1360px]' : 'max-w-6xl'
        }`}
      >
        {/* Top Enterprise Header — Sober Institutional Chrome */}
        <div className="px-6 py-3.5 bg-[#0F1F38] text-white flex items-center justify-between gap-4 shrink-0 border-b border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 id="simplified-wizard-title" className="text-sm sm:text-base font-bold tracking-tight">
                Asistente de configuración de salidas
              </h2>
              <span className="text-slate-400 text-xs hidden sm:inline">·</span>
              <span className="text-[11px] font-mono text-slate-300 tabular-nums hidden sm:inline">
                {creationMode === 'totalia' && !appliedInterpretation
                  ? 'Pendiente de interpretación normativa'
                  : `${autoCode} · ${selectedOutputType?.family} · ${jurisdiction}`}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {creationMode === 'totalia' && !appliedInterpretation
                ? 'Cargue los anexos normativos para que TOTALiA® proponga el tipo de salida y estructura conciliada.'
                : 'Defina la identidad, organice visualmente las columnas según el anexo técnico y vincule los formatos de destino.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 4-Step Horizontal Progress Navigation */}
        <nav
          aria-label="Pasos del asistente"
          className="bg-white border-b border-slate-200 px-6 grid grid-cols-2 sm:grid-cols-4 shrink-0"
        >
          {WIZARD_STEPS.map((s) => {
            const isActive = step === s.id;
            const isCompleted = step > s.id;
            const warningCount = wizardGuidance.stepBadges[s.id] || 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => navigateToWizardStep(s.id)}
                className={`py-2.5 px-2 flex items-center gap-2.5 text-left border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#0F1F38] text-[#0F1F38]'
                    : isCompleted
                    ? 'border-transparent text-slate-700 hover:text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                    warningCount > 0 && !isActive
                      ? 'bg-amber-600 text-white'
                      : isActive
                      ? 'bg-[#0F1F38] text-white'
                      : isCompleted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 border border-slate-300 text-slate-600'
                  }`}
                >
                  {warningCount > 0 && !isActive ? '!' : isCompleted ? <Check className="w-3 h-3" /> : s.id}
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-semibold truncate ${
                      isActive ? 'text-[#0F1F38]' : 'text-slate-700'
                    }`}
                  >
                    {s.label}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate hidden md:block">
                    {warningCount > 0
                      ? `${warningCount} pendiente(s) por revisar`
                      : s.id === 3 && formatSelections.length > 0
                      ? `${formatSelections.length} seleccionado(s)`
                      : s.detail}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Scrollable Content Area */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5 text-xs bg-[#F8FAFC]/50">
          {/* STEP 1: DEFINICIÓN INICIAL */}
          {step === 1 && (
            <div className="space-y-4 max-w-4xl mx-auto">
              {/* Clean 2-Mode Selector: TOTALiA® Normative Import vs. Manual Configuration */}
              <div className="bg-white border border-slate-200 rounded-md p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Modo de inicio del asistente"
                  className="grid grid-cols-2 gap-1.5 flex-1 sm:max-w-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    data-testid="wizard-mode-totalia"
                    aria-selected={creationMode === 'totalia'}
                    onClick={() => {
                      setCreationMode('totalia');
                      setPendingStepGuard(null);
                      if (!appliedInterpretation) setShowAnnexImporter(true);
                    }}
                    className={`px-3 py-2 rounded text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      creationMode === 'totalia'
                        ? 'bg-[#0F1F38] text-white'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <TotalReportLogo className="w-4 h-4 object-contain shrink-0" alt="TOTALiA®" />
                    <span className="truncate">Con anexo normativo (TOTALiA®)</span>
                    {totaliaState.attachedDocs.length > 0 && (
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.2 rounded tabular-nums ${
                          creationMode === 'totalia'
                            ? 'bg-white/20 text-white'
                            : 'bg-blue-100 text-[#1E4E8C]'
                        }`}
                      >
                        {totaliaState.attachedDocs.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    data-testid="wizard-mode-manual"
                    aria-selected={creationMode === 'manual'}
                    onClick={() => {
                      setCreationMode('manual');
                      setPendingStepGuard(null);
                      setShowAnnexImporter(false);
                    }}
                    className={`px-3 py-2 rounded text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      creationMode === 'manual'
                        ? 'bg-[#0F1F38] text-white'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Configuración manual</span>
                  </button>
                </div>

                {creationMode === 'totalia' && appliedInterpretation && (
                  <button
                    type="button"
                    onClick={() => setShowAnnexImporter((prev) => !prev)}
                    className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#1E4E8C]" />
                    <span>{showAnnexImporter ? 'Ocultar insumos' : 'Ver / re-analizar insumos'}</span>
                  </button>
                )}
              </div>

              {/* Unanalyzed / Unapplied TOTALiA® Guard when clicking Siguiente */}
              {pendingStepGuard && (
                <div
                  role="alert"
                  data-testid="wizard-unanalyzed-guard"
                  className="rounded-md border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold">
                        {pendingStepGuard.kind === 'unapplied'
                          ? 'La interpretación de TOTALiA® está lista pero aún no se ha aplicado'
                          : `Tiene ${
                              totaliaState.attachedDocs.length > 0
                                ? `${totaliaState.attachedDocs.length} documento(s) cargado(s)`
                                : 'especificaciones escritas'
                            } en TOTALiA® sin analizar`}
                      </div>
                      <p className="text-[11px] text-amber-900">
                        {pendingStepGuard.kind === 'unapplied'
                          ? 'Aplique la estructura interpretada para que el Paso 2 refleje exactamente los campos, formato y separador del anexo.'
                          : 'Sus insumos cargados se conservarán sin perderse, pero si avanza antes de analizar, el Paso 2 aún no reflejará la estructura normativa.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    {pendingStepGuard.kind === 'unapplied' ? (
                      <button
                        type="button"
                        data-testid="wizard-guard-apply-now"
                        onClick={handleApplyPendingTotaliaAndAdvance}
                        className="px-3 py-1.5 rounded bg-[#1E4E8C] hover:bg-[#163A69] text-white font-semibold cursor-pointer"
                      >
                        Aplicar estructura interpretada y continuar
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="wizard-guard-analyze-now"
                        onClick={() => {
                          setPendingStepGuard(null);
                          setShowAnnexImporter(true);
                          setExternalAnalyzeTrigger((n) => n + 1);
                        }}
                        className="px-3 py-1.5 rounded bg-[#1E4E8C] hover:bg-[#163A69] text-white font-semibold cursor-pointer"
                      >
                        Analizar con TOTALiA® ahora
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="wizard-guard-continue-anyway"
                      onClick={() => {
                        const target = pendingStepGuard.targetStep;
                        setPendingStepGuard(null);
                        if (validateBeforeAdvance()) {
                          setStep(target);
                        }
                      }}
                      className="px-3 py-1.5 rounded border border-amber-400 bg-white hover:bg-amber-100/70 text-amber-950 font-semibold cursor-pointer"
                    >
                      {pendingStepGuard.kind === 'unapplied'
                        ? 'Continuar sin aplicar'
                        : 'Continuar sin analizar (conservar archivos)'}
                    </button>
                  </div>
                </div>
              )}

              {/* TOTALiA® Importer Panel (persisted state survives step switches & Opciones Avanzadas) */}
              {creationMode === 'totalia' && (showAnnexImporter || !appliedInterpretation) && (
                <NormativeAnnexImportPanel
                  compact
                  persistedState={totaliaState}
                  onPersistedStateChange={setTotaliaState}
                  externalAnalyzeTrigger={externalAnalyzeTrigger}
                  outputTypes={outputTypes}
                  regulatoryFormats={regulatoryFormats}
                  existingCodes={existingCodes}
                  responsibleUser={responsibleUser}
                  defaultContractId={defaultContractId}
                  defaultChannelId={defaultChannelId}
                  fallbackJurisdiction={jurisdiction}
                  fallbackRegulator={effectiveRegulator}
                  receivingOrganisms={receivingOrganisms}
                  configuredOutputs={configuredOutputs}
                  associations={associations}
                  deliveryChannels={deliveryChannels}
                  defaultScenario="new"
                  onApplyInterpretation={handleApplyAnnexInterpretation}
                  onReuseExistingOutput={(out, action) => {
                    if (action === 'use_existing') {
                      onClose();
                      openOutputInBuilder(out.id, 1);
                    } else if (action === 'associate_by_reference') {
                      onClose();
                      openAssociationForOutput(out.id);
                    } else if (action === 'derive_variant') {
                      const variantCode = buildAutoOutputCode(`${out.code}-VAR`, existingCodes);
                      const created = deriveVariantFromOutput(
                        out.id,
                        variantCode,
                        `${out.name} (Variante)`
                      );
                      onClose();
                      if (created) openOutputInBuilder(created.id, 1);
                    } else if (action === 'duplicate_independent') {
                      const copyCode = buildAutoOutputCode(`${out.code}-COPIA`, existingCodes);
                      const created = duplicateOutputIndependently(
                        out.id,
                        copyCode,
                        `${out.name} (Copia independiente)`
                      );
                      onClose();
                      if (created) openOutputInBuilder(created.id, 1);
                    }
                  }}
                />
              )}

              {/* Compact Summary Banner Once TOTALiA® Has Been Applied */}
              {appliedInterpretation && (
                <div className="px-3.5 py-2.5 rounded-md border border-slate-200 bg-white text-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        Conciliado por TOTALiA®:
                      </span>{' '}
                      <span className="font-mono text-slate-700">
                        {appliedInterpretation.sourceFileName}
                      </span>{' '}
                      · <span className="tabular-nums">{selectedOutputType?.family}</span> ·{' '}
                      <span className="tabular-nums">{fields.length} campo(s)</span> ·{' '}
                      <span className="tabular-nums">
                        {appliedAiMeta?.validationRules?.length || 0} validación(es)
                      </span>
                    </div>
                  </div>
                  <ProcessedStructureExportMenu
                    label="Exportar estructura"
                    exportInput={{
                      outputName: name.trim() || 'Salida Regulatoria',
                      outputCode: autoCode,
                      family: selectedOutputType?.family || 'CSV',
                      jurisdiction,
                      regulator: effectiveRegulator,
                      fileNamePattern: appliedAiMeta?.composition?.fileNamePattern,
                      formatSettings,
                      fields,
                      sections: appliedAiMeta?.sections,
                      validationRules: appliedAiMeta?.validationRules,
                      interpretation: appliedInterpretation,
                    }}
                  />
                </div>
              )}

              {/* Identity, File Type & Jurisdiction Form — Shown ONLY in Manual Mode OR After TOTALiA® Analysis */}
              {(creationMode === 'manual' || Boolean(appliedInterpretation)) && (
                <>
                  {creationMode === 'manual' && (
                    <WizardGuidanceStrip
                      items={wizardGuidance.items}
                      onAction={handleGuidanceAction}
                    />
                  )}

                  <div className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <label
                          htmlFor="wizard-output-name"
                          className="text-xs font-semibold text-slate-800"
                        >
                          Nombre funcional de la salida *
                        </label>
                        <WizardHelpTooltip
                          label="Nombre funcional de la salida"
                          title="Identificación de la salida"
                          content="Use el nombre oficial del reporte o anexo (ej. «Formato 453 Cartera Mensual»). El código técnico único se genera automáticamente a partir de este nombre."
                          align="left"
                        />
                      </div>
                      <input
                        ref={nameInputRef}
                        id="wizard-output-name"
                        type="text"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (nameError && e.target.value.trim()) setNameError('');
                        }}
                        placeholder="Ej. Reporte Mensual de Cartera de Crédito"
                        className={`w-full border rounded-md px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E4E8C]/15 focus:border-[#1E4E8C] ${
                          nameError ? 'border-rose-500 bg-rose-50/40' : 'border-slate-300 bg-white'
                        }`}
                      />
                      {nameError ? (
                        <p className="mt-1.5 text-xs text-rose-700 font-medium">{nameError}</p>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          Código asignado:{' '}
                          <span className="font-mono font-semibold text-slate-800">{autoCode}</span> ·
                          Versión <span className="font-mono tabular-nums">1.0</span> · Borrador
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-800">
                            Tipo de archivo según anexo técnico *
                          </span>
                          <WizardHelpTooltip
                            label="Tipo de archivo según anexo técnico"
                            title="Familia técnica de serialización"
                            content="Seleccione la familia indicada por el organismo (CSV delimitado, TXT ancho fijo, XML, XLSX, PDF, XBRL o AVRO). También podrá cambiarlo directamente en el Paso 2."
                            align="left"
                          />
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Ajustable también en el Paso 2
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(['CSV', 'TXT', 'XML', 'AVRO', 'XBRL', 'PDF', 'XLSX'] as TechnicalFamily[]).map(
                          (fam) => {
                            const ot = outputTypes.find((t) => t.family === fam);
                            if (!ot) return null;
                            const isSelected = selectedOutputType?.id === ot.id;
                            return (
                              <button
                                key={ot.id}
                                type="button"
                                onClick={() => handleSelectOutputType(ot)}
                                className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-[#0F1F38] bg-slate-50 ring-1 ring-[#0F1F38]'
                                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono font-bold text-xs text-[#0F1F38]">
                                    {ot.family}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    .{ot.extension}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 mt-1 truncate">
                                  {FAMILY_DESCRIPTIONS[fam]}
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <label
                          htmlFor="wizard-jurisdiction"
                          className="text-xs font-semibold text-slate-800"
                        >
                          Jurisdicción / País *
                        </label>
                        <WizardHelpTooltip
                          label="Jurisdicción o país"
                          title="Ámbito regulatorio"
                          content="Filtra las entidades supervisoras y los formatos regulatorios compatibles disponibles en el Paso 3."
                          align="left"
                        />
                      </div>
                      <SearchableSelector
                        id="wizard-jurisdiction"
                        label="Jurisdicción / País"
                        value={jurisdiction}
                        displayValue={jurisdiction}
                        displayMeta={selectedCountryMeta}
                        searchPlaceholder="Buscar país de América o Europa..."
                        searchAriaLabel="Buscar país de América o Europa"
                        dropdownDirection="up"
                        options={countryOptions}
                        filterTabs={[
                          { value: 'ALL', label: `Todos (${AMERICAS_AND_EUROPE_COUNTRIES.length + 1})` },
                          {
                            value: 'América',
                            label: `América (${
                              AMERICAS_AND_EUROPE_COUNTRIES.filter((c) => c.region === 'América').length
                            })`,
                          },
                          {
                            value: 'Europa',
                            label: `Europa (${
                              AMERICAS_AND_EUROPE_COUNTRIES.filter((c) => c.region === 'Europa').length
                            })`,
                          },
                        ]}
                        activeFilterTab={countryRegionTab}
                        onFilterTabChange={(t) =>
                          setCountryRegionTab(t as 'ALL' | 'América' | 'Europa')
                        }
                        onSelect={(val) => handleJurisdictionChange(val)}
                        emptyText="No se encontraron países en América o Europa con ese criterio."
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <label
                          htmlFor="wizard-regulator"
                          className="text-xs font-semibold text-slate-800"
                        >
                          Entidad reguladora / de control
                        </label>
                        <WizardHelpTooltip
                          label="Entidad reguladora o de control"
                          title="Organismo receptor"
                          content="Seleccione el supervisor que recibe este archivo o elija «Sin entidad reguladora» si configura un reporte interno."
                          align="right"
                        />
                      </div>
                      <SearchableSelector
                        id="wizard-regulator"
                        label="Entidad reguladora / de control"
                        value={regulatorSelect}
                        displayValue={regulatorDisplayLabel}
                        searchPlaceholder="Buscar entidad de control por nombre o sigla..."
                        searchAriaLabel="Buscar entidad reguladora o de control"
                        dropdownDirection="up"
                        pinnedTopOptions={[
                          {
                            value: NO_REGULATOR_LABEL,
                            label: 'Sin entidad reguladora (Salida personalizada / Uso interno)',
                            meta: 'Formato propio o reporte gerencial sin ente regulador asignado',
                            keywords: 'sin entidad reguladora salida personalizada interna custom',
                          },
                        ]}
                        options={regulatorOptions}
                        pinnedBottomOptions={[
                          {
                            value: CUSTOM_REGULATOR_SENTINEL,
                            label: 'Otra entidad supervisora (especificar manualmente)...',
                            meta: 'Ingresar nombre personalizado de autoridad o receptor',
                            keywords: 'otra entidad manual especificar',
                          },
                        ]}
                        onSelect={(val) => handleRegulatorSelectChange(val)}
                        emptyText={`No hay entidades de control coincidentes para ${jurisdiction}.`}
                      />

                      {regulatorSelect === CUSTOM_REGULATOR_SENTINEL && (
                        <input
                          ref={customRegulatorInputRef}
                          type="text"
                          aria-label="Nombre de entidad supervisora personalizada"
                          value={customRegulatorName}
                          onChange={(e) => setCustomRegulatorName(e.target.value)}
                          placeholder="Escriba el nombre de la entidad o receptor..."
                          className="mt-2 w-full border border-slate-300 rounded-md px-3 py-1.5 bg-white text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
                        />
                      )}
                    </div>
                  </div>

                  {creationMode === 'manual' &&
                    wizardSimilarityReport &&
                    wizardSimilarityReport.candidates.length > 0 && (
                      <SimilarOutputsRecommendationPanel
                        compact
                        maxVisible={2}
                        title="Salidas existentes similares"
                        report={wizardSimilarityReport}
                        onUseExisting={(out) => {
                          onClose();
                          openOutputInBuilder(out.id, 1);
                        }}
                        onAssociateByReference={(out) => {
                          onClose();
                          openAssociationForOutput(out.id);
                        }}
                        onDeriveVariant={(out) => {
                          const variantCode = buildAutoOutputCode(name || `${out.code}-VAR`, existingCodes);
                          const created = deriveVariantFromOutput(
                            out.id,
                            variantCode,
                            name.trim() || `${out.name} (Variante)`
                          );
                          onClose();
                          if (created) openOutputInBuilder(created.id, 1);
                        }}
                        onDuplicateIndependent={(out) => {
                          const copyCode = buildAutoOutputCode(name || `${out.code}-COPIA`, existingCodes);
                          const created = duplicateOutputIndependently(
                            out.id,
                            copyCode,
                            name.trim() || `${out.name} (Copia)`
                          );
                          onClose();
                          if (created) openOutputInBuilder(created.id, 1);
                        }}
                      />
                    )}
                </>
              )}
            </div>
          )}

          {/* STEP 2: ESTRUCTURA INTERACTIVA Y VISTA PREVIA EN TIEMPO REAL */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Origin A: Structure directly interpreted from a Normative Annex by TOTALiA® */}
              {structureOrigin === 'annex' && appliedInterpretation ? (
                <div
                  data-testid="wizard-annex-structure-banner"
                  className="rounded-md border border-slate-200 bg-white px-4 py-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">
                          Estructura sugerida por TOTALiA® desde anexo técnico
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          <span className="font-mono text-slate-800">{appliedInterpretation.sourceFileName}</span> ·{' '}
                          <span className="tabular-nums">{fields.length} campo(s)</span> ·{' '}
                          <span className="tabular-nums">
                            {appliedAiMeta?.sections?.length ||
                              new Set(fields.map((f) => f.recordSection)).size}
                          </span>{' '}
                          sección(es) ·{' '}
                          <span className="tabular-nums">
                            {appliedAiMeta?.validationRules?.length || 0}
                          </span>{' '}
                          regla(s).
                        </p>
                        {appliedInterpretation.sufficiencyAssessment?.formatRationale && (
                          <p className="text-[11px] text-slate-700 mt-1 leading-snug">
                            <span className="font-semibold text-[#0F1F38]">
                              Coherencia normativa:
                            </span>{' '}
                            {appliedInterpretation.sufficiencyAssessment.formatRationale}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowManualStarterOverride((prev) => !prev)}
                        className="text-[11px] text-slate-600 hover:text-slate-900 underline font-medium cursor-pointer whitespace-nowrap"
                      >
                        {showManualStarterOverride
                          ? 'Ocultar plantillas'
                          : 'Cambiar origen'}
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenAdvancedOptions}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0F1F38] hover:bg-[#1E4E8C] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Abrir en Diagramador visual</span>
                      </button>
                    </div>
                  </div>

                  {showManualStarterOverride && (
                    <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-amber-800 flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Reemplazar los {fields.length} campos interpretados del anexo:
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStarterModeChange('five')}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                        >
                          Plantilla estándar (5)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStarterModeChange('single')}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                        >
                          Mínima (1)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStarterModeChange('empty')}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                        >
                          Vacía (0)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : annexZeroFieldsDetected && appliedInterpretation ? (
                /* Zero-field diagnostic when TOTALiA® could not extract structured fields */
                <div
                  data-testid="wizard-annex-zero-fields-diagnostic"
                  className="rounded-md border border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-amber-950">
                        TOTALiA® no identificó campos estructurados en “{appliedInterpretation.sourceFileName}”
                      </div>
                      <p className="text-[11px] text-amber-900">
                        No se aplicó ninguna plantilla genérica de forma automática. Seleccione cómo continuar:
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setShowAnnexImporter(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E4E8C] hover:bg-[#163A69] text-white font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reintentar con TOTALiA®</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnexZeroFieldsDetected(false)}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                    >
                      Continuar manual (0 campos)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStarterModeChange('five')}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                    >
                      Usar plantilla estándar (5)
                    </button>
                  </div>
                </div>
              ) : (
                /* Compact, Sober Origin Strip for Manual Creation / Templates */
                <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                      Base de estructura
                    </span>
                    <div
                      role="group"
                      aria-label="Seleccionar base de estructura inicial"
                      className="inline-flex rounded border border-slate-300 bg-white overflow-hidden divide-x divide-slate-200"
                    >
                      <button
                        type="button"
                        onClick={() => handleStarterModeChange('five')}
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          structureOrigin === 'template' && starterMode === 'five'
                            ? 'bg-[#0F1F38] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Estándar (5 campos)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStarterModeChange('single')}
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          structureOrigin === 'template' && starterMode === 'single'
                            ? 'bg-[#0F1F38] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Mínima (1 campo)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStarterModeChange('empty')}
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          structureOrigin === 'empty'
                            ? 'bg-[#0F1F38] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Vacía (manual)
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setCreationMode('totalia');
                      setShowAnnexImporter(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E4E8C] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {hasUnanalyzedTotaliaInputs
                        ? `Analizar ${totaliaState.attachedDocs.length || 1} insumo(s) guardado(s) en TOTALiA®`
                        : 'Importar desde anexo técnico con TOTALiA®'}
                    </span>
                  </button>
                </div>
              )}

              <WizardGuidanceStrip
                items={wizardGuidance.items}
                onAction={handleGuidanceAction}
              />

              {/* Graphical Vertical Column Reordering + Real-Time Approximate Output Preview */}
              <WizardGraphicalStructureEditor
                fields={fields}
                family={selectedOutputType?.family || 'CSV'}
                outputTypes={outputTypes}
                selectedOutputTypeId={selectedOutputType?.id || outputTypeId}
                onSelectOutputType={handleSelectOutputType}
                outputName={name}
                outputCode={autoCode}
                jurisdiction={jurisdiction}
                regulator={effectiveRegulator}
                structureOrigin={structureOrigin}
                formatSettings={formatSettings}
                onChangeFormatSettings={handleChangeFormatSettings}
                onReorderFields={handleReorderModalFields}
                onUpdateField={handleUpdateModalField}
                onDeleteField={handleDeleteModalField}
                onQuickAddField={handleQuickAddField}
                requestedFormatFieldId={requestedFormatFieldId}
                onClearRequestedFormatField={() => setRequestedFormatFieldId(null)}
                sections={appliedAiMeta?.sections}
                validationRules={appliedAiMeta?.validationRules}
                interpretation={appliedInterpretation}
                fileNamePattern={appliedAiMeta?.composition?.fileNamePattern}
              />
            </div>
          )}

          {/* STEP 3: ASOCIAR FORMATOS DE DESTINO (OPCIONAL / MULTI-SELECCIÓN) */}
          {step === 3 && (
            <div className="space-y-4">
              <WizardGuidanceStrip
                items={wizardGuidance.items}
                onAction={handleGuidanceAction}
              />

              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#1E4E8C]" />
                    <span>Asociación a uno o más formatos de destino (opcional)</span>
                    <WizardHelpTooltip
                      label="Asociación a formatos de destino"
                      title="Reutilización sin duplicar salidas"
                      content="Una misma configuración de salida puede vincularse a múltiples formatos regulatorios compatibles, definiendo transmisión, modalidad y estado inicial por cada vínculo."
                      align="left"
                    />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {isCustomNoRegulator
                      ? 'Esta salida está definida sin entidad reguladora (salida personalizada). Puede omitir este paso con Siguiente o vincular formatos existentes si planea reutilizarla.'
                      : 'Seleccione uno o más formatos regulatorios que utilizarán esta salida. Una misma salida puede asociarse a múltiples formatos compatibles sin duplicarse.'}
                  </p>
                </div>
                {formatSelections.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFormatSelections([])}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Limpiar selección ({formatSelections.length})
                  </button>
                )}
              </div>

              {/* Filter & Scope Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Buscar formato por código, nombre u organismo"
                    value={formatSearch}
                    onChange={(e) => setFormatSearch(e.target.value)}
                    placeholder="Buscar formato por código, nombre u organismo..."
                    className="w-full border border-slate-300 rounded-md pl-8 pr-3 py-1.5 bg-white text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
                  />
                </div>

                {!isCustomNoRegulator &&
                  regulatorSelect !== CUSTOM_REGULATOR_SENTINEL &&
                  jurisdiction !== 'Multirregulador' && (
                    <div className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setFormatScopeFilter('organism')}
                        className={`px-3 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                          formatScopeFilter === 'organism'
                            ? 'bg-[#1E4E8C] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Solo {selectedOrganismShortLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormatScopeFilter('country')}
                        className={`px-3 py-1.5 text-[11px] font-semibold border-l border-slate-300 cursor-pointer whitespace-nowrap ${
                          formatScopeFilter === 'country'
                            ? 'bg-[#1E4E8C] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Todos en {jurisdiction}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormatScopeFilter('all')}
                        className={`px-3 py-1.5 text-[11px] font-semibold border-l border-slate-300 cursor-pointer whitespace-nowrap ${
                          formatScopeFilter === 'all'
                            ? 'bg-[#1E4E8C] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Todo el catálogo
                      </button>
                    </div>
                  )}

                <span className="text-[11px] text-slate-500 font-mono tabular-nums ml-auto">
                  {candidateFormats.length} disponible(s) ·{' '}
                  <strong className="text-[#1E4E8C]">{formatSelections.length}</strong>{' '}
                  asociado(s)
                </span>
              </div>

              {/* Selectable Formats List */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-200 bg-white">
                  {candidateFormats.length === 0 ? (
                    <div className="py-8 px-4 text-center text-slate-500 space-y-2">
                      <p className="font-medium text-slate-700">
                        No hay formatos de destino registrados en el catálogo para {jurisdiction}
                        {formatScopeFilter === 'organism' ? ` (${selectedOrganismShortLabel})` : ''}.
                      </p>
                      <p className="text-[11px] text-slate-500 max-w-lg mx-auto">
                        Puede continuar directamente al paso 4 para crear la salida personalizada o multirregulador, o ampliar la búsqueda al catálogo completo.
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-1">
                        {formatScopeFilter === 'organism' && jurisdiction !== 'Multirregulador' && (
                          <button
                            type="button"
                            onClick={() => setFormatScopeFilter('country')}
                            className="text-[#1E4E8C] font-semibold hover:underline cursor-pointer"
                          >
                            Ver formatos de {jurisdiction}
                          </button>
                        )}
                        {formatScopeFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setFormatScopeFilter('all')}
                            className="text-[#1E4E8C] font-semibold hover:underline cursor-pointer"
                          >
                            Ver todo el catálogo de formatos
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    candidateFormats.map((fmt) => {
                      const selection = formatSelections.find((s) => s.formatId === fmt.id);
                      const isChecked = Boolean(selection);
                      const displayCode = fmt.code || fmt.internalCode || fmt.id;
                      const compatibleTrans = getCompatibleTransmissionsForFormat(
                        fmt,
                        transmissionTypes,
                        selectedOutputType?.family
                      );
                      const activeTrans = compatibleTrans.find(
                        (t) => t.id === selection?.transmissionTypeId
                      );
                      const validation =
                        isChecked && selection && livePreviewOutput
                          ? validateAssociationContext({
                              format: fmt,
                              transmissionType: activeTrans,
                              configuredOutput: livePreviewOutput,
                              outputType: selectedOutputType,
                              country:
                                jurisdiction === 'Multirregulador'
                                  ? fmt.country || fmt.jurisdiction
                                  : jurisdiction,
                              existingAssociations,
                              proposedStatus: selection.proposedStatus,
                              proposedModality: selection.modality,
                              proposedEnvironment: globalEnvironment,
                              proposedValidFrom: fmt.specificationValidity?.validFrom,
                            })
                          : null;

                      const entityTypesText =
                        fmt.applicableEntityTypes.length > 0
                          ? `${fmt.applicableEntityTypes.slice(0, 2).join(', ')}${
                              fmt.applicableEntityTypes.length > 2
                                ? ` (+${fmt.applicableEntityTypes.length - 2})`
                                : ''
                            }`
                          : 'Pendiente de clasificación';

                      return (
                        <div
                          key={fmt.id}
                          className={`p-3 transition-colors ${
                            isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              id={`wizard-fmt-${fmt.id}`}
                              aria-label={`Seleccionar formato ${displayCode}`}
                              checked={isChecked}
                              onChange={() => toggleFormatSelection(fmt)}
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-[#1E4E8C] focus:ring-[#1E4E8C] cursor-pointer"
                            />
                            <label
                              htmlFor={`wizard-fmt-${fmt.id}`}
                              className="flex-1 min-w-0 cursor-pointer"
                            >
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-mono font-bold text-[#1E4E8C] tabular-nums">
                                  {displayCode}
                                </span>
                                <span className="font-semibold text-slate-900">{fmt.name}</span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {fmt.regulator} · {fmt.country || fmt.jurisdiction} ·{' '}
                                {fmt.periodicity} · {fmt.normativeAvailability} · {entityTypesText}
                              </div>
                            </label>
                          </div>

                          {isChecked && selection && (
                            <div className="mt-2.5 ml-7 pt-2.5 border-t border-slate-200/80 space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                                    Tipo de transmisión
                                  </label>
                                  <select
                                    aria-label={`Tipo de transmisión para ${displayCode}`}
                                    value={selection.transmissionTypeId}
                                    onChange={(e) =>
                                      updateFormatSelection(fmt.id, {
                                        transmissionTypeId: e.target.value,
                                      })
                                    }
                                    className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-slate-900 text-[11px]"
                                  >
                                    {compatibleTrans.map((tr) => (
                                      <option key={tr.id} value={tr.id}>
                                        {tr.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                                    Modalidad
                                  </label>
                                  <select
                                    aria-label={`Modalidad para ${displayCode}`}
                                    value={selection.modality}
                                    onChange={(e) =>
                                      updateFormatSelection(fmt.id, {
                                        modality: e.target
                                          .value as WizardFormatSelection['modality'],
                                      })
                                    }
                                    className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-slate-900 text-[11px]"
                                  >
                                    <option value="Inicial">Inicial</option>
                                    <option value="Corrección">Corrección</option>
                                    <option value="Reemplazo">Reemplazo</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                                    Estado del vínculo ({globalEnvironment})
                                  </label>
                                  <select
                                    aria-label={`Estado asociación para ${displayCode}`}
                                    value={selection.proposedStatus}
                                    onChange={(e) =>
                                      updateFormatSelection(fmt.id, {
                                        proposedStatus: e.target
                                          .value as WizardFormatSelection['proposedStatus'],
                                      })
                                    }
                                    className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-slate-900 text-[11px]"
                                  >
                                    <option value="Borrador">Borrador</option>
                                    <option value="Instalada sin activar">
                                      Instalada sin activar
                                    </option>
                                    <option value="Activa">Activa</option>
                                  </select>
                                </div>
                              </div>

                              {validation && (
                                <div className="text-[11px]">
                                  {validation.blockers.length > 0 ? (
                                    <div className="flex items-start gap-1.5 text-rose-800 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                      <span>{validation.blockers[0]}</span>
                                    </div>
                                  ) : validation.warnings.length > 0 ? (
                                    <div className="flex items-start gap-1.5 text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                      <span>{validation.warnings[0]}</span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        Vínculo compatible con familia {selectedOutputType?.family}{' '}
                                        ({globalEnvironment}).
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: REVISIÓN Y CREACIÓN */}
          {step === 4 && (
            <div className="space-y-4">
              <WizardReadinessSummary
                checks={wizardGuidance.readinessChecklist}
                onGoToStep={(target) => setStep(target)}
              />

              <WizardGuidanceStrip
                items={wizardGuidance.items}
                onAction={handleGuidanceAction}
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Summary of Auto-filled Configuration */}
                <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
                    <FileCode2 className="w-4 h-4 text-[#1E4E8C]" />
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Configuración aplicada según anexo técnico
                    </h3>
                    <WizardHelpTooltip
                      label="Configuración aplicada"
                      title="Parámetros que se guardarán"
                      content="Resumen de la identidad, familia técnica, separador, codificación y nombre dinámico que quedarán persistidos en el borrador inicial."
                      align="left"
                    />
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div className="col-span-2">
                      <dt className="text-[11px] text-slate-500">Nombre funcional</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{name.trim()}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Código asignado</dt>
                      <dd className="font-mono font-bold text-slate-900 mt-0.5">{autoCode}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Versión y estado</dt>
                      <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                        v1.0 · Borrador
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Tipo de archivo</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">
                        {selectedOutputType?.family} (.{selectedOutputType?.extension})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Codificación / Separador</dt>
                      <dd className="font-mono text-slate-900 mt-0.5">
                        {formatSettings.encoding} ·{' '}
                        {selectedOutputType?.family === 'CSV' ||
                        selectedOutputType?.family === 'TXT'
                          ? getSeparatorMetadata(formatSettings.delimiter).label
                          : 'Estándar'}
                        {formatSettings.includeHeader ? ' · Con encabezado' : ' · Sin encabezado'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Jurisdicción y entidad</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {jurisdiction} · {effectiveRegulator}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Origen y validaciones</dt>
                      <dd
                        className="text-slate-900 mt-0.5 truncate"
                        title={`${defaultContractName} · ${defaultChannelName}`}
                      >
                        {defaultContractName} ·{' '}
                        {appliedAiMeta?.validationRules?.length
                          ? `${appliedAiMeta.validationRules.length} regla(s) normativa(s)`
                          : defaultChannelName}
                      </dd>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-slate-100">
                      <dt className="text-[11px] text-slate-500">Nombre dinámico resultante</dt>
                      <dd className="font-mono font-semibold text-[#1E4E8C] mt-0.5 break-all">
                        {resolvedFileNamePreview}
                      </dd>
                    </div>
                    {step4PreviewSnippet && step4PreviewSnippet.serializedLines.length > 0 && (
                      <div className="col-span-2 pt-2 border-t border-slate-100">
                        <dt className="text-[11px] text-slate-500 mb-1">
                          Muestra aproximada del formato de salida
                        </dt>
                        <dd className="bg-[#0F172A] text-slate-100 font-mono text-[10px] rounded p-2.5 overflow-x-auto whitespace-pre leading-relaxed">
                          {step4PreviewSnippet.serializedLines.slice(0, 3).join('\n')}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>

                {/* Compact Preview of Defined Structure */}
                <div className="lg:col-span-6 border border-slate-200 rounded-md overflow-hidden flex flex-col bg-white">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Estructura de salida ({fields.length} campos)
                    </h3>
                    <div className="flex items-center gap-2.5">
                      <ProcessedStructureExportMenu
                        label="Exportar estructura"
                        exportInput={{
                          outputName: name.trim() || 'Salida Regulatoria',
                          outputCode: autoCode,
                          family: selectedOutputType?.family || 'CSV',
                          jurisdiction,
                          regulator: effectiveRegulator,
                          fileNamePattern: appliedAiMeta?.composition?.fileNamePattern,
                          formatSettings,
                          fields,
                          sections: appliedAiMeta?.sections,
                          validationRules: appliedAiMeta?.validationRules,
                          interpretation: appliedInterpretation,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="text-[11px] font-semibold text-[#1E4E8C] hover:underline cursor-pointer"
                      >
                        Editar campos
                      </button>
                    </div>
                  </div>

                  <div className="overflow-y-auto max-h-60">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase">
                          <th className="py-1.5 px-3">#</th>
                          <th className="py-1.5 px-3">Campo</th>
                          <th className="py-1.5 px-3">Tipo</th>
                          <th className="py-1.5 px-3 text-right">Long.</th>
                          <th className="py-1.5 px-3 text-center">Oblig.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {fields.map((f) => (
                          <tr key={f.id}>
                            <td className="py-1.5 px-3 font-mono text-slate-500 tabular-nums">
                              {f.order}
                            </td>
                            <td className="py-1.5 px-3">
                              <div className="font-medium text-slate-900">{f.label}</div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {f.technicalName}
                              </div>
                            </td>
                            <td className="py-1.5 px-3 text-slate-700">{f.dataType}</td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-800">
                              {f.length}
                            </td>
                            <td className="py-1.5 px-3 text-center text-slate-700">
                              {f.required ? 'Sí' : 'No'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Destination Formats Association Review */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#1E4E8C]" />
                    <span>Formatos de destino a asociar ({formatSelections.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-[11px] font-semibold text-[#1E4E8C] hover:underline cursor-pointer"
                  >
                    Modificar formatos
                  </button>
                </div>

                {formatSelections.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-600 bg-white">
                    {isCustomNoRegulator
                      ? 'Salida personalizada sin formatos regulatorios vinculados inicialmente. Podrá asociarlos después desde el catálogo o D. Formatos y asociaciones.'
                      : 'No se seleccionaron formatos en este momento. Podrá asociarlos después desde el catálogo o desde D. Formatos y asociaciones.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto bg-white">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase">
                          <th className="py-2 px-3.5">Formato</th>
                          <th className="py-2 px-3">Organismo · País</th>
                          <th className="py-2 px-3">Transmisión</th>
                          <th className="py-2 px-3">Modalidad</th>
                          <th className="py-2 px-3.5">Estado inicial</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {formatSelections.map((sel) => {
                          const fmt = regulatoryFormats.find((f) => f.id === sel.formatId);
                          const trans = transmissionTypes.find(
                            (t) => t.id === sel.transmissionTypeId
                          );
                          const code = fmt?.code || fmt?.internalCode || sel.formatId;
                          return (
                            <tr key={sel.formatId}>
                              <td className="py-2 px-3.5">
                                <span className="font-mono font-bold text-[#1E4E8C] mr-1.5 tabular-nums">
                                  {code}
                                </span>
                                <span className="font-medium text-slate-900">
                                  {fmt?.name || ''}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-600">
                                {fmt?.regulator} · {fmt?.country || fmt?.jurisdiction}
                              </td>
                              <td className="py-2 px-3 text-slate-700">{trans?.name || '—'}</td>
                              <td className="py-2 px-3 text-slate-700">{sel.modality}</td>
                              <td className="py-2 px-3.5 font-medium text-slate-800">
                                {sel.proposedStatus}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {appliedInterpretation && appliedInterpretation.uninterpretedItems.length > 0 && (
                <div className="border border-amber-300 bg-amber-50/75 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Aspectos del anexo “{appliedInterpretation.sourceFileName}” no interpretados o pendientes ({appliedInterpretation.uninterpretedItems.length})
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-[11px] text-slate-800">
                    {appliedInterpretation.uninterpretedItems.map((item, idx) => (
                      <li key={`${item.aspect}-${idx}`} className="bg-white border border-amber-200 rounded p-2">
                        <span className="font-bold text-slate-900">{item.aspect}</span>{' '}
                        <span className="text-amber-800 font-semibold">[{item.category}]</span>:{' '}
                        {item.reason} — <span className="text-slate-600">{item.recommendedAction}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  ¿Requiere reglas de validación personalizadas, empaquetado ZIP, mapeo manual de fuentes cliente o edición XML/TXT avanzada?
                </span>
                <button
                  type="button"
                  onClick={handleOpenAdvancedOptions}
                  className="text-[#1E4E8C] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Continuar en Opciones avanzadas →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Enterprise Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleOpenAdvancedOptions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#1E4E8C]" />
            {structureOrigin === 'annex'
              ? 'Abrir en Diagramador visual'
              : 'Opciones avanzadas / Diagramador'}
          </button>

          <div className="flex items-center gap-2.5 ml-auto">
            {step === 1 ? (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoPrev}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={handleGoNext}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E4E8C] hover:bg-[#163A69] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Siguiente
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinishCreate}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded bg-[#1E4E8C] hover:bg-[#163A69] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {structureOrigin === 'annex'
                  ? 'Crear borrador y abrir en Diagramador visual'
                  : 'Crear salida'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
