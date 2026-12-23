import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  CatalogSourceFormatEntry,
  ConfiguredOutput,
  DaqueFormatProfile,
  DataContract,
  DeliveryChannel,
  EntityTypeDefinition,
  EnvironmentDeploymentState,
  ExecutionRun,
  FormatLifecycleStatus,
  FormatOutputAssociation,
  FormatVersionEntry,
  LifecycleStatus,
  NormativeSourceDoc,
  OutputType,
  ReceivingOrganismDefinition,
  RegulatoryFormat,
  SourceExecutionBatch,
  StructureField,
  TotaliaSuggestion,
  TransmissionType,
  UserRole,
} from '../domain/types';
import {
  ENTITY_TYPES_CATALOG,
  INITIAL_ASSOCIATIONS,
  INITIAL_CATALOG_SOURCE_FORMATS,
  INITIAL_CONFIGURED_OUTPUTS,
  INITIAL_DAQUE_PROFILES,
  INITIAL_DATA_CONTRACTS,
  INITIAL_DELIVERY_CHANNELS,
  INITIAL_ENVIRONMENT_DEPLOYMENTS,
  INITIAL_EXECUTION_RUNS,
  INITIAL_NORMATIVE_SOURCES,
  INITIAL_OUTPUT_TYPES,
  INITIAL_RECEIVING_ORGANISMS,
  INITIAL_REGULATORY_FORMATS,
  INITIAL_TOTALIA_SUGGESTIONS,
  INITIAL_TRANSMISSION_TYPES,
} from '../domain/seedData';
import {
  WizardFormatSelection,
  analyzeSourceStructureUpdateImpact,
  applyNewBaseToVariant,
  areOutputsInSameLogicalFamily,
  buildVariantInheritanceSpec,
  buildWizardAssociationRecords,
  compareVariantWithBaseVersion,
  evaluateFormatDependencies,
  generateOutputArtifact,
  resolveAssociationCountryContext,
  resolveExactOutputForAssociation,
  resolveFormatAssociation,
  validateAssociationContext,
  validateVariantIntegrity,
  validateVariantNormativeProtection,
  validateVersionAdoptionInAssociation,
} from '../domain/engine';
import {
  WizardSessionSnapshot,
  syncAdvancedBuilderDraftIntoWizardSession,
} from '../domain/wizardSessionTypes';
import {
  computeCanonicalOutputFingerprint,
  formatSha256Digest,
  sha256HexFromBytes,
} from '../domain/cryptoIntegrity';
import { encodeTextToPhysicalBytes } from '../domain/physicalEncoding';
import {
  ARTIFACTS_STORAGE_KEY,
  CORRUPT_BACKUP_KEY,
  LEGACY_STORAGE_KEY,
  PRIMARY_STORAGE_KEY,
  PersistenceIssue,
  clearSecondaryRunArtifacts,
  loadPersistedConfiguratorState,
  readCorruptBackupPayload,
  savePersistedConfiguratorState,
} from '../domain/localPersistence';

export type ActiveModuleView =
  | 'dashboard'
  | 'output-types'
  | 'builder'
  | 'associations'
  | 'governance'
  | 'totalia'
  | 'simulator'
  | 'help';

function getNowDate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getNowDateTime(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

function getNowTimeOnly(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${min}:${ss}`;
}

interface ConfiguratorContextValue {
  // Navigation & Global Context
  activeModule: ActiveModuleView;
  setActiveModule: (m: ActiveModuleView) => void;
  selectedOutputId: string;
  setSelectedOutputId: (id: string) => void;
  activeBuilderStep: number;
  setActiveBuilderStep: (step: number) => void;
  globalPeriod: string;
  setGlobalPeriod: (p: string) => void;
  globalEnvironment: 'QA' | 'Producción';
  setGlobalEnvironment: (env: 'QA' | 'Producción') => void;
  globalEntity: string;
  setGlobalEntity: (ent: string) => void;
  activeUserRole: UserRole;
  setActiveUserRole: (role: UserRole) => void;
  lastSavedAt: string;

  // Domain Repositories
  outputTypes: OutputType[];
  configuredOutputs: ConfiguredOutput[];
  dataContracts: DataContract[];
  catalogSourceFormats: CatalogSourceFormatEntry[];
  daqueProfiles: DaqueFormatProfile[];
  regulatoryFormats: RegulatoryFormat[];
  receivingOrganisms: ReceivingOrganismDefinition[];
  entityTypes: EntityTypeDefinition[];
  transmissionTypes: TransmissionType[];
  deliveryChannels: DeliveryChannel[];
  associations: FormatOutputAssociation[];
  environmentDeployments: EnvironmentDeploymentState[];
  totaliaSuggestions: TotaliaSuggestion[];
  executionRuns: ExecutionRun[];
  normativeSources: NormativeSourceDoc[];

  // Toast / Notification Banner
  bannerMessage: { type: 'success' | 'warning' | 'error' | 'info'; text: string } | null;
  notify: (type: 'success' | 'warning' | 'error' | 'info', text: string) => void;
  clearBanner: () => void;

  // Actions — Output Types
  saveOutputType: (typeItem: OutputType) => void;

  // Actions — Regulatory Formats, Receiving Organisms & Entity Types
  addReceivingOrganism: (org: ReceivingOrganismDefinition) => void;
  createRegulatoryFormat: (format: RegulatoryFormat) => void;
  updateRegulatoryFormat: (updated: RegulatoryFormat) => void;
  editRegulatoryFormat: (
    updated: RegulatoryFormat,
    createNewVersion: boolean,
    changeSummary: string
  ) => void;
  deleteRegulatoryFormat: (formatId: string) => { deleted: boolean; reason: string };
  toggleFormatLifecycleStatus: (
    formatId: string,
    nextStatus: FormatLifecycleStatus,
    reason: string
  ) => void;
  openAssociationForFormat: (formatId: string, preselectedOutputId?: string) => void;
  preselectedAssocFormatId: string | null;
  setPreselectedAssocFormatId: (id: string | null) => void;
  createNewOutputForFormat: (format: RegulatoryFormat) => ConfiguredOutput;

  // Actions — Data Sources, Structures & Execution Batches (Paso 3)
  saveDataContract: (contract: DataContract, propagateImpactToOutputId?: string) => void;
  saveCatalogSourceFormat: (entry: CatalogSourceFormatEntry) => void;
  importCatalogEntriesBatch: (
    entries: CatalogSourceFormatEntry[],
    mode: 'reconcile' | 'append'
  ) => void;
  registerStructureForCatalogEntry: (catalogId: string, contract: DataContract) => void;
  addExecutionBatchToContract: (contractId: string, batch: SourceExecutionBatch) => void;

  // Actions — Configured Outputs & Versioning
  openOutputInBuilder: (outputId: string, step?: number) => void;
  openAssociationForOutput: (outputId: string) => void;
  preselectedAssocOutputId: string | null;
  setPreselectedAssocOutputId: (id: string | null) => void;
  saveConfiguredOutput: (updated: ConfiguredOutput, silent?: boolean) => boolean;
  confirmAndPersistOutput: (
    updated: ConfiguredOutput,
    auditSummary?: string
  ) => { ok: boolean; error?: string; persistedOutput?: ConfiguredOutput };
  deleteConfiguredOutput: (outputId: string) => boolean;
  createNewRevisionFromOutput: (baseOutputId: string, justification: string) => ConfiguredOutput | null;
  deriveVariantFromOutput: (baseOutputId: string, newCode: string, newName: string) => ConfiguredOutput | null;
  adoptNewBaseInVariant: (variantId: string, candidateBaseId: string) => boolean;
  duplicateOutputIndependently: (baseOutputId: string, newCode: string, newName: string) => ConfiguredOutput | null;
  transitionOutputStatus: (outputId: string, nextStatus: LifecycleStatus, justification: string) => boolean;

  // Actions — Associations
  saveAssociation: (assoc: FormatOutputAssociation, silent?: boolean) => boolean;
  deleteAssociation: (assocId: string) => void;
  unlinkAssociation: (assocId: string, reason?: string) => void;
  adoptOutputVersionInAssociation: (
    assocId: string,
    newVersion: string,
    targetOutputId?: string
  ) => boolean;

  // Actions — Environment Distribution & Activation
  runEnvironmentAction: (
    deploymentId: string,
    action: 'Notificar' | 'Descargar' | 'Instalar' | 'Activar' | 'Revertir'
  ) => void;

  // Actions — TOTALiA Suggestions & Normative Sources
  decideTotaliaSuggestion: (suggestionId: string, decision: 'Aceptada en borrador' | 'Rechazada') => void;
  registerNormativeSourceDoc: (doc: NormativeSourceDoc) => NormativeSourceDoc;

  // Actions — Execution & Simulation
  executeSimulatedRun: (params: {
    formatId?: string;
    transmissionTypeId?: string;
    modality?: 'Inicial' | 'Corrección' | 'Reemplazo';
    configuredOutputId?: string;
    configuredOutputVersion?: string;
    cutoffPeriod: string;
    environment: 'QA' | 'Producción';
    injectZeroBalanceError?: boolean;
    injectOverflowError?: boolean;
  }) => ExecutionRun | null;
  updateRunDeliveryState: (runId: string, nextDeliveryState: ExecutionRun['deliveryState'], ack?: string) => void;

  // Output Wizard Session & Bidirectional Handoff with Opciones Avanzadas
  isWizardOpen: boolean;
  wizardSession: WizardSessionSnapshot | null;
  openOutputWizard: (options?: { resume?: boolean }) => void;
  closeOutputWizard: (options?: { keepSession?: boolean }) => void;
  saveWizardSession: (snapshot: WizardSessionSnapshot | null) => void;
  handoffWizardToAdvancedBuilder: (
    draft: ConfiguredOutput,
    sessionSnapshot: WizardSessionSnapshot,
    targetBuilderStep?: number
  ) => void;
  returnFromAdvancedBuilderToWizard: (latestBuilderDraft: ConfiguredOutput) => void;
  completeOutputWizard: (
    created: ConfiguredOutput,
    formatSelections: WizardFormatSelection[],
    openAdvancedBuilder: boolean
  ) => void;

  // Persistence Export / Import / Reset & Storage Health
  persistenceIssue: PersistenceIssue | null;
  clearPersistenceIssue: () => void;
  exportCorruptPersistenceBackup: () => string | null;
  trimPersistedRunArtifacts: () => void;
  exportDomainJson: () => string;
  importDomainJson: (rawJson: string) => boolean;
  restoreBackupSnapshot: () => boolean;
  resetDemoData: () => void;
}

const STORAGE_KEY = PRIMARY_STORAGE_KEY;
const BACKUP_STORAGE_KEY = 'total_report_configurator_backup_v14';

const ConfiguratorContext = createContext<ConfiguratorContextValue | undefined>(undefined);

export const ConfiguratorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeModuleState, setActiveModuleState] = useState<ActiveModuleView>('dashboard');
  const [selectedOutputId, setSelectedOutputId] = useState<string>('OUT-CSV-DEMO-A');
  const [preselectedAssocOutputId, setPreselectedAssocOutputId] = useState<string | null>(null);
  const [preselectedAssocFormatId, setPreselectedAssocFormatId] = useState<string | null>(null);
  const [activeBuilderStep, setActiveBuilderStep] = useState<number>(1);
  const [globalPeriod, setGlobalPeriod] = useState<string>('2026-11');
  const [globalEnvironment, setGlobalEnvironment] = useState<'QA' | 'Producción'>('QA');
  const [globalEntity, setGlobalEntity] = useState<string>('Entidad DEMO');
  const [activeUserRole, setActiveUserRole] = useState<UserRole>('Implementador técnico / regulatorio');
  const [lastSavedAt, setLastSavedAt] = useState<string>(getNowTimeOnly());
  const [isWizardOpen, setIsWizardOpen] = useState<boolean>(false);
  const [wizardSession, setWizardSession] = useState<WizardSessionSnapshot | null>(null);

  const [outputTypes, setOutputTypes] = useState<OutputType[]>(INITIAL_OUTPUT_TYPES);
  const [configuredOutputs, setConfiguredOutputs] = useState<ConfiguredOutput[]>(INITIAL_CONFIGURED_OUTPUTS);
  const [dataContracts, setDataContracts] = useState<DataContract[]>(INITIAL_DATA_CONTRACTS);
  const [catalogSourceFormats, setCatalogSourceFormats] = useState<CatalogSourceFormatEntry[]>(
    INITIAL_CATALOG_SOURCE_FORMATS
  );
  const [daqueProfiles] = useState<DaqueFormatProfile[]>(INITIAL_DAQUE_PROFILES);
  const [regulatoryFormats, setRegulatoryFormats] = useState<RegulatoryFormat[]>(INITIAL_REGULATORY_FORMATS);
  const [receivingOrganisms, setReceivingOrganisms] = useState<ReceivingOrganismDefinition[]>(
    INITIAL_RECEIVING_ORGANISMS
  );
  const [entityTypes] = useState<EntityTypeDefinition[]>(ENTITY_TYPES_CATALOG);
  const [transmissionTypes] = useState<TransmissionType[]>(INITIAL_TRANSMISSION_TYPES);
  const [deliveryChannels] = useState<DeliveryChannel[]>(INITIAL_DELIVERY_CHANNELS);
  const [associations, setAssociations] = useState<FormatOutputAssociation[]>(INITIAL_ASSOCIATIONS);
  const [environmentDeployments, setEnvironmentDeployments] = useState<EnvironmentDeploymentState[]>(
    INITIAL_ENVIRONMENT_DEPLOYMENTS
  );
  const [totaliaSuggestions, setTotaliaSuggestions] = useState<TotaliaSuggestion[]>(INITIAL_TOTALIA_SUGGESTIONS);
  const [executionRuns, setExecutionRuns] = useState<ExecutionRun[]>(INITIAL_EXECUTION_RUNS);
  const [normativeSources, setNormativeSources] = useState<NormativeSourceDoc[]>(INITIAL_NORMATIVE_SOURCES);

  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'warning' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [persistenceIssue, setPersistenceIssue] = useState<PersistenceIssue | null>(null);
  const blockStorageOverwriteRef = useRef<boolean>(false);
  const hasHydratedRef = useRef<boolean>(false);

  const notify = (type: 'success' | 'warning' | 'error' | 'info', text: string) => {
    setBannerMessage({ type, text });
  };

  const clearBanner = () => setBannerMessage(null);
  const clearPersistenceIssue = () => setPersistenceIssue(null);

  // Clear stale banners when switching top-level screens from the menu
  const setActiveModule = (m: ActiveModuleView) => {
    if (m !== activeModuleState) {
      setBannerMessage(null);
    }
    setActiveModuleState(m);
  };

  // Load persisted state from localStorage safely (never silently overwriting corrupt JSON)
  useEffect(() => {
    try {
      const savedV14 = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (savedV14 && !localStorage.getItem(BACKUP_STORAGE_KEY)) {
        try {
          localStorage.setItem(BACKUP_STORAGE_KEY, savedV14);
        } catch {
          // Best-effort legacy backup copy
        }
      }
    } catch {
      // Handled by loadPersistedConfiguratorState below
    }

    const loadResult = loadPersistedConfiguratorState(localStorage);

    if (loadResult.status === 'corrupt') {
      blockStorageOverwriteRef.current = true;
      setPersistenceIssue(loadResult.issue);
      notify(
        'error',
        loadResult.issue?.message ||
          'Se detectaron datos corruptos en el almacenamiento local. Se bloqueó la sobrescritura automática.'
      );
      hasHydratedRef.current = true;
      return;
    }

    if (loadResult.status === 'ok' && loadResult.state) {
      const parsed = loadResult.state as Record<string, any>;
      if (parsed.outputTypes) setOutputTypes(parsed.outputTypes);
      if (parsed.configuredOutputs && Array.isArray(parsed.configuredOutputs)) {
        const seedMap = new Map(INITIAL_CONFIGURED_OUTPUTS.map((o) => [o.id, o]));
        const reconciledOutputs = parsed.configuredOutputs.map((o: ConfiguredOutput) => {
          const seed = seedMap.get(o.id);
          const normalizedCatId =
            o.sourceCatalogEntryId === 'CAT-PE-411'
              ? 'CAT-PE-440'
              : o.sourceCatalogEntryId || seed?.sourceCatalogEntryId;
          return {
            ...o,
            sourceCatalogEntryId: normalizedCatId,
            selectedSourceExecutionId:
              o.selectedSourceExecutionId || seed?.selectedSourceExecutionId,
          };
        });
        setConfiguredOutputs(reconciledOutputs);
      }
        if (parsed.dataContracts && Array.isArray(parsed.dataContracts)) {
          const seedContractMap = new Map(INITIAL_DATA_CONTRACTS.map((c) => [c.id, c]));
          const mergedContracts = parsed.dataContracts.map((c: DataContract) => {
            const seed = seedContractMap.get(c.id);
            if (!seed) return c;
            const existingBatchIds = new Set((c.executionBatches || []).map((b) => b.id));
            const missingSeedBatches = (seed.executionBatches || []).filter(
              (b) => !existingBatchIds.has(b.id)
            );
            const reconciledBatches = [
              ...(c.executionBatches || []).map((b) => {
                const seedBatch = (seed.executionBatches || []).find((sb) => sb.id === b.id);
                return seedBatch
                  ? {
                      ...b,
                      cutoffDate: b.cutoffDate || seedBatch.cutoffDate,
                      sourceCatalogEntryId:
                        b.sourceCatalogEntryId || seedBatch.sourceCatalogEntryId,
                      sourceStructureVersion:
                        b.sourceStructureVersion || seedBatch.sourceStructureVersion,
                    }
                  : b;
              }),
              ...missingSeedBatches,
            ];
            return {
              ...c,
              executionBatches: reconciledBatches,
            };
          });
          const existingIds = new Set(mergedContracts.map((c: DataContract) => c.id));
          const missingSeed = INITIAL_DATA_CONTRACTS.filter((c) => !existingIds.has(c.id));
          setDataContracts([...mergedContracts, ...missingSeed]);
        }
        if (parsed.catalogSourceFormats && Array.isArray(parsed.catalogSourceFormats)) {
          const seedCatById = new Map(INITIAL_CATALOG_SOURCE_FORMATS.map((e) => [e.id, e]));
          // Remove deprecated erroneous seed IDs (CAT-PE-411, CAT-PE-501) and update corrected seed entries
          const filteredPersisted = parsed.catalogSourceFormats
            .filter(
              (e: CatalogSourceFormatEntry) => e.id !== 'CAT-PE-411' && e.id !== 'CAT-PE-501'
            )
            .map((e: CatalogSourceFormatEntry) => {
              const seedEntry = seedCatById.get(e.id);
              return seedEntry ? { ...seedEntry, linkedDataContractId: e.linkedDataContractId || seedEntry.linkedDataContractId } : e;
            });
          const existingCatIds = new Set(
            filteredPersisted.map((e: CatalogSourceFormatEntry) => e.id)
          );
          const missingCatSeed = INITIAL_CATALOG_SOURCE_FORMATS.filter(
            (e) => !existingCatIds.has(e.id)
          );
          setCatalogSourceFormats([...filteredPersisted, ...missingCatSeed]);
        }
        if (parsed.associations) setAssociations(parsed.associations);
        if (parsed.environmentDeployments) setEnvironmentDeployments(parsed.environmentDeployments);
        if (parsed.regulatoryFormats && Array.isArray(parsed.regulatoryFormats)) {
          const seedMap = new Map(INITIAL_REGULATORY_FORMATS.map((f) => [f.id, f]));
          const merged = parsed.regulatoryFormats.map((f: RegulatoryFormat) => {
            const seed = seedMap.get(f.id);
            if (!seed) return f;
            return {
              ...seed,
              ...f,
              applicableEntityTypes: f.applicableEntityTypes !== undefined ? f.applicableEntityTypes : seed.applicableEntityTypes,
              classificationStatus: f.classificationStatus || seed.classificationStatus,
              internalCode: f.internalCode || seed.internalCode,
              sourceUrl: f.sourceUrl || seed.sourceUrl,
              consultationDate: f.consultationDate || seed.consultationDate,
              verificationLevel: f.verificationLevel || seed.verificationLevel,
              lifecycleStatus: f.lifecycleStatus || seed.lifecycleStatus,
              reportingModality: f.reportingModality || seed.reportingModality,
              issuingOrganism: f.issuingOrganism || seed.issuingOrganism,
              versionHistory: f.versionHistory || seed.versionHistory,
            };
          });
          const existingIds = new Set(merged.map((f: RegulatoryFormat) => f.id));
          const missing = INITIAL_REGULATORY_FORMATS.filter((f) => !existingIds.has(f.id));
          setRegulatoryFormats([...merged, ...missing]);
        }
        if (parsed.receivingOrganisms && Array.isArray(parsed.receivingOrganisms)) {
          const existingOrgIds = new Set(
            parsed.receivingOrganisms.map((o: ReceivingOrganismDefinition) => o.id)
          );
          const missingOrgs = INITIAL_RECEIVING_ORGANISMS.filter(
            (o) => !existingOrgIds.has(o.id)
          );
          setReceivingOrganisms([...parsed.receivingOrganisms, ...missingOrgs]);
        }
        if (parsed.totaliaSuggestions) setTotaliaSuggestions(parsed.totaliaSuggestions);
        if (parsed.executionRuns) setExecutionRuns(parsed.executionRuns);
        if (parsed.normativeSources && Array.isArray(parsed.normativeSources)) {
          const existingDocIds = new Set(
            parsed.normativeSources.map((d: NormativeSourceDoc) => d.id)
          );
          const missingSeedDocs = INITIAL_NORMATIVE_SOURCES.filter(
            (d) => !existingDocIds.has(d.id)
          );
          setNormativeSources([...parsed.normativeSources, ...missingSeedDocs]);
        }
      }
    hasHydratedRef.current = true;
  }, []);

  // Save state changes to localStorage safely (separates bulky run artifacts, detects QuotaExceededError, honors corrupt-overwrite guard)
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    if (blockStorageOverwriteRef.current) return;

    const payload = {
      outputTypes,
      configuredOutputs,
      dataContracts,
      catalogSourceFormats,
      regulatoryFormats,
      receivingOrganisms,
      associations,
      environmentDeployments,
      totaliaSuggestions,
      executionRuns,
      normativeSources,
    };

    const result = savePersistedConfiguratorState(localStorage, payload, {
      blockOverwrite: blockStorageOverwriteRef.current,
    });

    if (result.ok) {
      setLastSavedAt(getNowTimeOnly());
      if (result.issue) {
        setPersistenceIssue(result.issue);
        notify(result.issue.severity, result.issue.message);
      } else {
        setPersistenceIssue((prev) =>
          prev && prev.kind !== 'CORRUPT_JSON' ? null : prev
        );
      }
    } else if (!result.skippedDueToGuard && result.issue) {
      setPersistenceIssue(result.issue);
      notify(result.issue.severity, result.issue.message);
    }
  }, [
    outputTypes,
    configuredOutputs,
    dataContracts,
    catalogSourceFormats,
    regulatoryFormats,
    receivingOrganisms,
    associations,
    environmentDeployments,
    totaliaSuggestions,
    executionRuns,
    normativeSources,
  ]);

  const openOutputInBuilder = (outputId: string, step = 1) => {
    setSelectedOutputId(outputId);
    setActiveBuilderStep(step);
    setActiveModuleState('builder');
  };

  const openAssociationForOutput = (outputId: string) => {
    setSelectedOutputId(outputId);
    setPreselectedAssocOutputId(outputId);
    setActiveModuleState('associations');
  };

  const openAssociationForFormat = (formatId: string, preselectedOutputId?: string) => {
    setPreselectedAssocFormatId(formatId);
    if (preselectedOutputId) {
      setSelectedOutputId(preselectedOutputId);
      setPreselectedAssocOutputId(preselectedOutputId);
    }
    setActiveModuleState('associations');
  };

  const registerNormativeSourceDoc = (doc: NormativeSourceDoc): NormativeSourceDoc => {
    let resolvedDoc = doc;
    setNormativeSources((prev) => {
      const existing = prev.find(
        (d) =>
          d.id === doc.id ||
          (doc.fileName && d.fileName === doc.fileName && d.sha256 === doc.sha256)
      );
      if (existing) {
        resolvedDoc = { ...existing, ...doc, id: existing.id };
        return prev.map((d) => (d.id === existing.id ? resolvedDoc : d));
      }
      return [doc, ...prev];
    });
    return resolvedDoc;
  };

  const addReceivingOrganism = (org: ReceivingOrganismDefinition) => {
    setReceivingOrganisms((prev) => {
      const exists = prev.some(
        (o) =>
          o.id === org.id ||
          (o.country === org.country && o.name.toLowerCase() === org.name.toLowerCase())
      );
      if (exists) {
        return prev.map((o) => (o.id === org.id ? org : o));
      }
      return [...prev, org];
    });
    notify(
      'success',
      `Organismo receptor "${org.name}" (${org.country}) registrado en el catálogo único.`
    );
  };

  const createRegulatoryFormat = (format: RegulatoryFormat) => {
    const nowDate = getNowDate();
    const initialHistory: FormatVersionEntry = {
      versionLabel: format.specificationValidity?.versionLabel || format.normativeVersion || 'v1.0',
      validFrom: format.specificationValidity?.validFrom || nowDate,
      validTo: format.specificationValidity?.validTo || 'Abierta',
      periodicity: format.periodicity,
      applicableEntityTypes: format.applicableEntityTypes,
      supportedFamilies: format.supportedFamilies || ['CSV'],
      changedAt: nowDate,
      changedBy: activeUserRole,
      changeKind: 'Creación inicial',
      changeSummary: `Alta administrativa en estado "${format.lifecycleStatus || 'Activo'}" (${
        format.provenanceKind || 'Oficial'
      }).`,
    };
    const enriched: RegulatoryFormat = {
      ...format,
      versionHistory:
        format.versionHistory && format.versionHistory.length > 0
          ? format.versionHistory
          : [initialHistory],
    };
    setRegulatoryFormats((prev) => [enriched, ...prev]);
    notify(
      'success',
      `Formato "${enriched.code ? `${enriched.code} · ` : ''}${enriched.name}" registrado bajo "${
        enriched.regulator
      }" en estado "${enriched.lifecycleStatus || 'Activo'}".`
    );
  };

  const updateRegulatoryFormat = (updated: RegulatoryFormat) => {
    setRegulatoryFormats((prev) =>
      prev.map((f) => (f.id === updated.id ? updated : f))
    );
    notify(
      'success',
      `Formato "${updated.code || updated.name}" actualizado: Clasificación "${updated.classificationStatus}".`
    );
  };

  const editRegulatoryFormat = (
    updated: RegulatoryFormat,
    createNewVersion: boolean,
    changeSummary: string
  ) => {
    const nowDate = getNowDate();
    setRegulatoryFormats((prev) =>
      prev.map((f) => {
        if (f.id !== updated.id) return f;
        const priorHistory: FormatVersionEntry[] =
          f.versionHistory && f.versionHistory.length > 0
            ? f.versionHistory
            : [
                {
                  versionLabel: f.specificationValidity?.versionLabel || f.normativeVersion || 'v1.0',
                  validFrom: f.specificationValidity?.validFrom || '2026-01-01',
                  validTo: f.specificationValidity?.validTo || 'Abierta',
                  periodicity: f.periodicity,
                  applicableEntityTypes: f.applicableEntityTypes,
                  supportedFamilies: f.supportedFamilies || ['CSV'],
                  changedAt: f.classificationValidatedAt || '2026-11-01',
                  changedBy: f.classificationValidatedBy || 'Sistema',
                  changeKind: 'Creación inicial',
                  changeSummary: 'Versión base registrada en el catálogo.',
                },
              ];

        const nextEntry: FormatVersionEntry = {
          versionLabel:
            updated.specificationValidity?.versionLabel || updated.normativeVersion || 'v1.1',
          validFrom: updated.specificationValidity?.validFrom || nowDate,
          validTo: updated.specificationValidity?.validTo || 'Abierta',
          periodicity: updated.periodicity,
          applicableEntityTypes: updated.applicableEntityTypes,
          supportedFamilies: updated.supportedFamilies || ['CSV'],
          changedAt: nowDate,
          changedBy: activeUserRole,
          changeKind: createNewVersion
            ? 'Nueva versión de especificación'
            : 'Corrección descriptiva',
          changeSummary:
            changeSummary ||
            (createNewVersion
              ? 'Actualización de especificación, vigencia o aplicabilidad.'
              : 'Corrección descriptiva de metadatos informativos.'),
        };

        return {
          ...updated,
          versionHistory: [...priorHistory, nextEntry],
        };
      })
    );
    notify(
      'success',
      createNewVersion
        ? `Formato "${updated.code || updated.name}" actualizado con nueva revisión normativa (${
            updated.normativeVersion
          }). Se preservó la versión anterior en el historial y las salidas publicadas permanecen intactas.`
        : `Corrección descriptiva guardada en el formato "${
            updated.code || updated.name
          }" conservando identificador y asociaciones.`
    );
  };

  const deleteRegulatoryFormat = (formatId: string): { deleted: boolean; reason: string } => {
    const target = regulatoryFormats.find((f) => f.id === formatId);
    if (!target) {
      return { deleted: false, reason: 'El formato solicitado no existe en el catálogo.' };
    }
    const depCheck = evaluateFormatDependencies({
      format: target,
      associations,
      executionRuns,
    });
    if (!depCheck.canDelete) {
      notify('error', depCheck.explanation);
      return { deleted: false, reason: depCheck.explanation };
    }
    setRegulatoryFormats((prev) => prev.filter((f) => f.id !== formatId));
    notify(
      'info',
      `Formato "${target.code ? `${target.code} · ` : ''}${target.name}" eliminado definitivamente del catálogo tras verificar 0 dependencias.`
    );
    return { deleted: true, reason: depCheck.explanation };
  };

  const toggleFormatLifecycleStatus = (
    formatId: string,
    nextStatus: FormatLifecycleStatus,
    reason: string
  ) => {
    const nowDate = getNowDate();
    const target = regulatoryFormats.find((f) => f.id === formatId);
    if (!target) return;

    setRegulatoryFormats((prev) =>
      prev.map((f) => {
        if (f.id !== formatId) return f;
        const priorHistory = f.versionHistory || [];
        const statusEntry: FormatVersionEntry = {
          versionLabel: f.specificationValidity?.versionLabel || f.normativeVersion || 'v1.0',
          validFrom: f.specificationValidity?.validFrom || nowDate,
          validTo: nextStatus === 'Inactivo' ? nowDate : f.specificationValidity?.validTo || 'Abierta',
          periodicity: f.periodicity,
          applicableEntityTypes: f.applicableEntityTypes,
          supportedFamilies: f.supportedFamilies || ['CSV'],
          changedAt: nowDate,
          changedBy: activeUserRole,
          changeKind: 'Cambio de estado',
          changeSummary: `Estado cambiado a "${nextStatus}". Motivo: ${
            reason || 'Decisión administrativa'
          }`,
        };
        return {
          ...f,
          lifecycleStatus: nextStatus,
          deactivatedAt: nextStatus === 'Inactivo' ? nowDate : undefined,
          deactivationReason: nextStatus === 'Inactivo' ? reason : undefined,
          versionHistory: [...priorHistory, statusEntry],
        };
      })
    );

    notify(
      nextStatus === 'Inactivo' ? 'warning' : 'success',
      nextStatus === 'Inactivo'
        ? `Formato "${target.code || target.name}" desactivado desde ${nowDate}. Se bloquean nuevas asociaciones operativas activas conservando el historial y las asociaciones previas para consulta.`
        : `Formato "${target.code || target.name}" reactivado a estado "${nextStatus}".`
    );
  };

  const createNewOutputForFormat = (format: RegulatoryFormat): ConfiguredOutput => {
    const chosenType =
      outputTypes.find((t) => format.supportedFamilies?.includes(t.family)) ||
      outputTypes[0];
    const now = getNowDate();
    const newOutput: ConfiguredOutput = {
      id: `OUT-${format.code ? format.code.toUpperCase().replace(/\s+/g, '_') : 'FMT'}-${Date.now().toString().slice(-4)}`,
      code: `SAL-${format.code ? format.code.toUpperCase().replace(/\s+/g, '_') : 'DESTINO'}-01`,
      name: `Salida para ${format.code || ''} · ${format.name}`.trim(),
      description: `Estructura de salida configurada específicamente para cumplir con los requerimientos de ${format.name} (${format.regulator}).`,
      purpose: `Generación técnica para formato ${format.code || format.name} (${format.regulator}).`,
      responsibleUser: activeUserRole,
      validFrom: now,
      validTo: 'Abierta',
      jurisdiction: format.jurisdiction,
      regulator: format.regulator,
      outputTypeId: chosenType.id,
      version: '1.0',
      status: 'Borrador',
      derivationType: 'Original',
      updatedAt: now,
      fingerprint: '',
      composition: {
        fileNamePattern: `${(format.code || 'SALIDA').toLowerCase()}_{entidad}_{periodo}`,
        extension: chosenType.extension || 'csv',
        encoding: 'UTF-8',
        delimiter: chosenType.family === 'CSV' ? ';' : 'N/A',
        decimalSeparator: ',',
        includeHeader: true,
        includeControlTotals: false,
        includeFooter: false,
        packaging: 'Sin empaquetar',
        maxPackageBytes: 10485760,
        emptyDatasetPolicy: 'Producir vacío válido',
        packageMembers: [
          {
            id: `PM-${Date.now()}-1`,
            role: 'Principal',
            cardinality: '1..1 (Obligatorio)',
            outputDefinitionId: `OUT-${format.code ? format.code.toUpperCase().replace(/\s+/g, '_') : 'FMT'}-${Date.now().toString().slice(-4)}`,
            outputVersion: '1.0',
            fileNamePattern: `${(format.code || 'SALIDA').toLowerCase()}_{entidad}_{periodo}.${chosenType.extension || 'csv'}`,
            includeInRegulatoryDelivery: true,
            allowRoleMappingOverride: false,
          },
        ],
      },
      dataContractId: dataContracts[0]?.id || 'DC-CARTERA-01',
      defaultDeliveryChannelId: deliveryChannels[0]?.id || 'CHAN-MANUAL-01',
      signatureServiceRef: 'Sin firma digital',
      encryptionPolicy: 'Sin cifrado adicional (TLS canal)',
      sourceDocIds: [],
      fields: [
        {
          id: `FLD-${Date.now()}-1`,
          technicalName: 'id_registro',
          label: 'ID Registro',
          description: 'Identificador único de la operación reportada',
          recordSection: 'Detalle',
          order: 1,
          dataType: 'Texto',
          physicalType: 'VARCHAR(20)',
          length: 20,
          lengthUnit: 'Caracteres',
          required: true,
          nullable: false,
          startPosition: 1,
          formatMask: '',
          defaultValue: '',
          paddingChar: chosenType.family === 'TXT' ? '0' : 'Ninguno',
          alignment: 'Izquierda',
          overflowRule: 'Bloquear con error',
          protectionClass: 'Parametrizable',
          evidenceState: 'Sustento explícito',
          evidenceSourceRef: `Requerimiento de formato ${format.code || format.name}`,
          mapping: {
            transformationKind: 'Directo',
            sourceContractId: dataContracts[0]?.id || 'DC-CARTERA-01',
            sourceField: dataContracts[0]?.fields[0]?.name || 'id_obligacion',
            expression: dataContracts[0]?.fields[0]?.name || 'id_obligacion',
            isParameterizedPoint: false,
            emptyTreatment: 'Error bloqueante',
            mappingStatus: 'Confirmado por usuario',
          },
        },
      ],
      validationRules: [],
      versionHistory: [],
    };
    const canonicalInitFingerprint = computeCanonicalOutputFingerprint(newOutput);
    newOutput.fingerprint = canonicalInitFingerprint;
    newOutput.versionHistory = [
      {
        version: '1.0',
        status: 'Borrador',
        createdAt: getNowDateTime(),
        createdBy: activeUserRole,
        justification: `Creación inicial orientada al formato de destino ${format.code || format.name} (${format.regulator}).`,
        changesSummary: ['Estructura inicial en borrador para diseño de campos y mapeo.'],
        fingerprint: canonicalInitFingerprint,
        derivationKind: 'Creación inicial',
      },
    ];

    setConfiguredOutputs((prev) => [newOutput, ...prev]);
    setSelectedOutputId(newOutput.id);
    setActiveBuilderStep(1);
    setActiveModuleState('builder');
    notify(
      'success',
      `Nueva salida en borrador "${newOutput.code}" creada para el formato ${format.code || format.name}. Complete los campos y transformaciones en los 7 pasos.`
    );
    return newOutput;
  };

  const saveOutputType = (typeItem: OutputType) => {
    const updatedItem: OutputType = {
      ...typeItem,
      updatedAt: getNowDate(),
    };
    setOutputTypes((prev) => {
      const exists = prev.some((t) => t.id === updatedItem.id);
      if (exists) {
        return prev.map((t) => (t.id === updatedItem.id ? updatedItem : t));
      }
      return [...prev, updatedItem];
    });
    notify('success', `Tipo de salida "${updatedItem.name}" (${updatedItem.code}) guardado correctamente.`);
  };

  const saveDataContract = (contract: DataContract, propagateImpactToOutputId?: string) => {
    setDataContracts((prev) => {
      const exists = prev.some((c) => c.id === contract.id);
      if (exists) {
        return prev.map((c) => (c.id === contract.id ? contract : c));
      }
      return [contract, ...prev];
    });

    if (propagateImpactToOutputId) {
      setConfiguredOutputs((prev) =>
        prev.map((out) => {
          if (out.id !== propagateImpactToOutputId) return out;
          if (out.status === 'Publicada' || out.status === 'Aprobada') return out;
          const impact = analyzeSourceStructureUpdateImpact({
            fields: out.fields,
            updatedContract: contract,
          });
          if (impact.impactedCount > 0) {
            notify(
              'warning',
              `Estructura "${contract.code}" actualizada a ${contract.version}: ${impact.impactedCount} campo(s) de la salida fueron marcados como "Requiere revisión por cambio en fuente" y ${impact.preservedCount} mapeo(s) válidos se conservaron.`
            );
          } else {
            notify(
              'success',
              `Estructura de origen "${contract.name}" (${contract.version}) registrada y sincronizada sin impactos de incompatibilidad.`
            );
          }
          return {
            ...out,
            updatedAt: getNowDate(),
            fields: impact.updatedFields,
          };
        })
      );
      return;
    }

    notify(
      'success',
      `Estructura de origen "${contract.name}" (${contract.code} · ${contract.fields.length} campos) registrada en el catálogo.`
    );
  };

  const saveCatalogSourceFormat = (entry: CatalogSourceFormatEntry) => {
    setCatalogSourceFormats((prev) => {
      const exists = prev.some((e) => e.id === entry.id);
      if (exists) {
        return prev.map((e) => (e.id === entry.id ? entry : e));
      }
      return [entry, ...prev];
    });
    notify(
      'success',
      `Entrada de catálogo "${entry.reportName}" (${entry.country} · ${entry.regulatorOrOrganism}) guardada en estado "${entry.catalogStatus}".`
    );
  };

  const importCatalogEntriesBatch = (
    entries: CatalogSourceFormatEntry[],
    mode: 'reconcile' | 'append'
  ) => {
    if (entries.length === 0) return;
    setCatalogSourceFormats((prev) => {
      if (mode === 'append') {
        const existingIds = new Set(prev.map((e) => e.id));
        const newUnique = entries.filter((e) => !existingIds.has(e.id));
        return [...newUnique, ...prev];
      }
      // Reconcile mode: match by id or by (country + regulator + code + reportName), preserving linkedDataContractId on existing entries
      const updated = [...prev];
      let addedCount = 0;
      let updatedCount = 0;
      for (const inc of entries) {
        const idx = updated.findIndex(
          (ex) =>
            ex.id === inc.id ||
            (ex.country === inc.country &&
              ex.regulatorOrOrganism.toLowerCase() === inc.regulatorOrOrganism.toLowerCase() &&
              ex.formatCode.toLowerCase() === inc.formatCode.toLowerCase() &&
              (ex.reportName.toLowerCase() === inc.reportName.toLowerCase() ||
                (inc.formatCode !== '' && ex.formatCode === inc.formatCode)))
        );
        if (idx >= 0) {
          const existing = updated[idx];
          updated[idx] = {
            ...inc,
            id: existing.id,
            linkedDataContractId: existing.linkedDataContractId || inc.linkedDataContractId,
            catalogStatus: existing.linkedDataContractId
              ? existing.catalogStatus
              : inc.catalogStatus,
          };
          updatedCount++;
        } else {
          updated.push(inc);
          addedCount++;
        }
      }
      notify(
        'success',
        `Catálogo reconciliado: ${entries.length} fila(s) procesadas (${addedCount} nueva(s), ${updatedCount} actualizada(s) preservando estructuras vinculadas y versiones publicadas).`
      );
      return updated;
    });
  };

  const registerStructureForCatalogEntry = (catalogId: string, contract: DataContract) => {
    setDataContracts((prev) => {
      const exists = prev.some((c) => c.id === contract.id);
      if (exists) {
        return prev.map((c) => (c.id === contract.id ? contract : c));
      }
      return [contract, ...prev];
    });
    setCatalogSourceFormats((prev) =>
      prev.map((e) =>
        e.id === catalogId
          ? {
              ...e,
              linkedDataContractId: contract.id,
              catalogStatus:
                (contract.executionBatches?.length || 0) > 0 || contract.demoRows.length > 0
                  ? 'Estructura y datos disponibles'
                  : 'Estructura disponible',
            }
          : e
      )
    );
    notify(
      'success',
      `Estructura "${contract.code}" (${contract.fields.length} campos) vinculada al formato de catálogo. Ahora puede seleccionarla para diseñar salidas.`
    );
  };

  const addExecutionBatchToContract = (contractId: string, batch: SourceExecutionBatch) => {
    setDataContracts((prev) =>
      prev.map((c) => {
        if (c.id !== contractId) return c;
        const existingBatches = c.executionBatches || [];
        return {
          ...c,
          snapshotId: batch.executionCode,
          demoRows: c.demoRows.length === 0 ? batch.rows : c.demoRows,
          executionBatches: [batch, ...existingBatches],
        };
      })
    );
    setCatalogSourceFormats((prev) =>
      prev.map((e) =>
        e.linkedDataContractId === contractId
          ? { ...e, catalogStatus: 'Estructura y datos disponibles' }
          : e
      )
    );
    notify(
      'success',
      `Lote de datos "${batch.executionCode}" (${batch.recordCount} registros · Corte ${batch.cutoffPeriod} · ${batch.entityScope}) registrado sin sobrescribir ejecuciones anteriores.`
    );
  };

  const saveConfiguredOutput = (updated: ConfiguredOutput, silent = false): boolean => {
    const nowDate = getNowDate();
    const existing = configuredOutputs.find((o) => o.id === updated.id);
    if (existing && (existing.status === 'Publicada' || existing.status === 'Aprobada')) {
      if (!silent) {
        notify(
          'error',
          `La salida ${existing.code} v${existing.version} está en estado "${existing.status}" y es inmutable. Cree una nueva revisión en borrador para realizar cambios.`
        );
      }
      return false;
    }

    // Controlled Variant Inheritance & Normative Protection enforcement (Incremento 3)
    let resolvedVariantInheritance = updated.variantInheritance;
    let resolvedBaseVersion = updated.baseOutputVersion;
    if (updated.derivationType === 'Variante autorizada') {
      const baseId = updated.variantInheritance?.baseOutputId || updated.baseOutputId;
      const baseOutput = baseId ? configuredOutputs.find((o) => o.id === baseId) : undefined;

      const integrityCheck = validateVariantIntegrity(updated, configuredOutputs, outputTypes);
      if (integrityCheck.hasCycle) {
        if (!silent) {
          notify(
            'error',
            integrityCheck.issues.find((i) => i.code === 'CYCLE_DETECTED')?.message ||
              'Ciclo de dependencia detectado en la herencia de la variante.'
          );
        }
        return false;
      }

      const normCheck = validateVariantNormativeProtection({
        candidateOutput: updated,
        baseOutput,
        previousVariant: existing,
      });
      if (!normCheck.allowed) {
        notify('error', `${normCheck.summary} ${normCheck.violations[0]?.requiredProcedure || ''}`);
        return false;
      }

      if (baseOutput) {
        resolvedBaseVersion = resolvedBaseVersion || baseOutput.version;
        resolvedVariantInheritance = buildVariantInheritanceSpec(
          baseOutput,
          updated,
          updated.variantInheritance?.derivedAt
        );
      }
    }

    // Synchronize Principal packageMember fileNamePattern with composition.fileNamePattern
    const syncedMembers = updated.composition.packageMembers.map((m) =>
      m.role === 'Principal'
        ? {
            ...m,
            fileNamePattern: `${updated.composition.fileNamePattern.replace(
              new RegExp(`\\.${updated.composition.extension}$`, 'i'),
              ''
            )}.${updated.composition.extension}`,
          }
        : m
    );
    const normalizedDraft: ConfiguredOutput = {
      ...updated,
      baseOutputVersion: resolvedBaseVersion,
      variantInheritance: resolvedVariantInheritance,
      updatedAt: nowDate,
      composition: {
        ...updated.composition,
        packageMembers: syncedMembers,
      },
    };
    const normalized: ConfiguredOutput = {
      ...normalizedDraft,
      fingerprint: computeCanonicalOutputFingerprint(normalizedDraft),
    };

    setConfiguredOutputs((prev) => {
      const prevExisting = prev.find((o) => o.id === normalized.id);
      if (prevExisting && (prevExisting.status === 'Publicada' || prevExisting.status === 'Aprobada')) {
        return prev;
      }
      if (prevExisting) {
        return prev.map((o) => (o.id === normalized.id ? normalized : o));
      }
      return [normalized, ...prev];
    });
    if (!silent) {
      notify(
        'success',
        `Cambios de la salida "${normalized.code}" (v${normalized.version}) guardados en este navegador (${getNowTimeOnly()}).`
      );
    }
    return true;
  };

  const confirmAndPersistOutput = (
    updated: ConfiguredOutput,
    auditSummary?: string
  ): { ok: boolean; error?: string; persistedOutput?: ConfiguredOutput } => {
    const nowDate = getNowDate();
    const existing = configuredOutputs.find((o) => o.id === updated.id);
    if (existing && (existing.status === 'Publicada' || existing.status === 'Aprobada')) {
      const msg = `La salida ${existing.code} v${existing.version} está en estado "${existing.status}" y es inmutable. Cree una nueva revisión en borrador para realizar cambios.`;
      notify('error', msg);
      return { ok: false, error: msg };
    }

    let resolvedVariantInheritance = updated.variantInheritance;
    let resolvedBaseVersion = updated.baseOutputVersion;
    if (updated.derivationType === 'Variante autorizada') {
      const baseId = updated.variantInheritance?.baseOutputId || updated.baseOutputId;
      const baseOutput = baseId ? configuredOutputs.find((o) => o.id === baseId) : undefined;

      const integrityCheck = validateVariantIntegrity(updated, configuredOutputs, outputTypes);
      if (integrityCheck.hasCycle) {
        const msg =
          integrityCheck.issues.find((i) => i.code === 'CYCLE_DETECTED')?.message ||
          'Ciclo de dependencia detectado en la herencia de la variante.';
        notify('error', msg);
        return { ok: false, error: msg };
      }

      const normCheck = validateVariantNormativeProtection({
        candidateOutput: updated,
        baseOutput,
        previousVariant: existing,
      });
      if (!normCheck.allowed) {
        const msg = `${normCheck.summary} ${normCheck.violations[0]?.requiredProcedure || ''}`.trim();
        notify('error', msg);
        return { ok: false, error: msg };
      }

      if (baseOutput) {
        resolvedBaseVersion = resolvedBaseVersion || baseOutput.version;
        resolvedVariantInheritance = buildVariantInheritanceSpec(
          baseOutput,
          updated,
          updated.variantInheritance?.derivedAt
        );
      }
    }

    const syncedMembers = updated.composition.packageMembers.map((m) =>
      m.role === 'Principal'
        ? {
            ...m,
            fileNamePattern: `${updated.composition.fileNamePattern.replace(
              new RegExp(`\\.${updated.composition.extension}$`, 'i'),
              ''
            )}.${updated.composition.extension}`,
          }
        : m
    );

    const normalizedDraft: ConfiguredOutput = {
      ...updated,
      baseOutputVersion: resolvedBaseVersion,
      variantInheritance: resolvedVariantInheritance,
      updatedAt: nowDate,
      composition: {
        ...updated.composition,
        packageMembers: syncedMembers,
      },
    };
    const normalized: ConfiguredOutput = {
      ...normalizedDraft,
      fingerprint: computeCanonicalOutputFingerprint(normalizedDraft),
    };

    const nextConfiguredOutputs = existing
      ? configuredOutputs.map((o) => (o.id === normalized.id ? normalized : o))
      : [normalized, ...configuredOutputs];

    // Synchronous persistence verification against PRIMARY_STORAGE_KEY before clearing working copy
    const persistResult = savePersistedConfiguratorState(
      localStorage,
      {
        outputTypes,
        configuredOutputs: nextConfiguredOutputs,
        dataContracts,
        catalogSourceFormats,
        regulatoryFormats,
        receivingOrganisms,
        associations,
        environmentDeployments,
        totaliaSuggestions,
        executionRuns,
        normativeSources,
      },
      { blockOverwrite: blockStorageOverwriteRef.current }
    );

    if (!persistResult.ok) {
      const errMsg = persistResult.skippedDueToGuard
        ? 'Persistencia bloqueada por respaldo de datos corruptos pendiente de revisión. Exporte o limpie el respaldo antes de sobrescribir; sus cambios del diagramador se conservan en pantalla.'
        : persistResult.issue?.message ||
          'No se pudo persistir la estructura en almacenamiento local. Sus cambios del diagramador se conservan sin pérdida.';
      if (persistResult.issue) {
        setPersistenceIssue(persistResult.issue);
      }
      notify('error', errMsg);
      return { ok: false, error: errMsg };
    }

    setConfiguredOutputs(nextConfiguredOutputs);
    setLastSavedAt(getNowTimeOnly());
    if (persistResult.issue) {
      setPersistenceIssue(persistResult.issue);
    } else {
      setPersistenceIssue((prev) => (prev && prev.kind !== 'CORRUPT_JSON' ? null : prev));
    }

    notify(
      'success',
      auditSummary ||
        `Estructura de "${normalized.code}" (v${normalized.version}) confirmada y persistida en borrador (${getNowTimeOnly()}).`
    );
    return { ok: true, persistedOutput: normalized };
  };

  const deleteConfiguredOutput = (outputId: string): boolean => {
    const target = configuredOutputs.find((o) => o.id === outputId);
    if (!target) return false;
    if (target.status === 'Publicada' || target.status === 'Aprobada') {
      notify(
        'error',
        `No se puede eliminar la salida "${target.code}" porque está en estado "${target.status}".`
      );
      return false;
    }
    const usedInAssoc = associations.some((a) => a.configuredOutputId === outputId);
    if (usedInAssoc) {
      notify(
        'error',
        `No se puede eliminar "${target.code}" mientras tenga formatos regulatorios asociados. Retire primero la asociación.`
      );
      return false;
    }
    const remaining = configuredOutputs.filter((o) => o.id !== outputId);
    setConfiguredOutputs(remaining);
    if (selectedOutputId === outputId && remaining.length > 0) {
      setSelectedOutputId(remaining[0].id);
    }
    notify('info', `Salida en borrador "${target.code}" eliminada.`);
    return true;
  };

  const bumpMinorVersion = (ver: string): string => {
    const parts = ver.split('.');
    if (parts.length >= 2) {
      const major = parseInt(parts[0], 10) || 1;
      const minor = (parseInt(parts[1], 10) || 0) + 1;
      return `${major}.${minor}`;
    }
    return `${ver}.1`;
  };

  const createNewRevisionFromOutput = (
    baseOutputId: string,
    justification: string
  ): ConfiguredOutput | null => {
    const base = configuredOutputs.find((o) => o.id === baseOutputId);
    if (!base) return null;

    const isVariant = base.derivationType === 'Variante autorizada';

    // Ensure next minor version does not collide with any existing revision in the same logical family
    const familyOutputs = configuredOutputs.filter((o) =>
      areOutputsInSameLogicalFamily(o, base)
    );
    const existingVersions = new Set(familyOutputs.map((o) => o.version));
    let nextVer = bumpMinorVersion(base.version);
    while (existingVersions.has(nextVer)) {
      nextVer = bumpMinorVersion(nextVer);
    }

    // Separate inherited base identity from variant's own revision lineage
    const inheritedBaseId = isVariant
      ? base.variantInheritance?.baseOutputId || base.baseOutputId
      : base.id;
    const inheritedBaseVersion = isVariant
      ? base.variantInheritance?.baseOutputVersion || base.baseOutputVersion
      : base.version;

    const idPrefix = isVariant ? base.id.replace(/-REV-.+$/, '') : base.baseOutputId || base.id;
    const newId = `${idPrefix}-REV-${nextVer.replace('.', '_')}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
    const nowDate = getNowDate();
    const nowDateTime = getNowDateTime();
    const cloned = JSON.parse(JSON.stringify(base)) as ConfiguredOutput;

    const revision: ConfiguredOutput = {
      ...cloned,
      id: newId,
      version: nextVer,
      status: 'Borrador',
      derivationType: isVariant ? 'Variante autorizada' : 'Revisión',
      baseOutputId: inheritedBaseId,
      baseOutputVersion: inheritedBaseVersion,
      previousRevisionId: base.id,
      previousRevisionVersion: base.version,
      variantInheritance: isVariant ? cloned.variantInheritance : undefined,
      updatedAt: nowDate,
      fingerprint: '',
      versionHistory: [...base.versionHistory],
    };

    // Recompute variantInheritance against the exact inherited base so overrides stay cleanly tracked
    if (isVariant && inheritedBaseId) {
      const resolvedInheritedBase = configuredOutputs.find((o) => o.id === inheritedBaseId);
      if (resolvedInheritedBase) {
        revision.variantInheritance = buildVariantInheritanceSpec(
          resolvedInheritedBase,
          revision,
          base.variantInheritance?.derivedAt
        );
      }
    }

    const newFingerprint = computeCanonicalOutputFingerprint(revision);
    revision.fingerprint = newFingerprint;
    revision.versionHistory.push({
      version: nextVer,
      status: 'Borrador',
      createdAt: nowDateTime,
      createdBy: activeUserRole,
      justification:
        justification ||
        (isVariant
          ? `Nueva revisión editable de la variante ${base.code} (desde v${base.version}, preservando herencia de base v${inheritedBaseVersion || base.baseOutputVersion || ''}).`
          : `Nueva revisión derivada de v${base.version}.`),
      changesSummary: isVariant
        ? [
            `Revisión de variante ${base.code} v${nextVer} derivada de v${base.version}.`,
            `Herencia controlada preservada sobre base ${base.variantInheritance?.baseOutputCode || inheritedBaseId} v${inheritedBaseVersion || ''}.`,
          ]
        : [`Revisión en borrador creada a partir de ${base.code} v${base.version}.`],
      fingerprint: newFingerprint,
      baseVersionRef: isVariant
        ? `${base.code} v${base.version} (base ${base.variantInheritance?.baseOutputCode || inheritedBaseId} v${inheritedBaseVersion || ''})`
        : base.version,
      derivationKind: 'Nueva revisión',
    });

    setConfiguredOutputs((prev) => [revision, ...prev]);
    setSelectedOutputId(revision.id);
    notify(
      'success',
      isVariant
        ? `Nueva revisión editable de variante (${revision.code} v${revision.version}) creada preservando herencia de base v${inheritedBaseVersion || ''} y personalizaciones. La versión v${base.version} y sus asociaciones permanecen intactas.`
        : `Nueva revisión editable en Borrador (${revision.code} v${revision.version}) creada. Las asociaciones y variantes vigentes conservan v${base.version} hasta adopción explícita.`
    );
    return revision;
  };

  const deriveVariantFromOutput = (
    baseOutputId: string,
    newCode: string,
    newName: string
  ): ConfiguredOutput | null => {
    const base = configuredOutputs.find((o) => o.id === baseOutputId);
    if (!base) {
      notify('error', `No se encontró la salida base "${baseOutputId}" para derivar variante.`);
      return null;
    }

    const cleanCode = (newCode || `${base.code}-VAR`).trim();
    const cleanName = (newName || `${base.name} (Variante)`).trim();

    const newId = `OUT-VAR-${Date.now().toString(36).toUpperCase()}`;
    const nowDate = getNowDate();
    const nowDateTime = getNowDateTime();

    const draftVariant: ConfiguredOutput = {
      ...JSON.parse(JSON.stringify(base)),
      id: newId,
      code: cleanCode,
      name: cleanName,
      version: '1.0',
      status: 'Borrador',
      baseOutputId: base.id,
      baseOutputVersion: base.version,
      previousRevisionId: undefined,
      previousRevisionVersion: undefined,
      derivationType: 'Variante autorizada',
      updatedAt: nowDate,
      fingerprint: '',
      versionHistory: [],
    };

    draftVariant.variantInheritance = buildVariantInheritanceSpec(base, draftVariant, nowDateTime);
    const newFingerprint = computeCanonicalOutputFingerprint(draftVariant);
    draftVariant.fingerprint = newFingerprint;
    draftVariant.versionHistory = [
      {
        version: '1.0',
        status: 'Borrador',
        createdAt: nowDateTime,
        createdBy: activeUserRole,
        justification: `Variante controlada derivada de base ${base.code} v${base.version} (${base.id}). Hereda componentes compatibles por referencia y registra diferencias explícitas.`,
        changesSummary: [
          `Derivación controlada desde ${base.code} v${base.version}.`,
          'Propiedades normativas protegidas bloqueadas para modificación directa en variante.',
        ],
        fingerprint: newFingerprint,
        baseVersionRef: `${base.code} v${base.version}`,
        derivationKind: 'Variante autorizada',
      },
    ];

    const integrity = validateVariantIntegrity(
      draftVariant,
      [draftVariant, ...configuredOutputs],
      outputTypes
    );
    if (!integrity.isValid) {
      const firstBlocker = integrity.issues.find((i) => i.severity === 'Bloqueante');
      notify(
        'error',
        firstBlocker?.message || 'No se pudo crear la variante por un conflicto de integridad.'
      );
      return null;
    }

    setConfiguredOutputs((prev) => [draftVariant, ...prev]);
    setSelectedOutputId(draftVariant.id);
    notify(
      'success',
      `Variante controlada "${cleanCode}" (v1.0 Borrador) creada con referencia exacta a ${base.code} v${base.version}. La base y sus consumidores permanecen intactos.`
    );
    return draftVariant;
  };

  const adoptNewBaseInVariant = (variantId: string, candidateBaseId: string): boolean => {
    const variant = configuredOutputs.find((o) => o.id === variantId);
    if (!variant || variant.derivationType !== 'Variante autorizada') {
      notify('error', 'La salida seleccionada no es una variante controlada válida.');
      return false;
    }
    if (variant.status === 'Publicada' || variant.status === 'Aprobada') {
      notify(
        'error',
        `La variante ${variant.code} v${variant.version} está en estado "${variant.status}" (inmutable). Cree primero una nueva revisión de la variante en Borrador para adoptar una nueva base.`
      );
      return false;
    }
    const currentBaseId = variant.variantInheritance?.baseOutputId || variant.baseOutputId;
    const currentBase = currentBaseId
      ? configuredOutputs.find((o) => o.id === currentBaseId)
      : undefined;
    const candidateBase = configuredOutputs.find((o) => o.id === candidateBaseId);
    if (!currentBase || !candidateBase) {
      notify('error', 'No se pudo resolver la base actual o la nueva versión base solicitada.');
      return false;
    }
    if (!areOutputsInSameLogicalFamily(currentBase, candidateBase)) {
      notify(
        'error',
        `Bloqueo de integridad: "${candidateBase.code}" no pertenece a la misma línea de versiones de la base "${currentBase.code}".`
      );
      return false;
    }
    if (candidateBase.id === variant.id) {
      notify('error', 'Ciclo de dependencia bloqueado: una variante no puede adoptarse a sí misma como base.');
      return false;
    }

    const report = compareVariantWithBaseVersion({
      variant,
      currentBase,
      candidateNewBase: candidateBase,
      outputTypes,
    });
    if (!report.compatible) {
      notify('error', report.summary);
      return false;
    }

    const updatedVariant = applyNewBaseToVariant({
      variant,
      currentBase,
      newBase: candidateBase,
      responsibleUser: activeUserRole,
      nowDate: getNowDate(),
      nowDateTime: getNowDateTime(),
    });

    setConfiguredOutputs((prev) =>
      prev.map((o) => (o.id === updatedVariant.id ? updatedVariant : o))
    );
    notify(
      'success',
      `Variante "${updatedVariant.code}" actualizada explícitamente a base ${candidateBase.code} v${candidateBase.version} (${report.changes.length} cambio(s) evaluados, ${report.preservedVariantOverrides.length} personalización(es) preservadas).`
    );
    return true;
  };

  const duplicateOutputIndependently = (
    baseOutputId: string,
    newCode: string,
    newName: string
  ): ConfiguredOutput | null => {
    const base = configuredOutputs.find((o) => o.id === baseOutputId);
    if (!base) return null;

    const newId = `OUT-COPY-${Date.now().toString(36).toUpperCase()}`;
    const nowDate = getNowDate();

    const clone: ConfiguredOutput = {
      ...JSON.parse(JSON.stringify(base)),
      id: newId,
      code: newCode,
      name: newName,
      version: '1.0',
      status: 'Borrador',
      baseOutputId: undefined,
      baseOutputVersion: undefined,
      previousRevisionId: undefined,
      previousRevisionVersion: undefined,
      variantInheritance: undefined,
      derivationType: 'Copia independiente',
      updatedAt: nowDate,
      fingerprint: '',
      versionHistory: [],
    };
    const newFingerprint = computeCanonicalOutputFingerprint(clone);
    clone.fingerprint = newFingerprint;
    clone.versionHistory = [
      {
        version: '1.0',
        status: 'Borrador',
        createdAt: getNowDateTime(),
        createdBy: activeUserRole,
        justification: `Duplicación independiente solicitada por el usuario a partir de ${base.code}.`,
        changesSummary: [`Nueva salida independiente originada desde ${base.code}.`],
        fingerprint: newFingerprint,
        baseVersionRef: base.code,
        derivationKind: 'Clonación',
      },
    ];

    setConfiguredOutputs((prev) => [clone, ...prev]);
    setSelectedOutputId(clone.id);
    notify('info', `Salida independiente "${newCode}" (v1.0) creada en estado Borrador.`);
    return clone;
  };

  const transitionOutputStatus = (
    outputId: string,
    nextStatus: LifecycleStatus,
    justification: string
  ): boolean => {
    const target = configuredOutputs.find((o) => o.id === outputId);
    if (!target) return false;

    const outType = outputTypes.find((t) => t.id === target.outputTypeId);
    if (
      (nextStatus === 'Aprobada' || nextStatus === 'Publicada') &&
      outType?.supportStatus === 'Candidata por certificar'
    ) {
      notify(
        'error',
        `Bloqueo de gobierno: No se puede aprobar ni publicar "${target.code}" porque el tipo de archivo ${outType.family} está en estado "${outType.supportStatus}".`
      );
      return false;
    }

    // Check unresolved conflicts or unmapped required fields before approving/publishing
    if (nextStatus === 'Aprobada' || nextStatus === 'Publicada') {
      const hasConflict = target.fields.some((f) => f.evidenceState === 'Fuentes en conflicto');
      const hasPendingCritical = target.fields.some(
        (f) => f.required && f.evidenceState === 'Requiere confirmación'
      );
      const hasUnmapped = target.fields.some(
        (f) => f.required && f.mapping.transformationKind === 'Directo' && !f.mapping.sourceField
      );
      if (hasConflict || hasPendingCritical || hasUnmapped) {
        notify(
          'error',
          `Bloqueo de validación: Resuelva primero los campos obligatorios sin origen asignado o las propiedades con evidencia en conflicto/pendiente antes de pasar a "${nextStatus}".`
        );
        return false;
      }
    }

    const nowDateTime = getNowDateTime();
    const nowDate = getNowDate();

    setConfiguredOutputs((prev) =>
      prev.map((o) => {
        if (o.id !== outputId) return o;
        const newEntry = {
          version: o.version,
          status: nextStatus,
          createdAt: nowDateTime,
          createdBy: activeUserRole,
          approvedBy:
            nextStatus === 'Aprobada' || nextStatus === 'Publicada'
              ? `${activeUserRole} · Comité de Gobierno`
              : undefined,
          justification: justification || `Transición controlada a ${nextStatus}`,
          changesSummary: [`Estado actualizado de ${o.status} a ${nextStatus}.`],
          fingerprint: o.fingerprint,
          derivationKind: 'Nueva revisión' as const,
        };
        return {
          ...o,
          status: nextStatus,
          updatedAt: nowDate,
          versionHistory: [...o.versionHistory, newEntry],
        };
      })
    );

    notify(
      'success',
      `Estado de "${target.code} v${target.version}" actualizado a "${nextStatus}". Las asociaciones existentes conservan su versión hasta que se actualicen explícitamente.`
    );
    return true;
  };

  const saveAssociation = (assoc: FormatOutputAssociation, silent = false): boolean => {
    const fmt = regulatoryFormats.find((f) => f.id === assoc.formatId);
    const trn = transmissionTypes.find((t) => t.id === assoc.transmissionTypeId);
    const resolvedOut = resolveExactOutputForAssociation(assoc, configuredOutputs);
    const out =
      resolvedOut.output || configuredOutputs.find((o) => o.id === assoc.configuredOutputId);
    const outType = outputTypes.find((t) => t.id === out?.outputTypeId);

    // Enforce uniform association validation (except when retiring or running intentional conflict simulator)
    const isIntentionalConflictDemo = assoc.code === 'ASO-SOLAPADA-CONFLICTO';
    if (assoc.status !== 'Retirada' && !isIntentionalConflictDemo) {
      if (!fmt || !out) {
        if (!silent) {
          notify(
            'error',
            resolvedOut.error ||
              'No se puede guardar la asociación: el formato o la salida configurada no existen.'
          );
        }
        return false;
      }

      const contextCountry = resolveAssociationCountryContext(fmt, out);

      const validation = validateAssociationContext({
        format: fmt,
        transmissionType: trn,
        configuredOutput: out,
        outputType: outType,
        entityType: assoc.entityTypeScope,
        country: contextCountry,
        existingAssociations: associations,
        currentAssociationId: assoc.id,
        proposedStatus: assoc.status,
        proposedModality: assoc.modality,
        proposedEnvironment: assoc.environment,
        proposedValidFrom: assoc.validFrom,
        proposedValidTo: assoc.validTo,
      });

      if (!validation.isValid || (assoc.status === 'Activa' && !validation.canActivate)) {
        if (!silent) {
          notify(
            'error',
            validation.blockers[0] ||
              'La asociación no cumple las condiciones de compatibilidad y estado para guardarse.'
          );
        }
        return false;
      }
    }

    const updatedAssoc: FormatOutputAssociation = {
      ...assoc,
      configuredOutputId: out ? out.id : assoc.configuredOutputId,
      configuredOutputVersion: out ? out.version : assoc.configuredOutputVersion,
      updatedAt: getNowDate(),
      updatedBy: activeUserRole,
    };
    setAssociations((prev) => {
      const exists = prev.some((a) => a.id === updatedAssoc.id);
      if (exists) {
        return prev.map((a) => (a.id === updatedAssoc.id ? updatedAssoc : a));
      }
      return [...prev, updatedAssoc];
    });
    if (!silent) {
      notify(
        'success',
        `Asociación ${updatedAssoc.code} guardada en estado "${updatedAssoc.status}" apuntando a ${out?.code || updatedAssoc.configuredOutputId} (v${updatedAssoc.configuredOutputVersion}).`
      );
    }
    return true;
  };

  const deleteAssociation = (assocId: string) => {
    setAssociations((prev) => prev.filter((a) => a.id !== assocId));
    notify('info', 'Asociación eliminada del registro.');
  };

  const unlinkAssociation = (assocId: string, reason?: string) => {
    const target = associations.find((a) => a.id === assocId);
    if (!target) return;
    const hasExecutions = executionRuns.some((r) => r.associationId === assocId);
    if (hasExecutions || target.status === 'Activa') {
      const nowDate = getNowDate();
      setAssociations((prev) =>
        prev.map((a) =>
          a.id === assocId
            ? {
                ...a,
                status: 'Retirada',
                validTo: nowDate,
                updatedAt: nowDate,
                updatedBy: activeUserRole,
              }
            : a
        )
      );
      notify(
        'info',
        `Salida desvinculada operativamente (${target.code}): la asociación pasó a estado "Retirada" con fin de vigencia ${nowDate} (${
          reason || 'Desvinculación solicitada por el usuario'
        }). El formato de destino y la salida configurada se conservan intactos.`
      );
    } else {
      setAssociations((prev) => prev.filter((a) => a.id !== assocId));
      notify(
        'info',
        `Vínculo en borrador (${target.code}) desvinculado y retirado sin eliminar el formato ni la salida configurada.`
      );
    }
  };

  const adoptOutputVersionInAssociation = (
    assocId: string,
    newVersion: string,
    targetOutputId?: string
  ): boolean => {
    const targetAssoc = associations.find((a) => a.id === assocId);
    if (!targetAssoc) {
      notify('error', `La asociación solicitada (${assocId}) no existe.`);
      return false;
    }

    const validation = validateVersionAdoptionInAssociation({
      association: targetAssoc,
      newVersion,
      targetOutputId,
      configuredOutputs,
      regulatoryFormats,
      transmissionTypes,
      outputTypes,
      existingAssociations: associations,
    });

    if (!validation.canAdopt || !validation.targetOutput) {
      notify(
        'error',
        validation.blockers[0] ||
          `No se pudo adoptar la versión v${newVersion} en la asociación ${targetAssoc.code}.`
      );
      return false;
    }

    const exactRevision = validation.targetOutput;
    const preservedCount = validation.preservedConsumers.length;

    setAssociations((prev) =>
      prev.map((a) =>
        a.id === assocId
          ? {
              ...a,
              configuredOutputId: exactRevision.id,
              configuredOutputVersion: exactRevision.version,
              updatedAt: getNowDate(),
              updatedBy: activeUserRole,
            }
          : a
      )
    );
    notify(
      'success',
      `Asociación ${targetAssoc.code} actualizada explícitamente a ${exactRevision.code} v${exactRevision.version} (ID: ${exactRevision.id}). ${
        preservedCount > 0
          ? `Las demás ${preservedCount} asociación(es) consumidora(s) conservan su versión previa sin alteración.`
          : 'No existen otros consumidores afectados.'
      }`
    );
    return true;
  };

  const runEnvironmentAction = (
    deploymentId: string,
    action: 'Notificar' | 'Descargar' | 'Instalar' | 'Activar' | 'Revertir'
  ) => {
    const now = getNowDateTime();
    setEnvironmentDeployments((prev) =>
      prev.map((dep) => {
        if (dep.id !== deploymentId) return dep;
        if (action === 'Notificar') {
          return {
            ...dep,
            notificationDate: now,
            auditTrail: [
              {
                stage: 'Notificación',
                timestamp: now,
                actor: activeUserRole,
                version: dep.availableVersion,
                detail: `Aviso de disponibilidad emitido para ${dep.environmentName}. No altera la versión activa (${dep.activeVersion}).`,
              },
              ...dep.auditTrail,
            ],
          };
        }
        if (action === 'Descargar') {
          const targetVer = dep.availableVersion.startsWith('Por importar') ? '3.1' : dep.availableVersion;
          return {
            ...dep,
            availableVersion: targetVer,
            downloadedDate: now,
            compatibilityStatus: 'Conforme',
            auditTrail: [
              {
                stage: 'Descarga',
                timestamp: now,
                actor: activeUserRole,
                version: targetVer,
                detail: `Paquete verificable recibido y firma criptográfica del manifiesto comprobada localmente.`,
              },
              ...dep.auditTrail,
            ],
          };
        }
        if (action === 'Instalar') {
          const targetVer = dep.availableVersion.startsWith('Por importar') ? '3.1' : dep.availableVersion;
          return {
            ...dep,
            installedVersion: targetVer,
            installedDate: now,
            compatibilityStatus: 'Conforme',
            auditTrail: [
              {
                stage: 'Instalación',
                timestamp: now,
                actor: activeUserRole,
                version: targetVer,
                detail: `Versión ${targetVer} instalada en ${dep.environmentName}. La versión operativa activa permanece en ${dep.activeVersion}.`,
              },
              ...dep.auditTrail,
            ],
          };
        }
        if (action === 'Activar') {
          const prevActive = dep.activeVersion;
          return {
            ...dep,
            previousCompatibleVersion: prevActive,
            activeVersion: dep.installedVersion,
            activatedDate: now,
            auditTrail: [
              {
                stage: 'Activación',
                timestamp: now,
                actor: activeUserRole,
                version: dep.installedVersion,
                detail: `Asociación activada con versión ${dep.installedVersion} en ${dep.environmentName} conservando los mismos binarios del producto (${dep.binaryRuntimeVersion}).`,
              },
              ...dep.auditTrail,
            ],
          };
        }
        if (action === 'Revertir') {
          const rollbackVer = dep.previousCompatibleVersion || '2.1';
          return {
            ...dep,
            activeVersion: rollbackVer,
            activatedDate: now,
            auditTrail: [
              {
                stage: 'Reversión',
                timestamp: now,
                actor: activeUserRole,
                version: rollbackVer,
                detail: `Reversión controlada hacia versión compatible previa v${rollbackVer}. Se preserva intacto el historial de ejecuciones.`,
              },
              ...dep.auditTrail,
            ],
          };
        }
        return dep;
      })
    );
    notify('success', `Acción "${action}" ejecutada y registrada en la bitácora del ambiente (${now}).`);
  };

  const decideTotaliaSuggestion = (
    suggestionId: string,
    decision: 'Aceptada en borrador' | 'Rechazada'
  ) => {
    const sug = totaliaSuggestions.find((s) => s.id === suggestionId);
    if (!sug) return;

    const nowDateTime = getNowDateTime();
    const nowDate = getNowDate();

    setTotaliaSuggestions((prev) =>
      prev.map((s) =>
        s.id === suggestionId
          ? {
              ...s,
              status: decision,
              decidedBy: activeUserRole,
              decidedAt: nowDateTime,
            }
          : s
      )
    );

    if (decision === 'Aceptada en borrador' && sug.fieldPatch) {
      const targetOutput = configuredOutputs.find((o) => o.id === sug.targetOutputId);
      if (targetOutput) {
        if (targetOutput.status === 'Publicada' || targetOutput.status === 'Aprobada') {
          // Create a draft revision automatically and apply patch to that draft
          const nextVer = bumpMinorVersion(targetOutput.version);
          const draftId = `${targetOutput.id}-REV-${nextVer.replace('.', '_')}`;
          const updatedFields: StructureField[] = targetOutput.fields.map((f) =>
            f.technicalName === sug.fieldPatch!.fieldTechnicalName
              ? { ...f, ...sug.fieldPatch!.updates }
              : f
          );
          const newDraft: ConfiguredOutput = {
            ...JSON.parse(JSON.stringify(targetOutput)),
            id: draftId,
            version: nextVer,
            status: 'Borrador',
            baseOutputId:
              targetOutput.derivationType === 'Variante autorizada'
                ? targetOutput.variantInheritance?.baseOutputId || targetOutput.baseOutputId
                : targetOutput.id,
            baseOutputVersion:
              targetOutput.derivationType === 'Variante autorizada'
                ? targetOutput.variantInheritance?.baseOutputVersion || targetOutput.baseOutputVersion
                : targetOutput.version,
            previousRevisionId: targetOutput.id,
            previousRevisionVersion: targetOutput.version,
            derivationType:
              targetOutput.derivationType === 'Variante autorizada'
                ? 'Variante autorizada'
                : 'Revisión',
            updatedAt: nowDate,
            fields: updatedFields,
            fingerprint: '',
            versionHistory: [...targetOutput.versionHistory],
          };
          const canonicalTotFingerprint = computeCanonicalOutputFingerprint(newDraft);
          newDraft.fingerprint = canonicalTotFingerprint;
          newDraft.versionHistory.push({
            version: nextVer,
            status: 'Borrador',
            createdAt: nowDateTime,
            createdBy: `${activeUserRole} (Asistido por TOTALiA®)`,
            justification: `Aplicación controlada de sugerencia TOTALiA: ${sug.title}`,
            changesSummary: [`${sug.elementAffected}: ${sug.currentValue} -> ${sug.proposedValue}`],
            fingerprint: canonicalTotFingerprint,
            baseVersionRef: targetOutput.version,
            derivationKind: 'Nueva revisión',
          });
          setConfiguredOutputs((prev) => [newDraft, ...prev]);
          setSelectedOutputId(newDraft.id);
          notify(
            'success',
            `Sugerencia TOTALiA® aplicada en nuevo Borrador (${newDraft.code} v${newDraft.version}). Requiere validación y aprobación humana antes de publicarse.`
          );
          return;
        } else {
          // Apply directly to existing draft
          setConfiguredOutputs((prev) =>
            prev.map((o) => {
              if (o.id !== targetOutput.id) return o;
              return {
                ...o,
                updatedAt: nowDate,
                fields: o.fields.map((f) =>
                  f.technicalName === sug.fieldPatch!.fieldTechnicalName
                    ? { ...f, ...sug.fieldPatch!.updates }
                    : f
                ),
              };
            })
          );
          notify(
            'success',
            `Sugerencia TOTALiA® aplicada al borrador "${targetOutput.code}". No aprueba ni publica automáticamente.`
          );
          return;
        }
      }
    }

    notify(
      decision === 'Aceptada en borrador' ? 'success' : 'info',
      `Decisión registrada sobre sugerencia TOTALiA®: ${decision}.`
    );
  };

  const executeSimulatedRun = (params: {
    formatId?: string;
    transmissionTypeId?: string;
    modality?: 'Inicial' | 'Corrección' | 'Reemplazo';
    configuredOutputId?: string;
    configuredOutputVersion?: string;
    cutoffPeriod: string;
    environment: 'QA' | 'Producción';
    injectZeroBalanceError?: boolean;
    injectOverflowError?: boolean;
  }): ExecutionRun | null => {
    let assoc: FormatOutputAssociation | undefined;
    let output: ConfiguredOutput | null = null;
    let fmt: RegulatoryFormat | undefined;
    let daque: DaqueFormatProfile | undefined;

    // Mode 1: Direct execution of a ConfiguredOutput (Custom output without regulatory association, or controlled draft test)
    if (params.configuredOutputId && !params.formatId) {
      const exactOut = configuredOutputs.find((o) => {
        if (o.id !== params.configuredOutputId) return false;
        if (params.configuredOutputVersion && o.version !== params.configuredOutputVersion) {
          return false;
        }
        return true;
      });

      if (!exactOut) {
        const byId = configuredOutputs.find((o) => o.id === params.configuredOutputId);
        if (byId && params.configuredOutputVersion && byId.version !== params.configuredOutputVersion) {
          notify(
            'error',
            `La salida "${byId.code}" (${byId.id}) tiene versión v${byId.version} y no coincide con la versión solicitada v${params.configuredOutputVersion}. No se ejecuta otra versión silenciosamente.`
          );
          return null;
        }
        notify('error', 'La salida configurada seleccionada para ejecución directa no existe.');
        return null;
      }

      output = exactOut;
      // Do NOT assign regulatoryFormats[0] or daqueProfiles[0] when no regulatory format is associated
      fmt = undefined;
      daque = undefined;
    } else {
      // Mode 2: Execution via Regulatory Format & Active Association
      if (!params.formatId) {
        notify('error', 'Debe indicar un formato regulatorio o una salida configurada para ejecutar.');
        return null;
      }

      const transId = params.transmissionTypeId || 'TX-ORDINARIO';
      const mod = params.modality || 'Inicial';

      const resolution = resolveFormatAssociation({
        associations,
        formatId: params.formatId,
        transmissionTypeId: transId,
        modality: mod,
        environment: params.environment,
        cutoffPeriod: params.cutoffPeriod,
      });

      if (resolution.status !== 'Coincidencia única' || !resolution.resolvedAssociation) {
        notify('error', resolution.diagnosticMessage);
        return null;
      }

      const resolvedAssoc = resolution.resolvedAssociation;
      assoc = resolvedAssoc;

      // Strict exact version resolution: NEVER fall back silently to a different version
      const exactResolved = resolveExactOutputForAssociation(resolvedAssoc, configuredOutputs);
      if (!exactResolved.output) {
        notify(
          'error',
          exactResolved.error ||
            'La versión exacta de la salida configurada referenciada por la asociación no existe.'
        );
        return null;
      }

      output = exactResolved.output;

      if (
        output.status === 'Borrador' ||
        output.status === 'En revisión' ||
        output.status === 'Descontinuada'
      ) {
        notify(
          'error',
          `Bloqueo operativo: La asociación activa "${resolvedAssoc.code}" apunta a la salida "${output.code}" (v${output.version}) en estado "${output.status}". Una salida en estado "${output.status}" no puede ejecutarse como configuración activa vigente; utilice el modo de prueba controlada directa o apruebe y publique primero la salida.`
        );
        return null;
      }

      fmt = regulatoryFormats.find((f) => f.id === resolvedAssoc.formatId);
      daque = resolvedAssoc.daqueProfileId
        ? daqueProfiles.find((d) => d.id === resolvedAssoc.daqueProfileId)
        : undefined;
    }

    const outType = outputTypes.find((t) => t.id === output!.outputTypeId) || outputTypes[0];
    const baseContract =
      dataContracts.find((c) => c.id === output!.dataContractId) || dataContracts[0];

    const contractForRun: DataContract =
      params.injectZeroBalanceError || params.injectOverflowError
        ? {
            ...baseContract,
            executionBatches: (baseContract.executionBatches || []).map((b) => ({
              ...b,
              rows: b.rows.map((r, idx) => {
                const copy = { ...r };
                if (params.injectZeroBalanceError && idx === 1) {
                  copy.saldo = 0;
                }
                if (params.injectOverflowError && idx === 0) {
                  copy.nombre =
                    'Consorcio Financiero Internacional de Supervisión Bancaria Multilateral';
                }
                return copy;
              }),
            })),
          }
        : baseContract;

    const artifact = generateOutputArtifact({
      output,
      outputType: outType,
      contract: contractForRun,
      allContracts: dataContracts,
      daqueProfile: daque,
      entidad: globalEntity,
      context: {
        entidad: globalEntity.replace(/\s+/g, '_'),
        formato: fmt?.code || output.code,
        periodo: params.cutoffPeriod,
        version: output.version,
      },
    });

    const blockingCount = artifact.findings.filter((f) => f.severity === 'Bloqueante').length;
    const warningCount = artifact.findings.filter((f) => f.severity === 'Advertencia').length;
    const computedState = artifact.readinessMatrix.deliveryReadinessStatus.state;

    const physicalEncoded =
      artifact.encodedBytes ??
      encodeTextToPhysicalBytes(artifact.content, output.composition.encoding).bytes;
    const realSha256 =
      artifact.sha256Hash || formatSha256Digest(sha256HexFromBytes(physicalEncoded));

    const newRun: ExecutionRun = {
      id: `RUN-${Date.now().toString(36).toUpperCase()}`,
      runCode: `DEMO-GEN-00${executionRuns.length + 43}`,
      createdAt: getNowDateTime(),
      entityScope: globalEntity,
      environment: params.environment,
      cutoffPeriod: params.cutoffPeriod,
      formatId: fmt?.id || '',
      transmissionTypeId: assoc?.transmissionTypeId || params.transmissionTypeId || '',
      modality: assoc?.modality || params.modality || 'Inicial',
      associationId: assoc?.id || '',
      configuredOutputId: output.id,
      configuredOutputVersion: output.version,
      deliveryChannelId:
        assoc?.deliveryChannelId || output.defaultDeliveryChannelId || 'CHAN-MANUAL-01',
      daqueProfileId: daque?.id || '',
      snapshotId: baseContract.snapshotId,
      sourceExecutionBatchId: artifact.sourceExecutionBatchId,
      sourceExecutionSummary: artifact.sourceExecutionSummary,
      recordsReviewed: artifact.rowsProcessed,
      blockingCount,
      warningCount,
      generationState: computedState,
      deliveryState: 'Pendiente de envío / descarga',
      generatedFileName: artifact.fileName,
      generatedFileContent: artifact.content,
      generatedMimeType: artifact.mimeType,
      generatedEncoding: output.composition.encoding,
      generatedByteLength: artifact.byteLength ?? physicalEncoded.length,
      sha256Hash: realSha256,
      hashVerificationStatus: 'SHA-256 verificado',
      binaryRuntimeFingerprint: `TÓTAL REPORT® Core v8.4.2 · ${outType.engineHash.slice(0, 22)}`,
      configFingerprint: output.fingerprint,
      isPreloadedDemo: false,
      findings: artifact.findings,
    };

    setExecutionRuns((prev) => [newRun, ...prev]);

    if (blockingCount > 0) {
      notify(
        'warning',
        `Ejecución ${newRun.runCode} finalizada con ${blockingCount} bloqueo(s). Estado: ${computedState}.`
      );
    } else if (!outType.canGenerateRealFileInBrowser) {
      notify(
        'info',
        `Ejecución ${newRun.runCode}: Esquema y datos validados sin bloqueos. Nota: La generación de archivo binario ${outType.family} no está disponible en navegador (requiere motor en servidor).`
      );
    } else {
      notify(
        'success',
        `Ejecución ${newRun.runCode} completada con 0 bloqueos (${output.code} v${output.version}). Archivo físico ${newRun.generatedFileName} generado y disponible para descarga.`
      );
    }
    return newRun;
  };

  const updateRunDeliveryState = (
    runId: string,
    nextDeliveryState: ExecutionRun['deliveryState'],
    ack?: string
  ) => {
    setExecutionRuns((prev) =>
      prev.map((r) =>
        r.id === runId
          ? {
              ...r,
              deliveryState: nextDeliveryState,
              externalAckReceipt: ack ?? r.externalAckReceipt,
            }
          : r
      )
    );
    notify('success', `Estado de entrega de la corrida actualizado a: "${nextDeliveryState}".`);
  };

  const exportDomainJson = (): string => {
    return JSON.stringify(
      {
        schemaVersion: 'TOTAL-REPORT-CES-1.5',
        exportedAt: new Date().toISOString(),
        outputTypes,
        configuredOutputs,
        dataContracts,
        catalogSourceFormats,
        associations,
        environmentDeployments,
        totaliaSuggestions,
        executionRuns,
        normativeSources,
      },
      null,
      2
    );
  };

  const importDomainJson = (rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed.outputTypes || !parsed.configuredOutputs) {
        notify('error', 'El archivo JSON no contiene un modelo de dominio válido de TÓTAL REPORT®.');
        return false;
      }
      setOutputTypes(parsed.outputTypes);
      setConfiguredOutputs(parsed.configuredOutputs);
      if (parsed.dataContracts) setDataContracts(parsed.dataContracts);
      if (parsed.catalogSourceFormats) setCatalogSourceFormats(parsed.catalogSourceFormats);
      if (parsed.associations) setAssociations(parsed.associations);
      if (parsed.environmentDeployments) setEnvironmentDeployments(parsed.environmentDeployments);
      if (parsed.normativeSources) setNormativeSources(parsed.normativeSources);
      notify('success', 'Repositorio de configuraciones importado y verificado correctamente.');
      return true;
    } catch {
      notify('error', 'Error de sintaxis al leer el paquete JSON.');
      return false;
    }
  };

  const exportCorruptPersistenceBackup = (): string | null => {
    return readCorruptBackupPayload(localStorage);
  };

  const trimPersistedRunArtifacts = () => {
    try {
      clearSecondaryRunArtifacts(localStorage);
      setPersistenceIssue(null);
      notify(
        'success',
        'Caché secundario de archivos generados depurado. La configuración principal y metadatos de corridas se conservan intactos.'
      );
    } catch {
      notify('error', 'No fue posible depurar el caché secundario de archivos en este navegador.');
    }
  };

  const restoreBackupSnapshot = (): boolean => {
    try {
      const backup =
        localStorage.getItem(BACKUP_STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!backup) {
        notify('info', 'No se encontró una instantánea previa de migración en este navegador.');
        return false;
      }
      const restored = importDomainJson(backup);
      if (restored) {
        blockStorageOverwriteRef.current = false;
        setPersistenceIssue(null);
      }
      return restored;
    } catch {
      notify('error', 'No fue posible restaurar la instantánea previa.');
      return false;
    }
  };

  const resetDemoData = () => {
    blockStorageOverwriteRef.current = false;
    setPersistenceIssue(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ARTIFACTS_STORAGE_KEY);
      localStorage.removeItem(CORRUPT_BACKUP_KEY);
    } catch {
      // ignore cleanup error on restricted storage
    }
    setOutputTypes(INITIAL_OUTPUT_TYPES);
    setConfiguredOutputs(INITIAL_CONFIGURED_OUTPUTS);
    setDataContracts(INITIAL_DATA_CONTRACTS);
    setCatalogSourceFormats(INITIAL_CATALOG_SOURCE_FORMATS);
    setRegulatoryFormats(INITIAL_REGULATORY_FORMATS);
    setReceivingOrganisms(INITIAL_RECEIVING_ORGANISMS);
    setAssociations(INITIAL_ASSOCIATIONS);
    setEnvironmentDeployments(INITIAL_ENVIRONMENT_DEPLOYMENTS);
    setTotaliaSuggestions(INITIAL_TOTALIA_SUGGESTIONS);
    setExecutionRuns(INITIAL_EXECUTION_RUNS);
    setNormativeSources(INITIAL_NORMATIVE_SOURCES);
    setSelectedOutputId('OUT-CSV-DEMO-A');
    notify('info', 'Datos de demostración restaurados al estado inicial de fábrica.');
  };

  const openOutputWizard = (options?: { resume?: boolean }) => {
    if (!options?.resume) {
      setWizardSession(null);
    }
    setIsWizardOpen(true);
  };

  const closeOutputWizard = (options?: { keepSession?: boolean }) => {
    setIsWizardOpen(false);
    if (!options?.keepSession) {
      setWizardSession(null);
    }
  };

  const saveWizardSession = (snapshot: WizardSessionSnapshot | null) => {
    setWizardSession(snapshot);
  };

  const handoffWizardToAdvancedBuilder = (
    draft: ConfiguredOutput,
    sessionSnapshot: WizardSessionSnapshot,
    targetBuilderStep = 2
  ) => {
    saveConfiguredOutput(draft, true);
    setSelectedOutputId(draft.id);
    setWizardSession({
      ...sessionSnapshot,
      draftOutputId: draft.id,
    });
    setIsWizardOpen(false);
    openOutputInBuilder(draft.id, targetBuilderStep);
    notify(
      'info',
      `Opciones avanzadas abiertas para "${draft.code}". Cuando termine sus ajustes, use "Volver al asistente (Paso ${sessionSnapshot.returnStep})" en la barra superior.`
    );
  };

  const returnFromAdvancedBuilderToWizard = (latestBuilderDraft: ConfiguredOutput) => {
    saveConfiguredOutput(latestBuilderDraft, true);
    setWizardSession((prev) => {
      if (!prev) return prev;
      return syncAdvancedBuilderDraftIntoWizardSession({
        session: prev,
        builderDraft: latestBuilderDraft,
        outputTypes,
        receivingOrganisms,
      });
    });
    setIsWizardOpen(true);
    notify(
      'success',
      `Cambios avanzados sincronizados en el asistente (${latestBuilderDraft.fields.length} campo(s)).`
    );
  };

  const completeOutputWizard = (
    created: ConfiguredOutput,
    formatSelections: WizardFormatSelection[],
    openAdvancedBuilder: boolean
  ) => {
    saveConfiguredOutput(created, true);

    const outType = outputTypes.find((t) => t.id === created.outputTypeId);
    const { records, skipped } = buildWizardAssociationRecords({
      selections: formatSelections,
      configuredOutput: created,
      outputType: outType,
      formats: regulatoryFormats,
      transmissionTypes,
      existingAssociations: associations,
      entityScope: globalEntity,
      environment: globalEnvironment,
      deliveryChannelId:
        created.defaultDeliveryChannelId || deliveryChannels[0]?.id || 'CHAN-MANUAL-01',
      activeUserRole,
      nowDate: created.updatedAt,
    });

    records.forEach((assoc) => saveAssociation(assoc, true));

    setSelectedOutputId(created.id);
    setWizardSession(null);
    setIsWizardOpen(false);

    const assocSummary =
      records.length > 0
        ? ` y asociada a ${records.length} formato(s) de destino`
        : '';
    const skippedNotice =
      skipped.length > 0
        ? ` (${skipped.length} formato(s) omitido(s) por validación: ${skipped[0].reason})`
        : '';

    if (openAdvancedBuilder) {
      openOutputInBuilder(created.id, 2);
      notify(
        skipped.length > 0 ? 'warning' : 'success',
        `Salida "${created.code}" (v${created.version} · ${created.fields.length} campos${assocSummary}) abierta en el Diagramador visual (Paso 2).${skippedNotice}`
      );
    } else {
      notify(
        skipped.length > 0 ? 'warning' : 'success',
        `Salida "${created.code}" (v${created.version} · ${created.fields.length} campos${assocSummary}) creada en borrador.${skippedNotice}`
      );
    }
  };

  return (
    <ConfiguratorContext.Provider
      value={{
        activeModule: activeModuleState,
        setActiveModule,
        selectedOutputId,
        setSelectedOutputId,
        activeBuilderStep,
        setActiveBuilderStep,
        globalPeriod,
        setGlobalPeriod,
        globalEnvironment,
        setGlobalEnvironment,
        globalEntity,
        setGlobalEntity,
        activeUserRole,
        setActiveUserRole,
        lastSavedAt,
        outputTypes,
        configuredOutputs,
        dataContracts,
        catalogSourceFormats,
        daqueProfiles,
        regulatoryFormats,
        receivingOrganisms,
        entityTypes,
        transmissionTypes,
        deliveryChannels,
        associations,
        environmentDeployments,
        totaliaSuggestions,
        executionRuns,
        normativeSources,
        bannerMessage,
        notify,
        clearBanner,
        saveOutputType,
        addReceivingOrganism,
        createRegulatoryFormat,
        updateRegulatoryFormat,
        editRegulatoryFormat,
        deleteRegulatoryFormat,
        toggleFormatLifecycleStatus,
        openAssociationForFormat,
        preselectedAssocFormatId,
        setPreselectedAssocFormatId,
        createNewOutputForFormat,
        saveDataContract,
        saveCatalogSourceFormat,
        importCatalogEntriesBatch,
        registerStructureForCatalogEntry,
        addExecutionBatchToContract,
        openOutputInBuilder,
        openAssociationForOutput,
        preselectedAssocOutputId,
        setPreselectedAssocOutputId,
        saveConfiguredOutput,
        confirmAndPersistOutput,
        deleteConfiguredOutput,
        createNewRevisionFromOutput,
        deriveVariantFromOutput,
        adoptNewBaseInVariant,
        duplicateOutputIndependently,
        transitionOutputStatus,
        saveAssociation,
        deleteAssociation,
        unlinkAssociation,
        adoptOutputVersionInAssociation,
        runEnvironmentAction,
        decideTotaliaSuggestion,
        registerNormativeSourceDoc,
        executeSimulatedRun,
        updateRunDeliveryState,
        isWizardOpen,
        wizardSession,
        openOutputWizard,
        closeOutputWizard,
        saveWizardSession,
        handoffWizardToAdvancedBuilder,
        returnFromAdvancedBuilderToWizard,
        completeOutputWizard,
        persistenceIssue,
        clearPersistenceIssue,
        exportCorruptPersistenceBackup,
        trimPersistedRunArtifacts,
        exportDomainJson,
        importDomainJson,
        restoreBackupSnapshot,
        resetDemoData,
      }}
    >
      {children}
    </ConfiguratorContext.Provider>
  );
};

export const useConfigurator = (): ConfiguratorContextValue => {
  const ctx = useContext(ConfiguratorContext);
  if (!ctx) {
    throw new Error('useConfigurator debe utilizarse dentro de ConfiguratorProvider');
  }
  return ctx;
};
