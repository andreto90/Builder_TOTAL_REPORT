import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileDiff,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import {
  ACCEPTED_ANNEX_INPUT_ATTR,
  AnnexPackageDocumentRole,
  AppliedAnnexInterpretationResult,
  EvidenceClassificationLevel,
  GranularAnnexSelection,
  NormativeAnnexInterpretation,
  NormativeComparisonReport,
  NormativeFieldOverride,
  NormativeValidationOverride,
  buildConfiguredOutputFromInterpretation,
  compareInterpretationWithExistingOutput,
  createNormativeSourceDocFromInterpretation,
  inferEvidenceLevel,
  matchCatalogFormatsForInterpretation,
  resolveCanonicalCountry,
  validateAnnexUploadFile,
} from '../domain/annexInterpreterTypes';
import {
  ANNEX_PACKAGE_DOCUMENT_ROLES,
  MAX_PACKAGE_DOCUMENTS,
  MIN_WRITTEN_ONLY_CHARS,
  inferDocumentRoleFromFileName,
  validateImportPackage,
} from '../domain/annexSufficiency';
import {
  analyzeVersionImpact,
  checkFormatDuplicateCandidates,
  findSimilarReusableOutputs,
} from '../domain/engine';
import {
  AMERICAS_AND_EUROPE_COUNTRIES,
  normalizeSearchText,
} from '../domain/jurisdictionsCatalog';
import {
  ConfiguredOutput,
  DeliveryChannel,
  FormatOutputAssociation,
  NormativeSourceDoc,
  OutputType,
  ReceivingOrganismDefinition,
  RegulatoryFormat,
} from '../domain/types';
import {
  applyAcceptedComparisonProposals,
  compareDocumentInterpretations,
} from '../domain/documentComparison';
import {
  DeterministicSampleRecordsTabView,
  NormalizedStructureTabView,
  ScenarioABDocumentComparisonTabView,
} from './NormalizedInterpretationReviewTabs';
import { SimilarOutputsRecommendationPanel } from './SimilarOutputsRecommendationPanel';
import { TotaliaBrandLockup } from './TotalReportLogo';
import { TotaliaSufficiencyCard } from './TotaliaSufficiencyCard';
import {
  TotaliaAnalysisProgressBar,
  TotaliaUploadProgressBar,
} from './TotaliaProgressBar';
import {
  classifyClientFetchError,
  computeMonotonicProgress,
  computeOverallUploadPercent,
  parseNdjsonChunk,
  type TotaliaAnalysisPhase,
  type TotaliaStreamEvent,
} from '../domain/totaliaProgress';
import { extractFormatSettingsFromDraft } from '../domain/wizardStructurePreview';
import type {
  PersistedAttachedImportDoc,
  TotaliaPersistedPackageState,
} from '../domain/wizardSessionTypes';
import { ProcessedStructureExportMenu } from './ProcessedStructureExportMenu';

export interface ScenarioANewNormConfirmPayload {
  interpretation: NormativeAnnexInterpretation;
  applied: AppliedAnnexInterpretationResult;
  normativeSourceDoc: NormativeSourceDoc;
  newOrganismToRegister?: ReceivingOrganismDefinition;
  newFormatToRegister?: RegulatoryFormat;
  existingFormatIdToLink?: string;
}

export interface ScenarioBUpdateRevisionConfirmPayload {
  interpretation: NormativeAnnexInterpretation;
  normativeSourceDoc: NormativeSourceDoc;
  targetOutput: ConfiguredOutput;
  comparison: NormativeComparisonReport;
  acceptedDiffIds: string[];
  fieldOverrides: Record<number, NormativeFieldOverride>;
  validationOverrides: Record<number, NormativeValidationOverride>;
  formatToVersionUpdate?: {
    existingFormat: RegulatoryFormat;
    updatedFormat: RegulatoryFormat;
    changeSummary: string;
  };
}

interface NormativeAnnexImportPanelProps {
  outputTypes: OutputType[];
  regulatoryFormats: RegulatoryFormat[];
  existingCodes: string[];
  responsibleUser: string;
  defaultContractId?: string;
  defaultChannelId?: string;
  fallbackJurisdiction?: string;
  fallbackRegulator?: string;
  // Extended Incremento 2 repositories & callbacks (optional for backward compatibility)
  receivingOrganisms?: ReceivingOrganismDefinition[];
  configuredOutputs?: ConfiguredOutput[];
  associations?: FormatOutputAssociation[];
  deliveryChannels?: DeliveryChannel[];
  defaultScenario?: 'auto' | 'new' | 'update';
  targetExistingOutputId?: string;
  onApplyInterpretation?: (
    interpretation: NormativeAnnexInterpretation,
    applied: AppliedAnnexInterpretationResult
  ) => void;
  onConfirmScenarioANewNorm?: (payload: ScenarioANewNormConfirmPayload) => void;
  onConfirmScenarioBUpdateRevision?: (
    payload: ScenarioBUpdateRevisionConfirmPayload
  ) => void;
  onReuseExistingOutput?: (
    output: ConfiguredOutput,
    action: 'use_existing' | 'associate_by_reference' | 'derive_variant' | 'duplicate_independent',
    normativeSourceDoc?: NormativeSourceDoc
  ) => void;
  onClose?: () => void;
  compact?: boolean;
  persistedState?: TotaliaPersistedPackageState;
  onPersistedStateChange?: (next: TotaliaPersistedPackageState) => void;
  externalAnalyzeTrigger?: number;
}

type AttachedImportDoc = PersistedAttachedImportDoc;

interface AnalysisProgressState {
  phase: TotaliaAnalysisPhase;
  percent: number;
  label: string;
  detail?: string;
  attempt?: number;
  maxAttempts?: number;
  modelLabel?: string;
}

function uploadDocumentBinaryWithProgress(params: {
  file: File;
  role: AnnexPackageDocumentRole;
  onProgress: (loaded: number, total: number, percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ uploadId: string; sizeBytes: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/totalia/upload-document', true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(params.file.name));
    xhr.setRequestHeader(
      'X-File-Mime',
      encodeURIComponent(params.file.type || 'application/octet-stream')
    );
    xhr.setRequestHeader('X-Doc-Role', encodeURIComponent(params.role));

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload aborted', 'AbortError'));
    };

    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException('Upload aborted', 'AbortError'));
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      params.signal?.removeEventListener('abort', onAbort);
    };

    xhr.upload.onprogress = (ev) => {
      const total = ev.lengthComputable && ev.total > 0 ? ev.total : Math.max(1, params.file.size);
      const loaded = Math.min(total, ev.loaded);
      const pct = Math.min(99, Math.max(5, Math.round((loaded / total) * 100)));
      params.onProgress(loaded, total, pct);
    };

    xhr.onload = () => {
      cleanup();
      let parsed: Record<string, any> | null = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed?.uploadId) {
        params.onProgress(params.file.size, params.file.size, 100);
        resolve({
          uploadId: String(parsed.uploadId),
          sizeBytes: Number(parsed.sizeBytes || params.file.size),
          sha256: String(parsed.sha256 || ''),
        });
      } else {
        reject(
          new Error(
            parsed?.error ||
              `No se pudo cargar "${params.file.name}" en el servidor (HTTP ${xhr.status}).`
          )
        );
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new TypeError('Failed to fetch'));
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(new TypeError('Failed to fetch'));
    };

    xhr.timeout = 90_000;
    xhr.send(params.file);
  });
}

async function uploadDocumentWithRetries(params: {
  file: File;
  role: AnnexPackageDocumentRole;
  onProgress: (loaded: number, total: number, percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ uploadId: string; sizeBytes: number; sha256: string }> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await uploadDocumentBinaryWithProgress(params);
    } catch (err) {
      lastErr = err;
      const classified = classifyClientFetchError(err);
      if (classified.isAborted || !classified.isTransientNetwork || attempt >= 3) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }
  throw lastErr;
}

function EvidenceBadge({ level }: { level: EvidenceClassificationLevel }) {
  const styles: Record<EvidenceClassificationLevel, string> = {
    Explícito: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    Inferido: 'bg-blue-100 text-blue-900 border-blue-200',
    Contradictorio: 'bg-rose-100 text-rose-900 border-rose-200',
    Pendiente: 'bg-amber-100 text-amber-900 border-amber-200',
  };
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${styles[level]}`}
    >
      {level}
    </span>
  );
}

export const NormativeAnnexImportPanel: React.FC<NormativeAnnexImportPanelProps> = ({
  outputTypes,
  regulatoryFormats,
  existingCodes,
  responsibleUser,
  defaultContractId,
  defaultChannelId,
  fallbackJurisdiction,
  fallbackRegulator,
  receivingOrganisms = [],
  configuredOutputs = [],
  associations = [],
  deliveryChannels = [],
  defaultScenario = 'auto',
  targetExistingOutputId,
  onApplyInterpretation,
  onConfirmScenarioANewNorm,
  onConfirmScenarioBUpdateRevision,
  onReuseExistingOutput,
  onClose,
  compact = false,
  persistedState,
  onPersistedStateChange,
  externalAnalyzeTrigger,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputPackageRef = useRef<HTMLDivElement | null>(null);
  const notesTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [attachedDocs, setAttachedDocs] = useState<AttachedImportDoc[]>(
    () => persistedState?.attachedDocs || []
  );
  const [userNotes, setUserNotes] = useState<string>(
    () => persistedState?.userNotes || ''
  );
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgressState>({
    phase: 'uploading',
    percent: 0,
    label: '',
  });
  const [analysisElapsedSec, setAnalysisElapsedSec] = useState<number>(0);
  const [lastAnalyzeModeWasAB, setLastAnalyzeModeWasAB] = useState<boolean>(
    () => Boolean(persistedState?.lastAnalyzeModeWasAB)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [interpretation, setInterpretation] =
    useState<NormativeAnnexInterpretation | null>(
      () => persistedState?.interpretation || null
    );
  const [scenarioAInterpretation, setScenarioAInterpretation] =
    useState<NormativeAnnexInterpretation | null>(
      () => persistedState?.scenarioAInterpretation || null
    );
  const [scenarioBInterpretation, setScenarioBInterpretation] =
    useState<NormativeAnnexInterpretation | null>(
      () => persistedState?.scenarioBInterpretation || null
    );
  const [acceptedComparisonProposalIds, setAcceptedComparisonProposalIds] = useState<string[]>([]);
  const [comparisonAppliedBanner, setComparisonAppliedBanner] = useState<string | null>(null);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const attachedDocsRef = useRef<AttachedImportDoc[]>(attachedDocs);
  const initialHydratedInterpretationRef = useRef<NormativeAnnexInterpretation | null>(
    persistedState?.interpretation || null
  );
  const onPersistedStateChangeRef = useRef(onPersistedStateChange);
  onPersistedStateChangeRef.current = onPersistedStateChange;

  useEffect(() => {
    attachedDocsRef.current = attachedDocs;
  }, [attachedDocs]);

  useEffect(() => {
    if (!isAnalyzing) {
      setAnalysisElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setAnalysisElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [isAnalyzing]);

  const uploadStats = useMemo(() => {
    const uploadingDocs = attachedDocs.filter((d) => d.uploadStatus === 'uploading');
    const readyCount = attachedDocs.filter((d) => d.uploadStatus === 'ready').length;
    const errorCount = attachedDocs.filter((d) => d.uploadStatus === 'error').length;
    const overallPercent = computeOverallUploadPercent(
      attachedDocs.map((d) => ({
        sizeBytes: d.file.size,
        loadedBytes: d.loadedBytes,
        status: d.uploadStatus,
      }))
    );
    return {
      isUploading: uploadingDocs.length > 0,
      uploadingCount: uploadingDocs.length,
      readyCount,
      errorCount,
      overallPercent,
      activeFileName: uploadingDocs[0]?.file.name,
    };
  }, [attachedDocs]);

  const packageValidation = useMemo(
    () =>
      validateImportPackage({
        documents: attachedDocs.map((d) => ({
          fileName: d.file.name,
          mimeType: d.file.type,
          sizeBytes: d.file.size,
          role: d.role,
        })),
        writtenContext: userNotes,
      }),
    [attachedDocs, userNotes]
  );

  const primaryOfficialDoc = useMemo(
    () =>
      attachedDocs.find(
        (d) =>
          d.role === 'Anexo normativo oficial' ||
          d.role === 'Circular / instructivo'
      ) || attachedDocs[0] || null,
    [attachedDocs]
  );

  const internalAnalysisDoc = useMemo(
    () =>
      attachedDocs.find(
        (d) => d !== primaryOfficialDoc && d.role === 'Análisis regulatorio interno'
      ) || null,
    [attachedDocs, primaryOfficialDoc]
  );

  // Scenario selection: A = Incorporación nueva normatividad, B = Actualización existente
  const [scenarioMode, setScenarioMode] = useState<'new' | 'update'>(
    defaultScenario === 'update' ? 'update' : 'new'
  );
  const [activeTab, setActiveTab] = useState<
    | 'diffs'
    | 'fields'
    | 'validations'
    | 'delivery'
    | 'normalized'
    | 'samples'
    | 'comparison_ab'
    | 'uninterpreted'
  >('fields');

  // Human-editable metadata for confirmation
  const [metaCountry, setMetaCountry] = useState<string>(fallbackJurisdiction || 'Colombia');
  const [metaRegulator, setMetaRegulator] = useState<string>('');
  const [metaRegulatorShort, setMetaRegulatorShort] = useState<string>('');
  const [metaFormatCode, setMetaFormatCode] = useState<string>('');
  const [metaFormatName, setMetaFormatName] = useState<string>('');
  const [metaPeriodicity, setMetaPeriodicity] = useState<string>('Mensual');
  const [metaModality, setMetaModality] = useState<'Periódico' | 'Por evento'>('Periódico');
  const [metaEntityTypesText, setMetaEntityTypesText] = useState<string>('');
  const [metaDocVersion, setMetaDocVersion] = useState<string>('v1.0');
  const [metaPubDate, setMetaPubDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [metaOutputName, setMetaOutputName] = useState<string>('');
  const [metaOutputCode, setMetaOutputCode] = useState<string>('');
  const [metaFileNamePattern, setMetaFileNamePattern] = useState<string>('');

  // Scenario A explicit human confirmation toggles
  const [confirmRegisterOrganism, setConfirmRegisterOrganism] = useState<boolean>(true);
  const [confirmRegisterFormat, setConfirmRegisterFormat] = useState<boolean>(true);

  // Scenario B target selection
  const [selectedTargetOutputId, setSelectedTargetOutputId] = useState<string>(
    targetExistingOutputId || ''
  );
  const [selectedTargetFormatId, setSelectedTargetFormatId] = useState<string>('');
  const [confirmVersionUpdateFormat, setConfirmVersionUpdateFormat] = useState<boolean>(false);

  // Granular selection state (fields, validations, delivery, and Scenario B diffs)
  const [acceptedFieldIndices, setAcceptedFieldIndices] = useState<number[]>(
    () => persistedState?.acceptedFieldIndices || []
  );
  const [acceptedValidationIndices, setAcceptedValidationIndices] = useState<number[]>(
    () => persistedState?.acceptedValidationIndices || []
  );
  const [fieldOverrides, setFieldOverrides] = useState<
    Record<number, NormativeFieldOverride>
  >(() => persistedState?.fieldOverrides || {});
  const [validationOverrides, setValidationOverrides] = useState<
    Record<number, NormativeValidationOverride>
  >(() => persistedState?.validationOverrides || {});
  const [applyDeliveryRequirements, setApplyDeliveryRequirements] = useState<boolean>(
    () => persistedState?.applyDeliveryRequirements ?? true
  );
  const [acceptedDiffIds, setAcceptedDiffIds] = useState<string[]>(
    () => persistedState?.acceptedDiffIds || []
  );

  // Persist package + interpretation state upward so wizard navigation never loses loaded inputs
  useEffect(() => {
    onPersistedStateChangeRef.current?.({
      attachedDocs,
      userNotes,
      interpretation,
      scenarioAInterpretation,
      scenarioBInterpretation,
      lastAnalyzeModeWasAB,
      acceptedFieldIndices,
      acceptedValidationIndices,
      fieldOverrides,
      validationOverrides,
      applyDeliveryRequirements,
      acceptedDiffIds,
    });
  }, [
    attachedDocs,
    userNotes,
    interpretation,
    scenarioAInterpretation,
    scenarioBInterpretation,
    lastAnalyzeModeWasAB,
    acceptedFieldIndices,
    acceptedValidationIndices,
    fieldOverrides,
    validationOverrides,
    applyDeliveryRequirements,
    acceptedDiffIds,
  ]);

  const supportsScenarioB =
    configuredOutputs.length > 0 && Boolean(onConfirmScenarioBUpdateRevision);

  // Initialize editable state when a new interpretation arrives
  useEffect(() => {
    if (!interpretation) return;
    const meta = interpretation.detectedDocumentMeta;
    const cfg = interpretation.suggestedOutputConfig;
    const resolvedCountry =
      resolveCanonicalCountry(meta.country) || fallbackJurisdiction || 'Colombia';

    setMetaCountry(resolvedCountry);
    setMetaRegulator(meta.regulatorShortOrName || fallbackRegulator || '');
    const inferredShort = (meta.regulatorShortOrName || '')
      .split(/\s+/)[0]
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 12)
      .toUpperCase();
    setMetaRegulatorShort(inferredShort || 'ORG');
    setMetaFormatCode(meta.formatCode || '');
    setMetaFormatName(meta.formatName || cfg.outputName || '');
    setMetaPeriodicity(
      meta.periodicity && meta.periodicity !== 'No especificado'
        ? meta.periodicity
        : 'Mensual'
    );
    setMetaModality(
      meta.reportingModality === 'Por evento' ? 'Por evento' : 'Periódico'
    );
    setMetaEntityTypesText((meta.applicableEntityTypes || []).join(', '));
    setMetaDocVersion(
      meta.documentVersion || meta.normativeReference || 'v1.0'
    );
    setMetaPubDate(
      meta.publicationDate || new Date().toISOString().slice(0, 10)
    );
    setMetaOutputName(cfg.outputName || meta.formatName || '');
    setMetaOutputCode(cfg.outputCode || '');
    setMetaFileNamePattern(cfg.fileNamePattern || '');

    const isRestoredSameInterpretation =
      initialHydratedInterpretationRef.current !== null &&
      initialHydratedInterpretationRef.current === interpretation;
    if (isRestoredSameInterpretation) {
      initialHydratedInterpretationRef.current = null;
      if (acceptedFieldIndices.length === 0 && interpretation.suggestedFields.length > 0) {
        setAcceptedFieldIndices(interpretation.suggestedFields.map((_, idx) => idx));
      }
      if (
        acceptedValidationIndices.length === 0 &&
        interpretation.suggestedValidations.length > 0
      ) {
        setAcceptedValidationIndices(
          interpretation.suggestedValidations.map((_, idx) => idx)
        );
      }
    } else {
      setAcceptedFieldIndices(interpretation.suggestedFields.map((_, idx) => idx));
      setAcceptedValidationIndices(
        interpretation.suggestedValidations.map((_, idx) => idx)
      );
      setFieldOverrides({});
      setValidationOverrides({});
      setApplyDeliveryRequirements(Boolean(interpretation.deliveryRequirements));
    }

    // Auto-detect matches in catalog & existing outputs
    const matchedFmts = matchCatalogFormatsForInterpretation(
      interpretation,
      regulatoryFormats,
      resolvedCountry
    );
    const bestFmt = matchedFmts[0];
    setSelectedTargetFormatId(bestFmt?.id || '');

    // Find best existing ConfiguredOutput for Scenario B
    let candidateOutput: ConfiguredOutput | undefined;
    if (targetExistingOutputId) {
      candidateOutput = configuredOutputs.find((o) => o.id === targetExistingOutputId);
    }
    if (!candidateOutput && bestFmt) {
      const assocForFmt = associations.find((a) => a.formatId === bestFmt.id);
      if (assocForFmt) {
        candidateOutput = configuredOutputs.find(
          (o) => o.id === assocForFmt.configuredOutputId
        );
      }
    }
    if (!candidateOutput && meta.formatCode) {
      const normCode = normalizeSearchText(meta.formatCode);
      candidateOutput = configuredOutputs.find(
        (o) =>
          normalizeSearchText(o.code).includes(normCode) ||
          normalizeSearchText(o.name).includes(normCode)
      );
    }

    if (candidateOutput) {
      setSelectedTargetOutputId(candidateOutput.id);
    } else if (configuredOutputs.length > 0 && !selectedTargetOutputId) {
      setSelectedTargetOutputId(configuredOutputs[0].id);
    }

    const shouldDefaultUpdate =
      supportsScenarioB &&
      (defaultScenario === 'update' ||
        (defaultScenario === 'auto' && Boolean(bestFmt && candidateOutput)));

    setScenarioMode(shouldDefaultUpdate ? 'update' : 'new');
    setActiveTab((prev) =>
      prev === 'comparison_ab'
        ? 'comparison_ab'
        : shouldDefaultUpdate
        ? 'diffs'
        : 'fields'
    );
    setConfirmVersionUpdateFormat(Boolean(bestFmt));
  }, [interpretation]);

  // Check if organism already exists in catalog (receivingOrganisms or built-in jurisdictionsCatalog)
  const organismExistsInCatalog = useMemo(() => {
    const normReg = normalizeSearchText(metaRegulator);
    if (!normReg) return true;
    const inCustomOrSeed = receivingOrganisms.some((o) => {
      const sameCountry =
        !metaCountry || normalizeSearchText(o.country) === normalizeSearchText(metaCountry);
      if (!sameCountry) return false;
      return (
        normalizeSearchText(o.name) === normReg ||
        normalizeSearchText(o.shortName) === normReg ||
        normalizeSearchText(o.code) === normReg ||
        normalizeSearchText(o.name).includes(normReg) ||
        normReg.includes(normalizeSearchText(o.shortName))
      );
    });
    if (inCustomOrSeed) return true;

    const jurEntry = AMERICAS_AND_EUROPE_COUNTRIES.find(
      (c) => normalizeSearchText(c.country) === normalizeSearchText(metaCountry)
    );
    if (jurEntry) {
      return jurEntry.regulators.some(
        (r) =>
          normalizeSearchText(r.name) === normReg ||
          normalizeSearchText(r.shortName) === normReg
      );
    }
    return false;
  }, [metaCountry, metaRegulator, receivingOrganisms]);

  // Live duplicate check against regulatory catalog
  const duplicateCheck = useMemo(() => {
    if (!interpretation) {
      return { hasExactDuplicate: false, hasWarningCandidates: false, duplicates: [] };
    }
    return checkFormatDuplicateCandidates(regulatoryFormats, {
      jurisdiction: metaCountry,
      regulator: metaRegulator,
      code: metaFormatCode,
      name: metaFormatName,
    });
  }, [
    interpretation,
    regulatoryFormats,
    metaCountry,
    metaRegulator,
    metaFormatCode,
    metaFormatName,
  ]);

  const normativeSourceDoc = useMemo(() => {
    if (!interpretation) return null;
    return createNormativeSourceDocFromInterpretation(interpretation, {
      title: interpretation.detectedDocumentMeta.documentTitle || interpretation.sourceFileName,
      issuer: metaRegulator || interpretation.detectedDocumentMeta.regulatorShortOrName,
      jurisdiction: metaCountry,
      versionDeclared: metaDocVersion,
      publicationDate: metaPubDate,
      status: scenarioMode === 'update' ? 'Nueva versión por evaluar' : 'Vigente',
      registeredBy: responsibleUser,
    });
  }, [
    interpretation,
    metaRegulator,
    metaCountry,
    metaDocVersion,
    metaPubDate,
    scenarioMode,
    responsibleUser,
  ]);

  const granularSelection: GranularAnnexSelection = useMemo(
    () => ({
      acceptedFieldIndices,
      acceptedValidationIndices,
      fieldOverrides,
      validationOverrides,
      applyDeliveryRequirements,
      overrideCountry: metaCountry,
      overrideRegulator: metaRegulator,
      overrideOutputName: metaOutputName,
      overrideOutputCode: metaOutputCode,
      overrideFileNamePattern: metaFileNamePattern,
    }),
    [
      acceptedFieldIndices,
      acceptedValidationIndices,
      fieldOverrides,
      validationOverrides,
      applyDeliveryRequirements,
      metaCountry,
      metaRegulator,
      metaOutputName,
      metaOutputCode,
      metaFileNamePattern,
    ]
  );

  const previewApplied = useMemo(() => {
    if (!interpretation || !normativeSourceDoc) return null;
    return buildConfiguredOutputFromInterpretation({
      interpretation,
      outputTypes,
      regulatoryFormats,
      existingCodes,
      responsibleUser,
      defaultContractId,
      defaultChannelId,
      fallbackJurisdiction,
      fallbackRegulator,
      normativeSourceDoc,
      deliveryChannels,
      selection: granularSelection,
    });
  }, [
    interpretation,
    normativeSourceDoc,
    outputTypes,
    regulatoryFormats,
    existingCodes,
    responsibleUser,
    defaultContractId,
    defaultChannelId,
    fallbackJurisdiction,
    fallbackRegulator,
    deliveryChannels,
    granularSelection,
  ]);

  // Pre-creation structural similarity analysis against existing configuredOutputs (Incremento 3)
  const structuralSimilarityReport = useMemo(() => {
    if (!interpretation || !previewApplied || configuredOutputs.length === 0) return null;
    const draft = previewApplied.draft;
    return findSimilarReusableOutputs({
      query: {
        code: draft.code,
        name: draft.name,
        purpose: draft.purpose,
        jurisdiction: draft.jurisdiction,
        regulator: draft.regulator,
        outputTypeId: draft.outputTypeId,
        composition: draft.composition,
        fields: draft.fields,
        validationRules: draft.validationRules,
        defaultDeliveryChannelId: draft.defaultDeliveryChannelId,
        signatureServiceRef: draft.signatureServiceRef,
        encryptionPolicy: draft.encryptionPolicy,
      },
      configuredOutputs,
      outputTypes,
      associations,
      formats: regulatoryFormats,
      minScore: 40,
      semanticNoteFromTotalia: `Complemento semántico TOTALiA® sobre "${interpretation.sourceFileName}" (confianza ${interpretation.confidenceLevel}).`,
    });
  }, [
    interpretation,
    previewApplied,
    configuredOutputs,
    outputTypes,
    associations,
    regulatoryFormats,
  ]);

  // Scenario B target output & before/after comparison
  const targetExistingOutput = useMemo(
    () => configuredOutputs.find((o) => o.id === selectedTargetOutputId) || null,
    [configuredOutputs, selectedTargetOutputId]
  );

  const comparisonReport = useMemo(() => {
    if (!interpretation || !targetExistingOutput) return null;
    return compareInterpretationWithExistingOutput({
      interpretation,
      existingOutput: targetExistingOutput,
      outputTypes,
      deliveryChannels,
    });
  }, [interpretation, targetExistingOutput, outputTypes, deliveryChannels]);

  // Auto-select all non-removal diffs by default when comparison changes (removals default unchecked for safety or checked? Check explicit ones; leave field_removed unchecked by default so user explicitly opts in)
  useEffect(() => {
    if (!comparisonReport) {
      setAcceptedDiffIds([]);
      return;
    }
    setAcceptedDiffIds(
      comparisonReport.diffs
        .filter((d) => d.category !== 'field_removed')
        .map((d) => d.id)
    );
  }, [comparisonReport?.targetOutputId, interpretation?.sourceFileName]);

  const targetImpact = useMemo(() => {
    if (!targetExistingOutput) return null;
    return analyzeVersionImpact({
      output: targetExistingOutput,
      associations,
      formats: regulatoryFormats,
      allOutputs: configuredOutputs,
    });
  }, [targetExistingOutput, associations, regulatoryFormats, configuredOutputs]);

  const documentComparisonReport = useMemo(() => {
    if (!scenarioAInterpretation || !scenarioBInterpretation) return null;
    return compareDocumentInterpretations({
      scenarioA: scenarioAInterpretation,
      scenarioB: scenarioBInterpretation,
      officialSourceDoc: normativeSourceDoc || undefined,
    });
  }, [scenarioAInterpretation, scenarioBInterpretation, normativeSourceDoc]);

  const startDocumentUpload = async (
    docId: string,
    file: File,
    role: AnnexPackageDocumentRole
  ): Promise<string | null> => {
    uploadControllersRef.current.get(docId)?.abort();
    const controller = new AbortController();
    uploadControllersRef.current.set(docId, controller);

    setAttachedDocs((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              uploadStatus: 'uploading',
              uploadProgress: 5,
              loadedBytes: 0,
              uploadError: undefined,
            }
          : d
      )
    );

    try {
      const uploaded = await uploadDocumentWithRetries({
        file,
        role,
        signal: controller.signal,
        onProgress: (loaded, _total, percent) => {
          setAttachedDocs((prev) =>
            prev.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    uploadProgress: Math.max(d.uploadProgress, percent),
                    loadedBytes: loaded,
                  }
                : d
            )
          );
        },
      });

      setAttachedDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                uploadStatus: 'ready',
                uploadProgress: 100,
                loadedBytes: d.file.size,
                uploadId: uploaded.uploadId,
                uploadError: undefined,
              }
            : d
        )
      );
      return uploaded.uploadId;
    } catch (err) {
      const classified = classifyClientFetchError(err);
      if (classified.isAborted) return null;
      setAttachedDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                uploadStatus: 'error',
                uploadError: classified.friendlyMessage,
              }
            : d
        )
      );
      return null;
    } finally {
      if (uploadControllersRef.current.get(docId) === controller) {
        uploadControllersRef.current.delete(docId);
      }
    }
  };

  const handleAddFiles = (fileList: FileList | File[] | null | undefined) => {
    if (!fileList) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setErrorMsg(null);
    const rejectedMessages: string[] = [];
    const newlyAccepted: AttachedImportDoc[] = [];

    const existing = attachedDocsRef.current;
    let currentCount = existing.length;
    let hasOfficial = existing.some(
      (d) =>
        d.role === 'Anexo normativo oficial' ||
        d.role === 'Circular / instructivo'
    );

    for (const file of incoming) {
      if (currentCount >= MAX_PACKAGE_DOCUMENTS) {
        rejectedMessages.push(
          `Se alcanzó el máximo de ${MAX_PACKAGE_DOCUMENTS} documentos por análisis.`
        );
        break;
      }
      const duplicate = [...existing, ...newlyAccepted].some(
        (item) => item.file.name === file.name && item.file.size === file.size
      );
      if (duplicate) continue;

      const check = validateAnnexUploadFile(file.name, file.type, file.size);
      if (!check.ok) {
        rejectedMessages.push(`"${file.name}": ${check.error || 'Archivo no admitido.'}`);
        continue;
      }
      const inferredRole = inferDocumentRoleFromFileName(file.name, hasOfficial);
      if (
        inferredRole === 'Anexo normativo oficial' ||
        inferredRole === 'Circular / instructivo'
      ) {
        hasOfficial = true;
      }
      currentCount += 1;
      newlyAccepted.push({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        role: inferredRole,
        uploadStatus: 'uploading',
        uploadProgress: 5,
        loadedBytes: 0,
      });
    }

    if (newlyAccepted.length > 0) {
      setAttachedDocs((prev) => [...prev, ...newlyAccepted]);
      for (const doc of newlyAccepted) {
        void startDocumentUpload(doc.id, doc.file, doc.role);
      }
    }

    if (rejectedMessages.length > 0) {
      setErrorMsg(rejectedMessages.join(' '));
    }
    setComparisonAppliedBanner(null);
  };

  const handleUpdateDocRole = (docId: string, role: AnnexPackageDocumentRole) => {
    setAttachedDocs((prev) =>
      prev.map((doc) => (doc.id === docId ? { ...doc, role } : doc))
    );
  };

  const handleRemoveDoc = (docId: string) => {
    uploadControllersRef.current.get(docId)?.abort();
    uploadControllersRef.current.delete(docId);
    const target = attachedDocsRef.current.find((d) => d.id === docId);
    if (target?.uploadId) {
      void fetch(`/api/totalia/upload-document/${encodeURIComponent(target.uploadId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    setAttachedDocs((prev) => prev.filter((doc) => doc.id !== docId));
    setScenarioBInterpretation(null);
    setAcceptedComparisonProposalIds([]);
    setComparisonAppliedBanner(null);
  };

  const handleClearPackage = () => {
    for (const ctrl of uploadControllersRef.current.values()) {
      ctrl.abort();
    }
    uploadControllersRef.current.clear();
    for (const doc of attachedDocsRef.current) {
      if (doc.uploadId) {
        void fetch(`/api/totalia/upload-document/${encodeURIComponent(doc.uploadId)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    }
    setAttachedDocs([]);
    setInterpretation(null);
    setScenarioAInterpretation(null);
    setScenarioBInterpretation(null);
    setAcceptedComparisonProposalIds([]);
    setComparisonAppliedBanner(null);
    setErrorMsg(null);
  };

  const handleFocusPackageInputs = () => {
    inputPackageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      notesTextareaRef.current?.focus();
    }, 250);
  };

  const handleToggleComparisonProposal = (proposalId: string) => {
    setAcceptedComparisonProposalIds((prev) =>
      prev.includes(proposalId)
        ? prev.filter((id) => id !== proposalId)
        : [...prev, proposalId]
    );
  };

  const handleApplyAcceptedComparisonProposals = () => {
    if (!scenarioAInterpretation || !scenarioBInterpretation || !documentComparisonReport) {
      return;
    }
    const { mergedInterpretation, appliedProposalCount } =
      applyAcceptedComparisonProposals({
        scenarioA: scenarioAInterpretation,
        scenarioB: scenarioBInterpretation,
        comparison: documentComparisonReport,
        acceptedProposalIds: acceptedComparisonProposalIds,
      });
    setInterpretation(mergedInterpretation);
    setComparisonAppliedBanner(
      `Se aplicaron explícitamente ${appliedProposalCount} propuesta(s) del análisis interno complementario sobre el borrador base del anexo oficial, preservando trazabilidad independiente de ambas fuentes.`
    );
  };

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      for (const ctrl of uploadControllersRef.current.values()) {
        ctrl.abort();
      }
    };
  }, []);

  const handleCancelAnalysis = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const ensureDocumentsUploaded = async (
    docsToEnsure: AttachedImportDoc[],
    signal: AbortSignal,
    forceReupload = false
  ): Promise<Array<{ uploadId: string; role: AnnexPackageDocumentRole }>> => {
    const resolved: Array<{ uploadId: string; role: AnnexPackageDocumentRole }> = [];

    for (let i = 0; i < docsToEnsure.length; i++) {
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const doc = docsToEnsure[i];
      const latest = attachedDocsRef.current.find((d) => d.id === doc.id) || doc;

      if (!forceReupload && latest.uploadStatus === 'ready' && latest.uploadId) {
        resolved.push({ uploadId: latest.uploadId, role: latest.role });
        continue;
      }

      setAnalysisProgress((prev) => ({
        phase: 'uploading',
        percent: computeMonotonicProgress(
          prev.percent,
          Math.round(5 + ((i + 0.5) / Math.max(1, docsToEnsure.length)) * 10)
        ),
        label: `Transfiriendo "${latest.file.name}" (${i + 1}/${docsToEnsure.length})...`,
        detail: 'Subiendo archivo al servidor de análisis antes de interpretar.',
      }));

      const uploadedId = await startDocumentUpload(latest.id, latest.file, latest.role);
      if (!uploadedId) {
        throw new Error(
          `No fue posible subir "${latest.file.name}" al servidor. Verifique el archivo e intente nuevamente.`
        );
      }
      resolved.push({ uploadId: uploadedId, role: latest.role });
    }

    return resolved;
  };

  const callInterpretStreamOnce = async (params: {
    bodyPayload: Record<string, unknown>;
    signal: AbortSignal;
    onEvent: (event: TotaliaStreamEvent) => void;
  }): Promise<NormativeAnnexInterpretation> => {
    const response = await fetch('/api/totalia/interpret-annex-stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson, application/json',
      },
      signal: params.signal,
      body: JSON.stringify(params.bodyPayload),
    });

    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      let data: Record<string, any> | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      const err = new Error(
        data?.error ||
          `No se pudo iniciar la interpretación en TOTALiA® (HTTP ${response.status}).`
      ) as Error & { code?: string; retryable?: boolean; statusCode?: number };
      err.code = data?.code;
      err.retryable =
        Boolean(data?.retryable) ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;
      err.statusCode = response.status;
      throw err;
    }

    // Handle plain JSON response if proxy/server returned application/json
    if (contentType.includes('application/json') && !contentType.includes('ndjson')) {
      const data = await response.json();
      return data as NormativeAnnexInterpretation;
    }

    if (!response.body) {
      throw new TypeError('Stream connection closed before receiving data');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let carry = '';
    let finalResult: NormativeAnnexInterpretation | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      const parsed = parseNdjsonChunk(carry, chunk);
      carry = parsed.remainder;

      for (const ev of parsed.events) {
        params.onEvent(ev);
        if (ev.type === 'result') {
          finalResult = ev.data;
        } else if (ev.type === 'error') {
          const retryHint =
            ev.retryable && ev.retryAfterSeconds
              ? ` Puede reintentar en aproximadamente ${ev.retryAfterSeconds} s.`
              : '';
          const err = new Error(`${ev.error}${retryHint}`) as Error & {
            code?: string;
            retryable?: boolean;
            statusCode?: number;
          };
          err.code = ev.code;
          err.retryable = ev.retryable;
          err.statusCode = ev.statusCode;
          throw err;
        }
      }
    }

    if (carry.trim()) {
      const tail = parseNdjsonChunk(carry, '\n');
      for (const ev of tail.events) {
        params.onEvent(ev);
        if (ev.type === 'result') {
          finalResult = ev.data;
        } else if (ev.type === 'error') {
          const err = new Error(ev.error) as Error & {
            code?: string;
            retryable?: boolean;
            statusCode?: number;
          };
          err.code = ev.code;
          err.retryable = ev.retryable;
          err.statusCode = ev.statusCode;
          throw err;
        }
      }
    }

    if (!finalResult) {
      throw new TypeError('Stream connection interrupted before final result');
    }

    return finalResult;
  };

  const callInterpretWithResilience = async (params: {
    docsToUse: AttachedImportDoc[];
    userNotes?: string;
    signal: AbortSignal;
    percentRange?: [number, number];
    stagePrefix?: string;
  }): Promise<NormativeAnnexInterpretation> => {
    const [rangeMin, rangeMax] = params.percentRange || [0, 100];
    const scalePercent = (rawPct: number) =>
      Math.round(rangeMin + (Math.max(0, Math.min(100, rawPct)) / 100) * (rangeMax - rangeMin));

    let forceReupload = false;

    for (let clientAttempt = 1; clientAttempt <= 3; clientAttempt++) {
      const documentRefs =
        params.docsToUse.length > 0
          ? await ensureDocumentsUploaded(params.docsToUse, params.signal, forceReupload)
          : undefined;
      forceReupload = false;

      try {
        return await callInterpretStreamOnce({
          bodyPayload: {
            documentRefs,
            userNotes: params.userNotes,
          },
          signal: params.signal,
          onEvent: (ev) => {
            if (ev.type === 'progress') {
              setAnalysisProgress((prev) => ({
                phase: ev.phase,
                percent: computeMonotonicProgress(prev.percent, scalePercent(ev.percent)),
                label: params.stagePrefix
                  ? `${params.stagePrefix}: ${ev.label}`
                  : ev.label,
                detail: ev.detail,
                attempt: ev.attempt,
                maxAttempts: ev.maxAttempts,
                modelLabel: ev.modelLabel,
              }));
            } else if (ev.type === 'heartbeat') {
              setAnalysisProgress((prev) => ({
                ...prev,
                percent:
                  typeof ev.percent === 'number'
                    ? computeMonotonicProgress(prev.percent, scalePercent(ev.percent))
                    : prev.percent,
                detail: ev.detail || prev.detail,
              }));
            }
          },
        });
      } catch (err) {
        const classified = classifyClientFetchError(err);
        if (classified.isAborted) throw err;

        const typedErr = err as Error & {
          code?: string;
          retryable?: boolean;
          statusCode?: number;
        };

        if (typedErr.code === 'UPLOAD_EXPIRED' && clientAttempt < 3) {
          forceReupload = true;
          setAnalysisProgress((prev) => ({
            ...prev,
            phase: 'uploading',
            label: 'Actualizando sesión de archivos en el servidor...',
            detail: 'Recargando documentos automáticamente sin perder su avance.',
          }));
          continue;
        }

        const shouldClientRetry =
          clientAttempt < 3 &&
          (classified.isTransientNetwork ||
            typedErr.statusCode === 502 ||
            typedErr.statusCode === 503 ||
            typedErr.statusCode === 504);

        if (shouldClientRetry) {
          setAnalysisProgress((prev) => ({
            ...prev,
            phase: 'retrying',
            percent: computeMonotonicProgress(prev.percent, scalePercent(52)),
            label: `Reconectando con TOTALiA® (reintento de conexión ${clientAttempt + 1}/3)...`,
            detail:
              'Se detectó una interrupción temporal de red o alta demanda. Reanudando análisis automáticamente.',
          }));
          await new Promise((r) => setTimeout(r, clientAttempt * 1200));
          continue;
        }

        if (classified.isTransientNetwork) {
          throw new Error(classified.friendlyMessage);
        }
        throw err;
      }
    }

    throw new Error(
      'No fue posible completar el análisis con TOTALiA® tras los reintentos de conexión. Intente nuevamente.'
    );
  };

  const handleAnalyzeWithTotalia = async (runScenarioABComparison = false) => {
    if (!packageValidation.ok) {
      setErrorMsg(
        packageValidation.errors[0] ||
          'Adjunte al menos un documento o ingrese especificaciones escritas antes de analizar.'
      );
      return;
    }
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastAnalyzeModeWasAB(runScenarioABComparison);
    setIsAnalyzing(true);
    setErrorMsg(null);
    setComparisonAppliedBanner(null);
    setAnalysisProgress({
      phase: 'uploading',
      percent: 8,
      label:
        attachedDocs.length > 0
          ? `Preparando ${attachedDocs.length} documento(s)${
              userNotes.trim() ? ' y datos escritos' : ''
            } para TOTALiA®...`
          : 'Enviando especificaciones escritas a TOTALiA®...',
      detail: 'Estableciendo canal de análisis con actualización de progreso en tiempo real.',
    });

    try {
      const cleanNotes = userNotes.trim() || undefined;

      if (
        runScenarioABComparison &&
        primaryOfficialDoc &&
        internalAnalysisDoc
      ) {
        const scenarioAData = await callInterpretWithResilience({
          docsToUse: [primaryOfficialDoc],
          userNotes: cleanNotes,
          signal: controller.signal,
          percentRange: [5, 52],
          stagePrefix: 'Escenario A (anexo oficial)',
        });

        if (controller.signal.aborted) return;
        setScenarioAInterpretation(scenarioAData);
        setInterpretation(scenarioAData);

        const scenarioBData = await callInterpretWithResilience({
          docsToUse: [primaryOfficialDoc, internalAnalysisDoc],
          userNotes: cleanNotes,
          signal: controller.signal,
          percentRange: [52, 100],
          stagePrefix: 'Escenario B (oficial + análisis interno)',
        });

        if (controller.signal.aborted) return;
        setScenarioBInterpretation(scenarioBData);
        setAcceptedComparisonProposalIds([]);
        setActiveTab('comparison_ab');
      } else {
        const resultData = await callInterpretWithResilience({
          docsToUse: attachedDocsRef.current,
          userNotes: cleanNotes,
          signal: controller.signal,
          percentRange: [8, 100],
        });

        if (controller.signal.aborted) return;
        setScenarioAInterpretation(resultData);
        setInterpretation(resultData);
        setScenarioBInterpretation(null);
        setAcceptedComparisonProposalIds([]);
      }
    } catch (err) {
      const classified = classifyClientFetchError(err);
      setErrorMsg(classified.friendlyMessage);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsAnalyzing(false);
    }
  };

  const toggleFieldAccepted = (idx: number) => {
    setAcceptedFieldIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const toggleValidationAccepted = (idx: number) => {
    setAcceptedValidationIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const toggleDiffAccepted = (diffId: string) => {
    setAcceptedDiffIds((prev) =>
      prev.includes(diffId) ? prev.filter((id) => id !== diffId) : [...prev, diffId]
    );
  };

  const handleConfirmScenarioA = () => {
    if (!interpretation || !previewApplied || !normativeSourceDoc) return;

    if (onConfirmScenarioANewNorm) {
      const today = new Date().toISOString().slice(0, 10);
      const parsedEntities = metaEntityTypesText
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      let newOrganismToRegister: ReceivingOrganismDefinition | undefined;
      if (!organismExistsInCatalog && confirmRegisterOrganism && metaRegulator.trim()) {
        const cleanShort =
          metaRegulatorShort.trim().toUpperCase() ||
          metaRegulator.trim().slice(0, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
        newOrganismToRegister = {
          id: `ORG-AI-${Date.now().toString(36).toUpperCase()}`,
          code: cleanShort || 'ORG-NEW',
          name: metaRegulator.trim(),
          shortName: cleanShort || metaRegulator.trim().slice(0, 10),
          country: metaCountry,
          description: `Organismo receptor incorporado mediante confirmación humana desde anexo normativo "${interpretation.sourceFileName}".`,
          officialUrl: '',
          referenceUrls: [],
          consultationDate: today,
          isSystemDefault: false,
        };
      }

      let newFormatToRegister: RegulatoryFormat | undefined;
      let existingFormatIdToLink: string | undefined;

      if (duplicateCheck.hasExactDuplicate) {
        existingFormatIdToLink = duplicateCheck.duplicates[0]?.format.id;
      } else if (confirmRegisterFormat && (metaFormatName.trim() || metaFormatCode.trim())) {
        const fam = interpretation.suggestedOutputConfig.recommendedFamily;
        const formatId = `FMT-AI-${Date.now().toString(36).toUpperCase()}`;
        newFormatToRegister = {
          id: formatId,
          code: metaFormatCode.trim(),
          internalCode: `INT-${(metaFormatCode.trim() || formatId).replace(/[^A-Za-z0-9_-]/g, '').toUpperCase()}`,
          name: metaFormatName.trim() || previewApplied.draft.name,
          jurisdiction: metaCountry,
          country: metaCountry,
          regulator: metaRegulator.trim() || previewApplied.matchedRegulatorName,
          obligation:
            interpretation.detectedDocumentMeta.normativeReference ||
            interpretation.detectedDocumentMeta.documentTitle ||
            'Obligación incorporada desde anexo normativo',
          periodicity: metaPeriodicity || 'Mensual',
          reportingModality: metaModality,
          normativeVersion: metaDocVersion || 'v1.0',
          daqueProfileId: '',
          enabledTransmissionTypes: ['TX-ORDINARIO', 'TX-CORRECCION'],
          description: interpretation.summary,
          applicableEntityTypes: parsedEntities,
          classificationStatus:
            parsedEntities.length > 0
              ? 'Clasificado y validado'
              : 'Pendiente de clasificación',
          lifecycleStatus: 'Borrador',
          normativeAvailability: 'Vigente',
          specificationValidity: {
            validFrom: metaPubDate || today,
            validTo: '2028-12-31',
            versionLabel: metaDocVersion || 'v1.0',
          },
          technicalReadinessStatus:
            interpretation.uninterpretedItems.length === 0
              ? 'Especificación técnica completa'
              : 'Especificación parcial',
          supportedFamilies: [fam],
          documentedRequirements: [
            `Documento soporte: ${normativeSourceDoc.title} (${normativeSourceDoc.id})`,
            ...(previewApplied.draft.deliveryConditionsNote
              ? [previewApplied.draft.deliveryConditionsNote]
              : []),
          ],
          provenanceKind: 'Aportado por el cliente',
          provenanceRef: `${normativeSourceDoc.id} · ${interpretation.sourceFileName}`,
          consultationDate: today,
          verificationLevel: 'Aportado por el cliente',
          supportDocument: {
            fileName: interpretation.sourceFileName,
            uploadedAt: today,
            summary: interpretation.summary,
          },
          versionHistory: [
            {
              versionLabel: metaDocVersion || 'v1.0',
              validFrom: metaPubDate || today,
              validTo: '2028-12-31',
              periodicity: metaPeriodicity || 'Mensual',
              applicableEntityTypes: parsedEntities,
              supportedFamilies: [fam],
              changedAt: today,
              changedBy: responsibleUser,
              changeKind: 'Creación inicial',
              changeSummary: `Formato incorporado desde anexo "${interpretation.sourceFileName}" previa revisión humana.`,
            },
          ],
        };
      }

      onConfirmScenarioANewNorm({
        interpretation,
        applied: previewApplied,
        normativeSourceDoc,
        newOrganismToRegister,
        newFormatToRegister,
        existingFormatIdToLink,
      });
      return;
    }

    if (onApplyInterpretation) {
      onApplyInterpretation(interpretation, previewApplied);
    }
  };

  const handleConfirmScenarioB = () => {
    if (
      !interpretation ||
      !normativeSourceDoc ||
      !targetExistingOutput ||
      !comparisonReport ||
      !onConfirmScenarioBUpdateRevision
    ) {
      return;
    }
    if (acceptedDiffIds.length === 0) {
      setErrorMsg('Seleccione al menos una diferencia para aplicar en la nueva revisión.');
      return;
    }

    let formatToVersionUpdate:
      | ScenarioBUpdateRevisionConfirmPayload['formatToVersionUpdate']
      | undefined;

    if (confirmVersionUpdateFormat && selectedTargetFormatId) {
      const existingFmt = regulatoryFormats.find((f) => f.id === selectedTargetFormatId);
      if (existingFmt) {
        const parsedEntities = metaEntityTypesText
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        formatToVersionUpdate = {
          existingFormat: existingFmt,
          updatedFormat: {
            ...existingFmt,
            normativeVersion: metaDocVersion || existingFmt.normativeVersion,
            periodicity: metaPeriodicity || existingFmt.periodicity,
            applicableEntityTypes:
              parsedEntities.length > 0
                ? parsedEntities
                : existingFmt.applicableEntityTypes,
            provenanceRef: `${normativeSourceDoc.id} · ${interpretation.sourceFileName}`,
            supportDocument: {
              fileName: interpretation.sourceFileName,
              uploadedAt: new Date().toISOString().slice(0, 10),
              summary: interpretation.summary,
            },
          },
          changeSummary: `Actualización normativa ${metaDocVersion || ''} desde "${interpretation.sourceFileName}" (${acceptedDiffIds.length} cambio(s) aceptados en borrador).`,
        };
      }
    }

    onConfirmScenarioBUpdateRevision({
      interpretation,
      normativeSourceDoc,
      targetOutput: targetExistingOutput,
      comparison: comparisonReport,
      acceptedDiffIds,
      fieldOverrides,
      validationOverrides,
      formatToVersionUpdate,
    });
  };

  const renderFileKindIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      return <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />;
    }
    if (
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp')
    ) {
      return <ImageIcon className="w-4 h-4 text-sky-700 shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-[#1E4E8C] shrink-0" />;
  };

  const lastExternalTriggerRef = useRef<number>(externalAnalyzeTrigger || 0);
  useEffect(() => {
    if (
      typeof externalAnalyzeTrigger === 'number' &&
      externalAnalyzeTrigger > 0 &&
      externalAnalyzeTrigger !== lastExternalTriggerRef.current
    ) {
      lastExternalTriggerRef.current = externalAnalyzeTrigger;
      if (!isAnalyzing && !uploadStats.isUploading && packageValidation.ok) {
        void handleAnalyzeWithTotalia(false);
      }
    }
  }, [externalAnalyzeTrigger]);

  const delivery = interpretation?.deliveryRequirements;

  return (
    <div className="tr-animate-enter border border-slate-200/90 rounded-xl bg-white overflow-hidden shadow-sm">
      {/* Header with exact Application Logo for TOTALiA® */}
      <div className="px-5 py-3 bg-[#0F1F38] text-white flex items-center justify-between gap-3 border-b border-slate-800/80">
        <TotaliaBrandLockup
          title={
            compact
              ? 'Interpretación normativa con TOTALiA®'
              : 'Importación e interpretación de anexo normativo con TOTALiA®'
          }
          subtitle={
            compact
              ? 'Cargue los documentos del ente de control o especificaciones escritas para conciliar formato y estructura'
              : 'Incorporación de nuevas normatividades (Escenario A) y actualización comparada de existentes (Escenario B)'
          }
          darkBg
          logoClassName="w-7 h-7 object-contain"
        />
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar importador de anexo normativo"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isAnalyzing && (
        <div className="h-1.5 w-full tr-shimmer-bar" aria-hidden="true" />
      )}

      <div
        ref={inputPackageRef}
        className={compact ? 'p-4 space-y-4 text-xs' : 'p-5 space-y-4 text-xs'}
      >
        {/* Multi-Document Package Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleAddFiles(e.dataTransfer.files);
          }}
          className={`border-2 border-dashed rounded-xl p-4 sm:p-5 text-center transition-all duration-200 ${
            isDragging
              ? 'border-[#1E4E8C] bg-blue-50/80 shadow-sm'
              : 'border-slate-300 bg-gradient-to-b from-slate-50/50 to-slate-100/50 hover:border-[#1E4E8C]/60 hover:bg-blue-50/20'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_ANNEX_INPUT_ATTR}
            aria-label="Seleccionar documentos para análisis con TOTALiA"
            onChange={(e) => {
              handleAddFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center text-[#1E4E8C]">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-slate-900 text-xs sm:text-[13px]">
                Paquete de documentos para TOTALiA® (hasta {MAX_PACKAGE_DOCUMENTS} archivos)
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 max-w-2xl mx-auto">
                Cargue uno o varios documentos complementarios: <strong>anexo normativo oficial</strong>, <strong>documento técnico / diccionario de campos</strong>, <strong>análisis de regulación interno</strong>, <strong>circular</strong> o <strong>archivo de ejemplo</strong>.
              </p>
              <p className="text-[10px] text-slate-500 mt-1">
                Formatos admitidos: PDF, Word (.docx/.doc), Excel (.xlsx/.xls), texto técnico (.csv, .txt, .xml, .xsd, .json, .md) e imágenes (.png, .jpg, .webp) · Máx. 15 MB por archivo
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={attachedDocs.length >= MAX_PACKAGE_DOCUMENTS}
              className="mt-1 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#1E4E8C] disabled:opacity-50 text-slate-800 hover:text-[#1E4E8C] font-semibold shadow-2xs transition-all cursor-pointer inline-flex items-center gap-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>
                {attachedDocs.length === 0
                  ? 'Seleccionar documentos'
                  : `Agregar más documentos (${attachedDocs.length}/${MAX_PACKAGE_DOCUMENTS})`}
              </span>
            </button>
          </div>
        </div>

        {/* Upload Progress Bar + Attached Documents List with Per-File Upload Status & Role Selector */}
        {attachedDocs.length > 0 && (
          <div className="space-y-2.5">
            <TotaliaUploadProgressBar
              overallPercent={uploadStats.overallPercent}
              uploadingCount={uploadStats.uploadingCount}
              readyCount={uploadStats.readyCount}
              totalCount={attachedDocs.length}
              activeFileName={uploadStats.activeFileName}
            />

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-800">
                  Documentos cargados ({attachedDocs.length}/{MAX_PACKAGE_DOCUMENTS}) ·{' '}
                  <span className="font-mono font-normal text-slate-500 tabular-nums">
                    {packageValidation.totalBytes >= 1024 * 1024
                      ? `${(packageValidation.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                      : `${Math.max(1, Math.round(packageValidation.totalBytes / 1024))} KB`}{' '}
                    total
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleClearPackage}
                  disabled={isAnalyzing}
                  className="text-slate-500 hover:text-rose-700 disabled:opacity-50 font-semibold cursor-pointer"
                >
                  Quitar todos
                </button>
              </div>

              <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto">
                {attachedDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {renderFileKindIcon(doc.file.name)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-slate-900 truncate">
                            {doc.file.name}
                          </span>
                          {doc.uploadStatus === 'ready' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 shrink-0">
                              <CheckCircle2 className="w-3 h-3" />
                              Listo
                            </span>
                          )}
                          {doc.uploadStatus === 'uploading' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-[#1E4E8C] tabular-nums shrink-0">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              {doc.uploadProgress}%
                            </span>
                          )}
                          {doc.uploadStatus === 'error' && (
                            <button
                              type="button"
                              onClick={() => void startDocumentUpload(doc.id, doc.file, doc.role)}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 hover:underline shrink-0 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Reintentar carga
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {Math.max(1, Math.round(doc.file.size / 1024))} KB
                          </span>
                          {doc.uploadStatus === 'uploading' && (
                            <div className="w-28 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-[#1E4E8C] rounded-full transition-all duration-200"
                                style={{ width: `${Math.max(8, doc.uploadProgress)}%` }}
                              />
                            </div>
                          )}
                          {doc.uploadStatus === 'error' && doc.uploadError && (
                            <span className="text-[10px] text-rose-700 truncate">
                              {doc.uploadError}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="sr-only" htmlFor={`doc-role-${doc.id}`}>
                        Tipo de insumo para {doc.file.name}
                      </label>
                      <select
                        id={`doc-role-${doc.id}`}
                        aria-label={`Rol del documento ${doc.file.name}`}
                        value={doc.role}
                        disabled={isAnalyzing}
                        onChange={(e) =>
                          handleUpdateDocRole(
                            doc.id,
                            e.target.value as AnnexPackageDocumentRole
                          )
                        }
                        className="border border-slate-300 rounded-md px-2 py-1 bg-white text-slate-800 text-[11px] font-medium focus:outline-none focus:border-[#1E4E8C] disabled:opacity-60"
                      >
                        {ANNEX_PACKAGE_DOCUMENT_ROLES.map((roleOption) => (
                          <option key={roleOption} value={roleOption}>
                            {roleOption}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        aria-label={`Quitar documento ${doc.file.name}`}
                        disabled={isAnalyzing}
                        onClick={() => handleRemoveDoc(doc.id)}
                        className="px-2 py-1 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-50 font-semibold transition-colors cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Always-Visible Written Specifications & Clarifications */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label
                htmlFor="annex-user-notes"
                className="text-[11px] font-semibold text-slate-800"
              >
                Datos escritos, contexto regulatorio y aclaraciones técnicas{' '}
                <span className="font-normal text-slate-500">
                  ({attachedDocs.length > 0 ? 'opcional, recomendado para mayor precisión' : `o escriba al menos ${MIN_WRITTEN_ONLY_CHARS} caracteres si no adjunta archivos`})
                </span>
              </label>
              {userNotes.trim().length > 0 && (
                <span className="text-[10px] font-mono text-slate-500">
                  {userNotes.trim().length} caracteres
                </span>
              )}
            </div>
            <textarea
              ref={notesTextareaRef}
              id="annex-user-notes"
              rows={3}
              value={userNotes}
              onChange={(e) => setUserNotes(e.target.value)}
              placeholder="Ej. Reporte mensual para SFC Colombia (Formato 240). Usar separador punto y coma (;), codificación UTF-8 con encabezado. Tomar la hoja 'Estructura Detalle' del Excel y las validaciones del análisis regulatorio adjunto. Si no cuenta con archivo aún, puede pegar aquí la lista de columnas, tipos y reglas esperadas."
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E4E8C] focus:ring-2 focus:ring-[#1E4E8C]/15 transition-all resize-y"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              TOTALiA® integrará de forma coherente todos los documentos cargados junto con sus notas escritas, sugerirá el formato más adecuado y le indicará exactamente qué encontró y qué información falta si los insumos están incompletos.
            </p>
          </div>

          {packageValidation.warnings.length > 0 && (
            <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50/70 text-[11px] text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
              <span>{packageValidation.warnings[0]}</span>
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-slate-600">
              {attachedDocs.length > 0 || userNotes.trim().length > 0 ? (
                <span>
                  Paquete actual:{' '}
                  <strong className="text-slate-900">
                    {attachedDocs.length} documento(s)
                  </strong>
                  {userNotes.trim().length > 0
                    ? ' + datos escritos'
                    : ''}
                </span>
              ) : (
                <span>
                  Adjunte uno o varios documentos o redacte las especificaciones técnicas arriba.
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {isAnalyzing && (
                <button
                  type="button"
                  onClick={handleCancelAnalysis}
                  className="px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar interpretación</span>
                </button>
              )}

              {packageValidation.canRunScenarioABComparison && (
                <button
                  type="button"
                  disabled={isAnalyzing || uploadStats.isUploading || !packageValidation.ok}
                  onClick={() => handleAnalyzeWithTotalia(true)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#1E4E8C] disabled:opacity-50 text-slate-800 hover:text-[#1E4E8C] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDiff className="w-3.5 h-3.5" />
                  <span>Comparar Oficial vs. Análisis interno (A vs. B)</span>
                </button>
              )}

              <button
                type="button"
                disabled={isAnalyzing || uploadStats.isUploading || !packageValidation.ok}
                onClick={() => handleAnalyzeWithTotalia(false)}
                className="px-4 py-2 rounded-lg bg-[#1E4E8C] hover:bg-[#163A69] disabled:bg-slate-300 disabled:text-slate-500 text-white font-semibold shadow-xs transition-all duration-150 active:scale-[0.98] flex items-center gap-2 cursor-pointer"
              >
                {uploadStats.isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Subiendo documentos ({uploadStats.overallPercent}%)...</span>
                  </>
                ) : isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analizando ({analysisProgress.percent}%)...</span>
                  </>
                ) : interpretation ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Re-analizar paquete con TOTALiA®</span>
                  </>
                ) : (
                  <>
                    <FileCheck2 className="w-4 h-4" />
                    <span>Analizar insumos con TOTALiA®</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Live Advancing Analysis Status Bar */}
        {isAnalyzing && (
          <TotaliaAnalysisProgressBar
            percent={analysisProgress.percent}
            phase={analysisProgress.phase}
            label={analysisProgress.label}
            detail={analysisProgress.detail}
            elapsedSeconds={analysisElapsedSec}
            attempt={analysisProgress.attempt}
            maxAttempts={analysisProgress.maxAttempts}
            modelLabel={analysisProgress.modelLabel}
            onCancel={handleCancelAnalysis}
          />
        )}

        {/* Error Display with Direct Retry */}
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-lg border border-rose-300 bg-rose-50 text-rose-900 flex flex-wrap items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">No se pudo completar la operación</div>
                <p className="text-[11px] mt-0.5">{errorMsg}</p>
              </div>
            </div>
            {packageValidation.ok && !isAnalyzing && (
              <button
                type="button"
                onClick={() => void handleAnalyzeWithTotalia(lastAnalyzeModeWasAB)}
                className="px-3 py-1.5 rounded-md border border-rose-300 bg-white hover:bg-rose-100 text-rose-800 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reintentar análisis</span>
              </button>
            )}
          </div>
        )}

        {/* Interpretation Results & Granular Human Confirmation Workflow */}
        {interpretation && previewApplied && normativeSourceDoc && (
          <div className="space-y-4 pt-2 border-t border-slate-200">
            {/* Summary + Registered Evidence Doc Preview */}
            <div className="p-3.5 rounded-md border border-blue-200 bg-blue-50/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#0F1F38]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Interpretación lista para revisión humana</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono text-slate-600">
                    {normativeSourceDoc.id} · Confianza: <strong className="text-slate-900">{interpretation.confidenceLevel}</strong>
                  </span>
                  <ProcessedStructureExportMenu
                    label="Exportar estructura"
                    exportInput={{
                      outputName: previewApplied.draft.name,
                      outputCode: previewApplied.draft.code,
                      family:
                        outputTypes.find((t) => t.id === previewApplied.matchedOutputTypeId)
                          ?.family || interpretation.suggestedOutputConfig.recommendedFamily,
                      jurisdiction: previewApplied.matchedCountry,
                      regulator: previewApplied.matchedRegulatorName,
                      fileNamePattern: previewApplied.draft.composition.fileNamePattern,
                      formatSettings: extractFormatSettingsFromDraft(
                        previewApplied.draft,
                        outputTypes.find((t) => t.id === previewApplied.matchedOutputTypeId) ||
                          outputTypes[0]
                      ),
                      fields: previewApplied.draft.fields,
                      sections: previewApplied.draft.sections,
                      validationRules: previewApplied.draft.validationRules,
                      interpretation,
                    }}
                  />
                </div>
              </div>
              <p className="text-slate-700 leading-relaxed">{interpretation.summary}</p>
              {((interpretation.additionalSources &&
                interpretation.additionalSources.length > 0) ||
                interpretation.writtenContextProvided) && (
                <div className="pt-1.5 border-t border-blue-200/70 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                  <span className="font-semibold text-slate-700">Fuentes integradas:</span>
                  {interpretation.additionalSources?.map((src, idx) => (
                    <span
                      key={`${src.fileName}-${idx}`}
                      className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700"
                    >
                      {src.fileName} ({src.role})
                    </span>
                  ))}
                  {interpretation.writtenContextProvided && (
                    <span className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700">
                      Datos escritos del usuario
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Sufficiency & Coherence Diagnostic: Qué encontró vs. Qué falta */}
            <TotaliaSufficiencyCard
              interpretation={interpretation}
              onAddMoreInputs={handleFocusPackageInputs}
            />

            {/* Explicit Scenario Switcher (Escenario A vs Escenario B) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setScenarioMode('new');
                  if (activeTab === 'diffs') setActiveTab('fields');
                }}
                className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                  scenarioMode === 'new'
                    ? 'border-[#1E4E8C] bg-blue-50/70 ring-1 ring-[#1E4E8C]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#1E4E8C]" />
                    Escenario A · Nueva normatividad
                  </span>
                  {scenarioMode === 'new' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1E4E8C] text-white">
                      Activo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Incorpora una obligación o formato nuevo: revisa metadatos, registra organismo (si no existe), registra formato y crea salida en <strong>Borrador</strong>.
                </p>
              </button>

              <button
                type="button"
                disabled={!supportsScenarioB}
                onClick={() => {
                  setScenarioMode('update');
                  setActiveTab('diffs');
                }}
                className={`p-3 rounded-md border text-left transition-colors ${
                  !supportsScenarioB
                    ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                    : scenarioMode === 'update'
                    ? 'border-[#1E4E8C] bg-blue-50/70 ring-1 ring-[#1E4E8C] cursor-pointer'
                    : 'border-slate-200 bg-white hover:bg-slate-50 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-[#1E4E8C]" />
                    Escenario B · Actualización de norma existente
                  </span>
                  {scenarioMode === 'update' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1E4E8C] text-white">
                      Activo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Compara antes vs. después contra una salida vigente y genera una <strong>nueva revisión en Borrador</strong> sin alterar versiones publicadas ni consumidores activos.
                </p>
              </button>
            </div>

            {/* Pre-Creation Reuse Check (Incremento 3): compare interpreted structure against existing outputs */}
            {scenarioMode === 'new' &&
              structuralSimilarityReport &&
              structuralSimilarityReport.candidates.length > 0 && (
                <SimilarOutputsRecommendationPanel
                  compact
                  maxVisible={3}
                  title="Evaluación previa a creación: salidas existentes similares detectadas"
                  subtitle="Antes de crear una nueva definición independiente, revise si conviene reutilizar una salida existente, asociarla por referencia, derivar una variante controlada o actualizarla en Escenario B."
                  report={structuralSimilarityReport}
                  onUseExisting={
                    onReuseExistingOutput
                      ? (out) => onReuseExistingOutput(out, 'use_existing', normativeSourceDoc)
                      : undefined
                  }
                  onAssociateByReference={
                    onReuseExistingOutput
                      ? (out) =>
                          onReuseExistingOutput(out, 'associate_by_reference', normativeSourceDoc)
                      : undefined
                  }
                  onDeriveVariant={
                    onReuseExistingOutput
                      ? (out) => onReuseExistingOutput(out, 'derive_variant', normativeSourceDoc)
                      : undefined
                  }
                  onCreateRevision={
                    supportsScenarioB
                      ? (out) => {
                          setSelectedTargetOutputId(out.id);
                          setScenarioMode('update');
                          setActiveTab('diffs');
                        }
                      : undefined
                  }
                  onDuplicateIndependent={
                    onReuseExistingOutput
                      ? (out) =>
                          onReuseExistingOutput(out, 'duplicate_independent', normativeSourceDoc)
                      : undefined
                  }
                />
              )}

            {/* SCENARIO A: Editable Metadata, Organism Detection & Catalog Duplicate Check */}
            {scenarioMode === 'new' && (
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div className="font-bold text-slate-900">
                    Revisión y confirmación de metadatos regulatorios (Escenario A)
                  </div>
                  <span className="text-[11px] text-slate-600">
                    Coincidencias en catálogo: <strong>{previewApplied.matchedFormats.length}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px]">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      País / Jurisdicción
                    </label>
                    <select
                      aria-label="País o jurisdicción detectada"
                      value={metaCountry}
                      onChange={(e) => setMetaCountry(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                    >
                      {AMERICAS_AND_EUROPE_COUNTRIES.map((c) => (
                        <option key={c.country} value={c.country}>
                          {c.country}
                        </option>
                      ))}
                      {!AMERICAS_AND_EUROPE_COUNTRIES.some((c) => c.country === metaCountry) && (
                        <option value={metaCountry}>{metaCountry}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Organismo receptor{' '}
                      {metaRegulator.trim() && (
                        <span
                          className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            organismExistsInCatalog
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {organismExistsInCatalog ? 'En catálogo' : 'Nuevo organismo'}
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      aria-label="Organismo receptor"
                      value={metaRegulator}
                      onChange={(e) => setMetaRegulator(e.target.value)}
                      placeholder="Ej. Superintendencia Financiera de Chile (CMF)"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Sigla del organismo
                    </label>
                    <input
                      type="text"
                      aria-label="Sigla del organismo"
                      value={metaRegulatorShort}
                      onChange={(e) => setMetaRegulatorShort(e.target.value)}
                      placeholder="Ej. CMF, SFC, SBS"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Código oficial del formato
                    </label>
                    <input
                      type="text"
                      aria-label="Código oficial del formato"
                      value={metaFormatCode}
                      onChange={(e) => setMetaFormatCode(e.target.value)}
                      placeholder="Ej. F-901 / ANEXO-14"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Nombre del formato regulatorio
                    </label>
                    <input
                      type="text"
                      aria-label="Nombre del formato regulatorio"
                      value={metaFormatName}
                      onChange={(e) => setMetaFormatName(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Periodicidad y modalidad
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        aria-label="Periodicidad"
                        value={metaPeriodicity}
                        onChange={(e) => setMetaPeriodicity(e.target.value)}
                        className="w-1/2 border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                      />
                      <select
                        aria-label="Modalidad de reporte"
                        value={metaModality}
                        onChange={(e) =>
                          setMetaModality(e.target.value as 'Periódico' | 'Por evento')
                        }
                        className="w-1/2 border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                      >
                        <option value="Periódico">Periódico</option>
                        <option value="Por evento">Por evento</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Nombre de la salida (Borrador)
                    </label>
                    <input
                      type="text"
                      aria-label="Nombre de la salida en borrador"
                      value={metaOutputName}
                      onChange={(e) => setMetaOutputName(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Versión / Fecha documento normativo
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        aria-label="Versión del documento normativo"
                        value={metaDocVersion}
                        onChange={(e) => setMetaDocVersion(e.target.value)}
                        className="w-1/2 border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900 font-mono"
                      />
                      <input
                        type="date"
                        aria-label="Fecha de publicación del documento"
                        value={metaPubDate}
                        onChange={(e) => setMetaPubDate(e.target.value)}
                        className="w-1/2 border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">
                      Tipos de entidad obligados (coma)
                    </label>
                    <input
                      type="text"
                      aria-label="Tipos de entidad obligados"
                      value={metaEntityTypesText}
                      onChange={(e) => setMetaEntityTypesText(e.target.value)}
                      placeholder="Ej. Bancos comerciales, Cooperativas"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-900"
                    />
                  </div>
                </div>

                {/* Live Duplicate Detection Banner */}
                {duplicateCheck.duplicates.length > 0 && (
                  <div
                    className={`p-2.5 rounded border text-[11px] space-y-1.5 ${
                      duplicateCheck.hasExactDuplicate
                        ? 'bg-rose-50 border-rose-300 text-rose-950'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {duplicateCheck.hasExactDuplicate
                          ? 'Coincidencia exacta detectada en el catálogo regulatorio'
                          : 'Posibles formatos similares encontrados en el catálogo'}
                      </span>
                      {supportsScenarioB && (
                        <button
                          type="button"
                          onClick={() => {
                            setScenarioMode('update');
                            setActiveTab('diffs');
                            const dupFmt = duplicateCheck.duplicates[0]?.format;
                            if (dupFmt) {
                              setSelectedTargetFormatId(dupFmt.id);
                              const assoc = associations.find((a) => a.formatId === dupFmt.id);
                              if (assoc) setSelectedTargetOutputId(assoc.configuredOutputId);
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-[#1E4E8C] text-white font-semibold cursor-pointer"
                        >
                          Cambiar a Escenario B (Actualización)
                        </button>
                      )}
                    </div>
                    {duplicateCheck.duplicates.slice(0, 3).map((dup, idx) => (
                      <div key={idx} className="text-[11px]">
                        • [{dup.severity}] {dup.reason}
                      </div>
                    ))}
                  </div>
                )}

                {/* Human Confirmation Checkboxes for Catalog Registration */}
                {onConfirmScenarioANewNorm && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1 text-[11px] text-slate-800">
                    {!organismExistsInCatalog && metaRegulator.trim() && (
                      <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmRegisterOrganism}
                          onChange={(e) => setConfirmRegisterOrganism(e.target.checked)}
                        />
                        <span>
                          Registrar organismo nuevo “{metaRegulator.trim()}” ({metaCountry})
                        </span>
                      </label>
                    )}
                    {!duplicateCheck.hasExactDuplicate && (
                      <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmRegisterFormat}
                          onChange={(e) => setConfirmRegisterFormat(e.target.checked)}
                        />
                        <span>
                          Registrar formato regulatorio en catálogo (estado Borrador)
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SCENARIO B: Existing Output Target Selector + Version Impact Guardrail */}
            {scenarioMode === 'update' && supportsScenarioB && (
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Salida configurada vigente a actualizar (se creará nueva revisión en Borrador)
                    </label>
                    <select
                      aria-label="Salida vigente a actualizar"
                      value={selectedTargetOutputId}
                      onChange={(e) => setSelectedTargetOutputId(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white text-slate-900 font-medium"
                    >
                      {configuredOutputs.map((out) => (
                        <option key={out.id} value={out.id}>
                          {out.code} (v{out.version} · {out.status}) — {out.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Formato regulatorio de catálogo relacionado (opcional)
                    </label>
                    <select
                      aria-label="Formato regulatorio relacionado"
                      value={selectedTargetFormatId}
                      onChange={(e) => setSelectedTargetFormatId(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white text-slate-900"
                    >
                      <option value="">Sin actualizar ficha de catálogo regulatorio</option>
                      {regulatoryFormats.map((fmt) => (
                        <option key={fmt.id} value={fmt.id}>
                          {fmt.code || fmt.internalCode} — {fmt.name} ({fmt.regulator})
                        </option>
                      ))}
                    </select>
                    {selectedTargetFormatId && (
                      <label className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmVersionUpdateFormat}
                          onChange={(e) => setConfirmVersionUpdateFormat(e.target.checked)}
                        />
                        <span>Registrar nueva versión de especificación en la ficha del formato</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Consumer Impact Analysis */}
                {targetExistingOutput && targetImpact && (
                  <div className="p-2.5 rounded border border-amber-200 bg-amber-50/70 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>Impacto sobre consumidores vigentes:</strong>{' '}
                      {targetImpact.affectedAssociations.length} asociación(es) activa(s) apuntan a la familia de{' '}
                      <span className="font-mono font-bold">
                        {targetExistingOutput.code} v{targetExistingOutput.version}
                      </span>
                      . Al confirmar, la versión vigente permanecerá intacta y ninguna asociación cambiará automáticamente.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Granular Review Tabs */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="flex flex-wrap items-center gap-1 px-2 pt-2 bg-slate-100 border-b border-slate-200 text-[11px]">
                {scenarioMode === 'update' && comparisonReport && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('diffs')}
                    className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'diffs'
                        ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileDiff className="w-3.5 h-3.5" />
                    <span>
                      Diferencias Antes/Después ({acceptedDiffIds.length}/
                      {comparisonReport.diffs.length})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('fields')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'fields'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    Campos ({acceptedFieldIndices.length}/{interpretation.suggestedFields.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('validations')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'validations'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    Validaciones ({acceptedValidationIndices.length}/
                    {interpretation.suggestedValidations.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('delivery')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'delivery'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>
                    Entrega y multiarchivo
                    {delivery?.isMultiFile ? ` (${delivery.packageFiles.length})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('normalized')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'normalized'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>
                    Estructura normalizada ({previewApplied.draft.fields.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('samples')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'samples'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Muestra determinista</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('comparison_ab')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'comparison_ab'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileDiff className="w-3.5 h-3.5" />
                  <span>
                    Comparación A vs. B
                    {documentComparisonReport
                      ? ` (${documentComparisonReport.summaryCounts.contradictions} contr.)`
                      : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('uninterpreted')}
                  className={`px-3 py-1.5 rounded-t font-semibold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'uninterpreted'
                      ? 'bg-white text-[#1E4E8C] border-t border-x border-slate-200 -mb-px'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Pendientes ({interpretation.uninterpretedItems.length})</span>
                </button>
              </div>

              {/* TAB: DIFFS (Scenario B Before vs After) */}
              {activeTab === 'diffs' && scenarioMode === 'update' && comparisonReport && (
                <div className="p-3 space-y-2.5 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-700">
                      <span>+{comparisonReport.summaryCounts.fieldsAdded} campos</span>
                      <span>· ~{comparisonReport.summaryCounts.fieldsModified} modificados</span>
                      <span>· -{comparisonReport.summaryCounts.fieldsRemoved} eliminados</span>
                      <span>· {comparisonReport.summaryCounts.structureChanges} estructura</span>
                      <span>· +{comparisonReport.summaryCounts.validationsAdded} validaciones</span>
                      <span>· {comparisonReport.summaryCounts.deliveryChanges} entrega</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAcceptedDiffIds(comparisonReport.diffs.map((d) => d.id))
                        }
                        className="text-[#1E4E8C] font-semibold hover:underline cursor-pointer"
                      >
                        Aceptar todo
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setAcceptedDiffIds([])}
                        className="text-slate-600 font-semibold hover:underline cursor-pointer"
                      >
                        Desmarcar todo
                      </button>
                    </div>
                  </div>

                  {comparisonReport.diffs.length === 0 ? (
                    <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px]">
                      No se detectaron diferencias entre el anexo cargado y la salida vigente{' '}
                      <span className="font-mono font-bold">
                        {comparisonReport.targetOutputCode} v{comparisonReport.targetOutputVersion}
                      </span>
                      .
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                      {comparisonReport.diffs.map((diff) => {
                        const checked = acceptedDiffIds.includes(diff.id);
                        return (
                          <div
                            key={diff.id}
                            className={`p-2.5 rounded border text-[11px] transition-colors ${
                              checked
                                ? 'border-blue-200 bg-blue-50/35'
                                : 'border-slate-200 bg-slate-50/60 opacity-75'
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                aria-label={`Aceptar cambio ${diff.title}`}
                                checked={checked}
                                onChange={() => toggleDiffAccepted(diff.id)}
                                className="mt-0.5 cursor-pointer"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-bold text-[10px]">
                                    {diff.categoryLabel}
                                  </span>
                                  <EvidenceBadge level={diff.evidenceLevel} />
                                  <span className="font-bold text-slate-900">{diff.title}</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                                  <div className="px-2 py-1 rounded bg-white border border-slate-200">
                                    <span className="text-[10px] font-bold uppercase text-slate-500">
                                      Antes:{' '}
                                    </span>
                                    <span className="text-slate-700">{diff.beforeValue}</span>
                                  </div>
                                  <div className="px-2 py-1 rounded bg-emerald-50/70 border border-emerald-200">
                                    <span className="text-[10px] font-bold uppercase text-emerald-800 inline-flex items-center gap-0.5">
                                      <ArrowRight className="w-2.5 h-2.5" /> Después:{' '}
                                    </span>
                                    <span className="text-slate-900 font-medium">
                                      {diff.afterValue}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-[10px] text-slate-600">
                                  <strong>Evidencia ({diff.documentLocation}):</strong>{' '}
                                  {diff.evidenceNote}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: FIELDS (Granular Accept/Reject + Inline Editing + Evidence) */}
              {activeTab === 'fields' && (
                <div className="bg-white">
                  <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
                    <span className="text-slate-700 font-medium">
                      Revise, edite o desmarque cualquier campo antes de aplicar
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAcceptedFieldIndices(
                            interpretation.suggestedFields.map((_, idx) => idx)
                          )
                        }
                        className="text-[#1E4E8C] font-semibold hover:underline cursor-pointer"
                      >
                        Aceptar todos
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setAcceptedFieldIndices([])}
                        className="text-slate-600 font-semibold hover:underline cursor-pointer"
                      >
                        Ninguno
                      </button>
                    </div>
                  </div>
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="py-1.5 px-2 font-semibold">Inc.</th>
                          <th className="py-1.5 px-2 font-semibold">Campo / Técnico</th>
                          <th className="py-1.5 px-2 font-semibold">Tipo</th>
                          <th className="py-1.5 px-2 font-semibold">Long.</th>
                          <th className="py-1.5 px-2 font-semibold">Oblig.</th>
                          <th className="py-1.5 px-2 font-semibold">Evidencia y ubicación</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {interpretation.suggestedFields.map((pf, idx) => {
                          const checked = acceptedFieldIndices.includes(idx);
                          const ov = fieldOverrides[idx] || {};
                          const evLevel = inferEvidenceLevel(pf.evidenceLevel, pf.evidenceNote);
                          return (
                            <tr
                              key={`${pf.technicalName}-${idx}`}
                              className={checked ? '' : 'opacity-50 bg-slate-50'}
                            >
                              <td className="py-1.5 px-2">
                                <input
                                  type="checkbox"
                                  aria-label={`Aceptar campo ${pf.technicalName}`}
                                  checked={checked}
                                  onChange={() => toggleFieldAccepted(idx)}
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  aria-label={`Etiqueta campo ${pf.technicalName}`}
                                  value={ov.label ?? pf.label}
                                  onChange={(e) =>
                                    setFieldOverrides((prev) => ({
                                      ...prev,
                                      [idx]: { ...prev[idx], label: e.target.value },
                                    }))
                                  }
                                  className="w-full border border-slate-200 rounded px-1.5 py-0.5 font-semibold text-slate-900 bg-white"
                                />
                                <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                                  {pf.technicalName} · {pf.recordSection}
                                </div>
                              </td>
                              <td className="py-1.5 px-2">
                                <select
                                  aria-label={`Tipo de dato ${pf.technicalName}`}
                                  value={ov.dataType ?? pf.dataType}
                                  onChange={(e) =>
                                    setFieldOverrides((prev) => ({
                                      ...prev,
                                      [idx]: {
                                        ...prev[idx],
                                        dataType: e.target
                                          .value as NormativeFieldOverride['dataType'],
                                      },
                                    }))
                                  }
                                  className="border border-slate-200 rounded px-1 py-0.5 bg-white text-slate-800"
                                >
                                  <option value="Texto">Texto</option>
                                  <option value="Entero">Entero</option>
                                  <option value="Decimal">Decimal</option>
                                  <option value="Fecha">Fecha</option>
                                  <option value="Booleano">Booleano</option>
                                  <option value="Catálogo">Catálogo</option>
                                  <option value="Registro / Grupo">Registro / Grupo</option>
                                </select>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min={1}
                                  aria-label={`Longitud ${pf.technicalName}`}
                                  value={ov.length ?? pf.length}
                                  onChange={(e) =>
                                    setFieldOverrides((prev) => ({
                                      ...prev,
                                      [idx]: {
                                        ...prev[idx],
                                        length: Math.max(1, Number(e.target.value) || 1),
                                      },
                                    }))
                                  }
                                  className="w-14 border border-slate-200 rounded px-1 py-0.5 font-mono text-right bg-white"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="checkbox"
                                  aria-label={`Obligatorio ${pf.technicalName}`}
                                  checked={ov.required ?? pf.required}
                                  onChange={(e) =>
                                    setFieldOverrides((prev) => ({
                                      ...prev,
                                      [idx]: { ...prev[idx], required: e.target.checked },
                                    }))
                                  }
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="py-1.5 px-2 max-w-xs">
                                <div className="flex items-center gap-1.5">
                                  <EvidenceBadge level={evLevel} />
                                  {pf.documentLocation && (
                                    <span className="font-mono text-[10px] text-slate-600 truncate">
                                      {pf.documentLocation}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-600 mt-0.5 line-clamp-2">
                                  {pf.evidenceNote}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB: VALIDATIONS (Granular Accept/Reject + Inline Editing + Evidence) */}
              {activeTab === 'validations' && (
                <div className="bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-700 font-medium">
                      Reglas de validación propuestas con sustento normativo
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAcceptedValidationIndices(
                            interpretation.suggestedValidations.map((_, idx) => idx)
                          )
                        }
                        className="text-[#1E4E8C] font-semibold hover:underline cursor-pointer"
                      >
                        Aceptar todas
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setAcceptedValidationIndices([])}
                        className="text-slate-600 font-semibold hover:underline cursor-pointer"
                      >
                        Ninguna
                      </button>
                    </div>
                  </div>
                  {interpretation.suggestedValidations.length === 0 ? (
                    <div className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-600 text-[11px]">
                      El anexo no documentó reglas de validación explícitas adicionales.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                      {interpretation.suggestedValidations.map((val, idx) => {
                        const checked = acceptedValidationIndices.includes(idx);
                        const ov = validationOverrides[idx] || {};
                        const evLevel = inferEvidenceLevel(val.evidenceLevel, val.evidenceNote);
                        return (
                          <div
                            key={`${val.name}-${idx}`}
                            className={`p-2.5 rounded border text-[11px] space-y-1.5 ${
                              checked
                                ? 'border-slate-200 bg-white'
                                : 'border-slate-200 bg-slate-50 opacity-55'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  aria-label={`Aceptar validación ${val.name}`}
                                  checked={checked}
                                  onChange={() => toggleValidationAccepted(idx)}
                                  className="cursor-pointer"
                                />
                                <input
                                  type="text"
                                  aria-label={`Nombre validación ${idx + 1}`}
                                  value={ov.name ?? val.name}
                                  onChange={(e) =>
                                    setValidationOverrides((prev) => ({
                                      ...prev,
                                      [idx]: { ...prev[idx], name: e.target.value },
                                    }))
                                  }
                                  className="font-semibold text-slate-900 border border-slate-200 rounded px-1.5 py-0.5 flex-1 min-w-[160px]"
                                />
                                <EvidenceBadge level={evLevel} />
                              </div>
                              <select
                                aria-label={`Severidad validación ${idx + 1}`}
                                value={ov.severity ?? val.severity}
                                onChange={(e) =>
                                  setValidationOverrides((prev) => ({
                                    ...prev,
                                    [idx]: {
                                      ...prev[idx],
                                      severity: e.target.value as 'Bloqueante' | 'Advertencia',
                                    },
                                  }))
                                }
                                className="border border-slate-200 rounded px-1.5 py-0.5 bg-white font-semibold"
                              >
                                <option value="Bloqueante">Bloqueante</option>
                                <option value="Advertencia">Advertencia</option>
                              </select>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                                Campo: {val.targetFieldTechnicalName || '*'}
                              </span>
                              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                                Condición: {ov.conditionExpression ?? val.conditionExpression}
                              </span>
                              {val.documentLocation && (
                                <span className="font-mono text-[#1E4E8C]">
                                  Ubicación: {val.documentLocation}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-600">
                              <strong>Sustento:</strong> {val.evidenceNote}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: DELIVERY & MULTI-FILE */}
              {activeTab === 'delivery' && (
                <div className="bg-white p-3 space-y-3 text-[11px]">
                  {!delivery ? (
                    <div className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-600">
                      El anexo no incluye metadatos de empaquetado, multiarchivo, firma o cifrado estructurados.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applyDeliveryRequirements}
                            onChange={(e) => setApplyDeliveryRequirements(e.target.checked)}
                          />
                          <span>
                            Aplicar condiciones declarativas de entrega y multiarchivo en el Borrador
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <EvidenceBadge
                            level={inferEvidenceLevel(
                              delivery.evidenceLevel,
                              delivery.evidenceNote
                            )}
                          />
                          {delivery.documentLocation && (
                            <span className="font-mono text-[10px] text-slate-600">
                              {delivery.documentLocation}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="p-2 rounded border border-slate-200 bg-slate-50">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            Empaquetado y tamaño máx.
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5">
                            {delivery.packaging}
                            {delivery.maxPackageSizeMb && delivery.maxPackageSizeMb > 0
                              ? ` · Máx. ${delivery.maxPackageSizeMb} MB`
                              : ''}
                          </div>
                        </div>

                        <div className="p-2 rounded border border-slate-200 bg-slate-50">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            Firma digital y cifrado
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5">
                            Firma:{' '}
                            {delivery.digitalSignatureRequired
                              ? delivery.digitalSignatureStandard || 'Requerida'
                              : 'No documentada'}
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            Cifrado:{' '}
                            {delivery.encryptionRequired
                              ? delivery.encryptionDetail ||
                                delivery.encryptionPolicy ||
                                'Requerido'
                              : delivery.encryptionPolicy || 'TLS de canal'}
                          </div>
                        </div>

                        <div className="p-2 rounded border border-slate-200 bg-slate-50">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            Canal y nombrado
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5">
                            {delivery.transmissionChannel || 'Canal no especificado'}
                          </div>
                          {delivery.namingConventionNotes && (
                            <div className="text-slate-600 mt-0.5 truncate">
                              {delivery.namingConventionNotes}
                            </div>
                          )}
                        </div>
                      </div>

                      {delivery.isMultiFile && delivery.packageFiles.length > 0 && (
                        <div className="border border-slate-200 rounded overflow-hidden">
                          <div className="px-2.5 py-1.5 bg-slate-100 font-bold text-slate-800">
                            Archivos del paquete multiarchivo ({delivery.packageFiles.length})
                          </div>
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <tr>
                                <th className="py-1.5 px-2">Rol</th>
                                <th className="py-1.5 px-2">Cardinalidad</th>
                                <th className="py-1.5 px-2">Patrón de nombre</th>
                                <th className="py-1.5 px-2">Descripción / Sustento</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {delivery.packageFiles.map((pf, idx) => (
                                <tr key={idx}>
                                  <td className="py-1.5 px-2 font-bold text-[#1E4E8C]">
                                    {pf.role}
                                  </td>
                                  <td className="py-1.5 px-2 text-slate-700">
                                    {pf.cardinality}
                                  </td>
                                  <td className="py-1.5 px-2 font-mono text-slate-800">
                                    {pf.fileNamePattern}
                                  </td>
                                  <td className="py-1.5 px-2 text-slate-600">
                                    {pf.description}
                                    {pf.evidenceNote ? ` (${pf.evidenceNote})` : ''}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {delivery.particularRestrictions &&
                        delivery.particularRestrictions.length > 0 && (
                          <div className="p-2.5 rounded border border-blue-200 bg-blue-50/40">
                            <div className="font-bold text-slate-900 mb-1">
                              Restricciones particulares documentadas
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                              {delivery.particularRestrictions.map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </>
                  )}
                </div>
              )}

              {/* TAB: NORMALIZED STRUCTURE (Incremento 5.1) */}
              {activeTab === 'normalized' && (
                <NormalizedStructureTabView
                  draft={previewApplied.draft}
                  family={interpretation.suggestedOutputConfig.recommendedFamily}
                />
              )}

              {/* TAB: DETERMINISTIC SAMPLE RECORDS (Incremento 5.1) */}
              {activeTab === 'samples' && (
                <DeterministicSampleRecordsTabView
                  draft={previewApplied.draft}
                  family={interpretation.suggestedOutputConfig.recommendedFamily}
                />
              )}

              {/* TAB: DOCUMENT COMPARISON SCENARIO A VS. SCENARIO B (Incremento 5.1) */}
              {activeTab === 'comparison_ab' && (
                <div className="bg-white">
                  {comparisonAppliedBanner && (
                    <div className="mx-3.5 mt-3 p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-[11px] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>{comparisonAppliedBanner}</span>
                    </div>
                  )}
                  <ScenarioABDocumentComparisonTabView
                    comparison={documentComparisonReport}
                    hasComplementaryFileSelected={Boolean(internalAnalysisDoc)}
                    acceptedProposalIds={acceptedComparisonProposalIds}
                    onToggleProposal={handleToggleComparisonProposal}
                    onApplyAcceptedProposals={handleApplyAcceptedComparisonProposals}
                  />
                </div>
              )}

              {/* TAB: UNINTERPRETED / PENDING */}
              {activeTab === 'uninterpreted' && (
                <div className="bg-white p-3 space-y-2 text-[11px]">
                  {interpretation.uninterpretedItems.length === 0 ? (
                    <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                      Todos los parámetros críticos del anexo fueron leídos sin ambigüedades reportadas.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {interpretation.uninterpretedItems.map((item, idx) => (
                        <div
                          key={`${item.aspect}-${idx}`}
                          className="p-2.5 rounded bg-amber-50/50 border border-amber-200 space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{item.aspect}</span>
                            <span className="font-semibold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded text-[10px]">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-slate-700">{item.reason}</p>
                          <p className="text-slate-600 font-medium">
                            Acción recomendada: {item.recommendedAction}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Governance Guardrail + Human Confirmation CTA */}
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-600 max-w-xl">
                <strong className="text-slate-800">Confirmación humana obligatoria:</strong>{' '}
                TOTALiA® aplica únicamente los elementos aceptados en estado{' '}
                <strong>Borrador</strong>. Nunca aprueba, publica, activa ni transmite salidas automáticamente.
              </div>

              {scenarioMode === 'update' && supportsScenarioB ? (
                <button
                  type="button"
                  disabled={acceptedDiffIds.length === 0 || !targetExistingOutput}
                  onClick={handleConfirmScenarioB}
                  className="px-4 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>
                    Confirmar y crear revisión en Borrador ({acceptedDiffIds.length} cambio(s))
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmScenarioA}
                  className="px-4 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {interpretation.suggestedFields.length === 0
                      ? 'Continuar al diagnóstico (0 campos detectados)'
                      : onConfirmScenarioANewNorm
                      ? `Confirmar e incorporar ${acceptedFieldIndices.length} campo(s) en Borrador`
                      : `Aplicar ${acceptedFieldIndices.length} campo(s) interpretado(s)`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
