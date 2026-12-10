import type {
  AttachedOutputSource,
  CatalogSourceFormatEntry,
  ConfiguredOutput,
  DaqueFormatProfile,
  DataContract,
  DataContractField,
  EntityTypeDefinition,
  ExecutionFinding,
  ExecutionRun,
  FormatLifecycleStatus,
  FormatOutputAssociation,
  NormativeEquivalenceStatus,
  NormativeProtectionCheckResult,
  NormativeProtectionViolation,
  OutputType,
  ReceivingOrganismDefinition,
  RegulatoryFormat,
  ReuseAlternativeSummary,
  ReuseOperationKind,
  SimilarityLevel,
  SourceExecutionBatch,
  StructuralFieldMatchPair,
  StructuralSimilarityCandidate,
  StructuralSimilarityReport,
  StructureField,
  TechnicalCompatibilityStatus,
  TechnicalFamily,
  TransmissionType,
  VariantBaseChangeItem,
  VariantBaseCompatibilityReport,
  VariantComponentInheritanceRef,
  VariantFieldOverrideRef,
  VariantInheritanceSpec,
  VariantIntegrityCheckResult,
  VariantIntegrityIssue,
} from './types.ts';
import { AMERICAS_AND_EUROPE_COUNTRIES } from './jurisdictionsCatalog.ts';
import {
  computeCanonicalOutputFingerprint,
  formatSha256Digest,
  sha256HexFromBytes,
} from './cryptoIntegrity.ts';
import {
  buildMimeTypeWithCharset,
  encodeTextToPhysicalBytes,
  escapeXmlAttribute,
  escapeXmlText,
  findIllegalXml10Chars,
  isValidXmlName,
  sanitizeXmlName,
} from './physicalEncoding.ts';

export interface FileNameContext {
  entidad: string;
  formato: string;
  periodo: string;
  periodicidad?: string;
  version: string;
  consecutivo?: string;
}

export interface OutputReadinessMatrix {
  previewStatus: {
    state: 'Disponible' | 'Con advertencias';
    detail: string;
  };
  configValidationStatus: {
    state: 'Válida' | 'Con bloqueos' | 'Con advertencias';
    blockingCount: number;
    warningCount: number;
    detail: string;
  };
  dataValidationStatus: {
    state:
      | 'Conforme'
      | 'Bloqueada por DAQUE'
      | 'Advertencia DAQUE'
      | 'Evaluación básica (sin perfil DAQUE)'
      | 'Sin lote compatible (No conforme)';
    blockingCount: number;
    detail: string;
  };
  artifactGenerationStatus: {
    state: 'Archivo físico generado' | 'No generado (solo validación de estructura/esquema)' | 'Bloqueado por errores';
    isBinaryOrServerOnly: boolean;
    detail: string;
  };
  downloadAvailabilityStatus: {
    state: 'Disponible para descarga' | 'No disponible en esta versión' | 'Bloqueado hasta corregir errores';
    canDownload: boolean;
    detail: string;
  };
  deliveryReadinessStatus: {
    state:
      | 'Lista para entrega'
      | 'Validación superada (Sin generador binario en esta versión)'
      | 'Bloqueada en precondición DAQUE'
      | 'Bloqueada en estructura/archivo';
    detail: string;
  };
  overallBlockingCount: number;
}

const ALLOWED_FILENAME_TOKENS = [
  'entidad',
  'formato',
  'periodo',
  'fecha_corte',
  'periodicidad',
  'version',
  'consecutivo',
];

export interface PeriodMetadata {
  periodo: string;
  periodicityLabel: 'Diaria' | 'Semanal' | 'Mensual' | 'Bimestral' | 'Trimestral' | 'Semestral' | 'Anual';
  cutoffDate: string;
  cutoffIso: string;
  displayLabel: string;
}

/**
 * Returns period metadata (periodicity, nominal cutoff date, and display label) across all catalog periodicities
 * (Diaria, Semanal, Mensual, Bimestral, Trimestral, Semestral, Anual).
 * Note: This metadata describes the requested period context and NEVER alters the dates inside any data batch.
 */
export function getPeriodMetadata(periodo: string): PeriodMetadata {
  const clean = (periodo || '').trim();

  // Diaria: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return {
      periodo: clean,
      periodicityLabel: 'Diaria',
      cutoffDate: clean,
      cutoffIso: clean,
      displayLabel: `${clean} (Diaria)`,
    };
  }

  // Semanal: YYYY-Wnn
  const weekMatch = /^(\d{4})-W(\d{2})$/i.exec(clean);
  if (weekMatch) {
    const cutoff = `${weekMatch[1]}-11-29`;
    return {
      periodo: clean.toUpperCase(),
      periodicityLabel: 'Semanal',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean.toUpperCase()} (Semana ${weekMatch[2]} de ${weekMatch[1]} · Semanal)`,
    };
  }

  // Bimestral: YYYY-Bn
  const biMatch = /^(\d{4})-B([1-6])$/i.exec(clean);
  if (biMatch) {
    const year = Number(biMatch[1]);
    const endMonth = Number(biMatch[2]) * 2;
    const lastDay = new Date(year, endMonth, 0).getDate();
    const cutoff = `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      periodo: clean.toUpperCase(),
      periodicityLabel: 'Bimestral',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean.toUpperCase()} (Bimestre ${biMatch[2]} · Bimestral)`,
    };
  }

  // Trimestral: YYYY-Qn
  const qMatch = /^(\d{4})-Q([1-4])$/i.exec(clean);
  if (qMatch) {
    const year = Number(qMatch[1]);
    const endMonth = Number(qMatch[2]) * 3;
    const lastDay = new Date(year, endMonth, 0).getDate();
    const cutoff = `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      periodo: clean.toUpperCase(),
      periodicityLabel: 'Trimestral',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean.toUpperCase()} (Trimestre ${qMatch[2]} · Trimestral)`,
    };
  }

  // Semestral: YYYY-Sn
  const semMatch = /^(\d{4})-S([1-2])$/i.exec(clean);
  if (semMatch) {
    const year = Number(semMatch[1]);
    const endMonth = Number(semMatch[2]) * 6;
    const lastDay = new Date(year, endMonth, 0).getDate();
    const cutoff = `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      periodo: clean.toUpperCase(),
      periodicityLabel: 'Semestral',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean.toUpperCase()} (Semestre ${semMatch[2]} · Semestral)`,
    };
  }

  // Anual: YYYY
  if (/^\d{4}$/.test(clean)) {
    const cutoff = `${clean}-12-31`;
    return {
      periodo: clean,
      periodicityLabel: 'Anual',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean} (Anual)`,
    };
  }

  // Mensual: YYYY-MM
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(clean);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = Number(monthMatch[2]);
    const lastDay = new Date(year, month, 0).getDate();
    const cutoff = `${monthMatch[1]}-${monthMatch[2]}-${String(lastDay).padStart(2, '0')}`;
    return {
      periodo: clean,
      periodicityLabel: 'Mensual',
      cutoffDate: cutoff,
      cutoffIso: cutoff,
      displayLabel: `${clean} (Mensual · Corte ${cutoff})`,
    };
  }

  return {
    periodo: clean || '2026-11',
    periodicityLabel: 'Mensual',
    cutoffDate: '2026-11-30',
    cutoffIso: '2026-11-30',
    displayLabel: `${clean || '2026-11'}`,
  };
}

/**
 * Returns the nominal YYYY-MM-DD cutoff date for a given period string (used for {fecha_corte} filename token).
 * IMPORTANT: Never use this function to overwrite or mutate the `fecha_corte` of existing batch rows.
 */
export function getCutoffDateForPeriod(periodo: string): string {
  return getPeriodMetadata(periodo).cutoffDate;
}

/**
 * Explicit helper for creating a clearly labeled synthetic demo batch only when the user explicitly triggers
 * a demo synthetic generation action. Never invoked automatically when switching periods.
 */
export function getPeriodSyncedDemoRows(
  contract: DataContract,
  periodo: string
): Record<string, string | number | null>[] {
  const targetCutoff = getCutoffDateForPeriod(periodo);
  return contract.demoRows.map((row) => {
    if ('fecha_corte' in row && typeof row.fecha_corte === 'string') {
      return {
        ...row,
        fecha_corte: targetCutoff,
      };
    }
    return row;
  });
}

export type BatchCompatibilityStatus =
  | 'Compatible'
  | 'Lote seleccionado incompatible con entidad/periodo'
  | 'Sin lote para entidad y periodo'
  | 'Solo estructura sin lotes';

/**
 * Resolves the concrete execution batch for a given source contract, period, entity, and optional pinned batch ID.
 * CRITICAL INVARIANTS:
 * 1. NEVER mutates `fecha_corte`, amounts, or metadata of any batch row when the requested period/entity changes.
 * 2. Checks strict compatibility (`b.cutoffPeriod === periodo` and `b.entityScope === entidad` and `sourceCatalogEntryId` match).
 * 3. If a pinned batch (`selectedSourceExecutionId`) does NOT match the active period or entity, preserves it in
 *    `incompatiblePinnedBatch` for historical reference, returns `hasDataBatch: false` and `rows: []`, and reports
 *    "No hay un lote compatible para la entidad y el periodo seleccionados".
 * 4. NEVER silently falls back to `contract.demoRows` or batches from another period/entity.
 */
export function resolveSourceExecutionRows(params: {
  contract: DataContract;
  periodo: string;
  entidad?: string;
  selectedSourceExecutionId?: string;
  sourceCatalogEntryId?: string;
}): {
  rows: Record<string, string | number | null>[];
  hasDataBatch: boolean;
  resolvedBatch?: SourceExecutionBatch;
  incompatiblePinnedBatch?: SourceExecutionBatch;
  compatibleBatchesForContext: SourceExecutionBatch[];
  compatibleBatches: SourceExecutionBatch[];
  compatibilityStatus: BatchCompatibilityStatus;
  sourceExecutionSummary: string;
  diagnosticDetail: string;
  compatibilityDetail: string;
  incompatibilityReason?: string;
} {
  const { contract, periodo, entidad, selectedSourceExecutionId, sourceCatalogEntryId } = params;
  const batches = contract.executionBatches || [];
  const normalizedEntity = (entidad || '').trim().toLowerCase();

  const isBatchCompatible = (b: SourceExecutionBatch): boolean => {
    const periodOk = b.cutoffPeriod === periodo;
    const entityOk =
      !normalizedEntity || b.entityScope.trim().toLowerCase() === normalizedEntity;
    const catalogOk =
      !sourceCatalogEntryId ||
      !b.sourceCatalogEntryId ||
      b.sourceCatalogEntryId === sourceCatalogEntryId;
    return periodOk && entityOk && catalogOk;
  };

  const compatibleBatchesForContext = batches.filter(isBatchCompatible);

  // 1. Check explicitly pinned batch ID first (guarantees repeatability and never overwrites user selection)
  if (selectedSourceExecutionId) {
    const pinned = batches.find((b) => b.id === selectedSourceExecutionId);
    if (pinned) {
      if (isBatchCompatible(pinned)) {
        // Return original rows intact without mutating fecha_corte!
        const immutableRows = pinned.rows.map((row) => ({ ...row }));
        const detail = `Lote compatible seleccionado: ${pinned.executionCode} (Periodo origen: ${pinned.cutoffPeriod}, Corte lote: ${pinned.cutoffDate || getCutoffDateForPeriod(pinned.cutoffPeriod)}, Entidad: ${pinned.entityScope}).`;
        return {
          rows: immutableRows,
          hasDataBatch: immutableRows.length > 0,
          resolvedBatch: pinned,
          compatibleBatchesForContext,
          compatibleBatches: compatibleBatchesForContext,
          compatibilityStatus: 'Compatible',
          sourceExecutionSummary: `${pinned.executionCode} (${pinned.cutoffPeriod} · ${pinned.entityScope} · ${pinned.validationStatus})`,
          diagnosticDetail: detail,
          compatibilityDetail: detail,
        };
      } else {
        // Pinned batch belongs to a different period, entity, or report!
        // Preserve historical reference without mutating its rows or silently using it for the new period/entity.
        const mismatchReasons: string[] = [];
        if (pinned.cutoffPeriod !== periodo) {
          mismatchReasons.push(
            `periodo de origen del lote es ${pinned.cutoffPeriod} (corte ${pinned.cutoffDate || getCutoffDateForPeriod(pinned.cutoffPeriod)}) y el periodo solicitado es ${periodo}`
          );
        }
        if (normalizedEntity && pinned.entityScope.trim().toLowerCase() !== normalizedEntity) {
          mismatchReasons.push(
            `entidad del lote es "${pinned.entityScope}" y la entidad seleccionada es "${entidad}"`
          );
        }
        if (
          sourceCatalogEntryId &&
          pinned.sourceCatalogEntryId &&
          pinned.sourceCatalogEntryId !== sourceCatalogEntryId
        ) {
          mismatchReasons.push(
            `el lote pertenece al informe ${pinned.sourceCatalogEntryId} y no al informe activo ${sourceCatalogEntryId}`
          );
        }
        const compatHint =
          compatibleBatchesForContext.length > 0
            ? `Existen ${compatibleBatchesForContext.length} lote(s) compatible(s) disponibles para ${entidad || 'la entidad'} en ${periodo} (${compatibleBatchesForContext.map((b) => b.executionCode).join(', ')}); seleccione uno explícitamente en el Paso 3.`
            : `No existe ningún lote registrado en "${contract.code}" para la entidad "${entidad || 'actual'}" y el periodo "${periodo}".`;
        const detail = `No hay un lote compatible para la entidad y el periodo seleccionados: el lote vinculado "${pinned.executionCode}" no es compatible porque ${mismatchReasons.join(' y ')}. ${compatHint}`;

        return {
          rows: [],
          hasDataBatch: false,
          resolvedBatch: undefined,
          incompatiblePinnedBatch: pinned,
          compatibleBatchesForContext,
          compatibleBatches: compatibleBatchesForContext,
          compatibilityStatus: 'Lote seleccionado incompatible con entidad/periodo',
          sourceExecutionSummary: 'No hay un lote compatible para la entidad y el periodo seleccionados',
          diagnosticDetail: detail,
          compatibilityDetail: detail,
          incompatibilityReason: detail,
        };
      }
    }
  }

  // 2. If no batch is pinned, look for a batch strictly matching (periodo, entidad, sourceCatalogEntryId)
  if (compatibleBatchesForContext.length > 0) {
    const matched = compatibleBatchesForContext[0];
    const immutableRows = matched.rows.map((row) => ({ ...row }));
    const detail =
      compatibleBatchesForContext.length > 1
        ? `Se encontraron ${compatibleBatchesForContext.length} lotes compatibles para ${matched.entityScope} en ${periodo}. Activo: ${matched.executionCode}.`
        : `Lote compatible activo: ${matched.executionCode} (${matched.cutoffPeriod} · ${matched.entityScope}).`;
    return {
      rows: immutableRows,
      hasDataBatch: immutableRows.length > 0,
      resolvedBatch: matched,
      compatibleBatchesForContext,
      compatibleBatches: compatibleBatchesForContext,
      compatibilityStatus: 'Compatible',
      sourceExecutionSummary: `${matched.executionCode} (${matched.cutoffPeriod} · ${matched.entityScope} · ${matched.validationStatus})`,
      diagnosticDetail: detail,
      compatibilityDetail: detail,
    };
  }

  // 3. No compatible batch exists for the requested period and entity (never fall back to demoRows or another period's batch!)
  if (batches.length === 0) {
    const detail = `La fuente "${contract.code}" solo tiene estructura registrada (${contract.fields.length} campos) y 0 lotes de datos cargados.`;
    return {
      rows: [],
      hasDataBatch: false,
      resolvedBatch: undefined,
      compatibleBatchesForContext: [],
      compatibleBatches: [],
      compatibilityStatus: 'Solo estructura sin lotes',
      sourceExecutionSummary: 'No hay un lote compatible para la entidad y el periodo seleccionados',
      diagnosticDetail: detail,
      compatibilityDetail: detail,
      incompatibilityReason: detail,
    };
  }

  const detail = `No hay un lote compatible para la entidad "${entidad || 'actual'}" y el periodo "${periodo}" en la fuente "${contract.code}". Los lotes existentes corresponden a: ${batches.map((b) => `${b.executionCode} (${b.cutoffPeriod} · ${b.entityScope})`).join(', ')}.`;
  return {
    rows: [],
    hasDataBatch: false,
    resolvedBatch: undefined,
    compatibleBatchesForContext: [],
    compatibleBatches: [],
    compatibilityStatus: 'Sin lote para entidad y periodo',
    sourceExecutionSummary: 'No hay un lote compatible para la entidad y el periodo seleccionados',
    diagnosticDetail: detail,
    compatibilityDetail: detail,
    incompatibilityReason: detail,
  };
}

/**
 * Resolves dynamic filename patterns using typed placeholders.
 */
export function resolveDynamicFileName(
  pattern: string,
  ctx: FileNameContext,
  extension?: string
): string {
  const safePattern = (pattern || '{entidad}_{formato}_{periodo}').trim();
  let result = safePattern
    .replace(/\{entidad\}/gi, ctx.entidad || 'ENTIDAD')
    .replace(/\{formato\}/gi, ctx.formato || 'FORMATO')
    .replace(/\{periodo\}/gi, ctx.periodo || '2026-11')
    .replace(/\{fecha_corte\}/gi, getCutoffDateForPeriod(ctx.periodo || '2026-11'))
    .replace(/\{periodicidad\}/gi, ctx.periodicidad || 'MENSUAL')
    .replace(/\{version\}/gi, (ctx.version || '1.0').replace(/\./g, '_'))
    .replace(/\{consecutivo\}/gi, ctx.consecutivo || '01');

  if (extension && extension !== 'N/A') {
    const cleanExt = extension.startsWith('.') ? extension : `.${extension}`;
    if (!result.toLowerCase().endsWith(cleanExt.toLowerCase())) {
      result += cleanExt;
    }
  }
  return result;
}

/**
 * Validates filename pattern and package members for illegal chars, unknown tokens, and duplicates.
 */
export function validateFileNameAndPackage(
  output: ConfiguredOutput,
  ctx: FileNameContext
): ExecutionFinding[] {
  const findings: ExecutionFinding[] = [];
  const pattern = output.composition.fileNamePattern || '';

  if (!pattern.trim()) {
    findings.push({
      id: 'F-PKG-EMPTY-NAME',
      code: 'CES-PKG-002',
      layer: 'Coherencia de conjunto',
      severity: 'Bloqueante',
      location: 'Paso 5 · Patrón de nombre de archivo',
      description: 'El patrón de nombre de archivo principal está vacío.',
      suggestedAction: 'Defina un patrón válido utilizando variables como {entidad}_{formato}_{periodo}.',
    });
  }

  // Check unknown tokens {xyz}
  const tokenMatches = pattern.match(/\{([^}]+)\}/g) || [];
  for (const rawToken of tokenMatches) {
    const tokenName = rawToken.slice(1, -1).toLowerCase();
    if (!ALLOWED_FILENAME_TOKENS.includes(tokenName)) {
      findings.push({
        id: `F-PKG-TOKEN-${tokenName}`,
        code: 'CES-PKG-003',
        layer: 'Coherencia de conjunto',
        severity: 'Bloqueante',
        location: 'Paso 5 · Patrón de nombre de archivo',
        description: `Marcador desconocido "${rawToken}" en el patrón de nombre de archivo.`,
        suggestedAction: `Use únicamente marcadores admitidos: ${ALLOWED_FILENAME_TOKENS.map((t) => `{${t}}`).join(', ')}.`,
      });
    }
  }

  // Check illegal characters outside placeholders
  const stripped = pattern.replace(/\{[^}]+\}/g, 'TOKEN');
  if (/[/\\:*?"<>|\s]/.test(stripped)) {
    findings.push({
      id: 'F-PKG-ILLEGAL-CHARS',
      code: 'CES-PKG-004',
      layer: 'Coherencia de conjunto',
      severity: 'Bloqueante',
      location: 'Paso 5 · Patrón de nombre de archivo',
      description: `El patrón "${pattern}" contiene espacios o caracteres no permitidos (/ \\ : * ? " < > |).`,
      suggestedAction: 'Reemplace espacios o símbolos especiales por guion bajo (_) o guion (-).',
    });
  }

  // Check duplicate resolved filenames across packageMembers
  const seenNames = new Map<string, string>();
  output.composition.packageMembers.forEach((member, idx) => {
    const isPrincipal = member.role === 'Principal';
    const effectivePattern = isPrincipal ? output.composition.fileNamePattern : member.fileNamePattern;
    const resolved = resolveDynamicFileName(
      effectivePattern,
      { ...ctx, consecutivo: String(idx + 1).padStart(2, '0') },
      isPrincipal ? output.composition.extension : undefined
    ).toLowerCase();

    if (seenNames.has(resolved)) {
      findings.push({
        id: `F-PKG-DUP-${member.id}`,
        code: 'CES-PKG-005',
        layer: 'Coherencia de conjunto',
        severity: 'Bloqueante',
        location: `Paso 5 · Rol de archivo "${member.role}"`,
        description: `Nombre de archivo duplicado en el paquete: "${resolved}" ya está asignado al rol "${seenNames.get(resolved)}".`,
        suggestedAction: 'Modifique el patrón de nombre o elimine el archivo duplicado en el Paso 5.',
      });
    } else {
      seenNames.set(resolved, member.role);
    }
  });

  return findings;
}

/**
 * Calculates accurate UTF-8 byte length or character length.
 */
export function measureFieldLength(value: string, unit: 'Caracteres' | 'Bytes'): number {
  if (unit === 'Bytes') {
    return new TextEncoder().encode(value).length;
  }
  return Array.from(value).length;
}

/**
 * Formats a date string (YYYY-MM-DD) into the target mask (dd-MM-yyyy, yyyyMMdd, yyyy-MM-dd, MM/yyyy).
 */
export function applyDateMask(rawDate: string, mask: string): string {
  if (!rawDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawDate.trim());
  if (!match) return rawDate;
  const [, yyyy, mm, dd] = match;
  const normalizedMask = (mask || '').trim().toUpperCase().replace(/AAAA/g, 'YYYY');
  switch (normalizedMask) {
    case 'DD-MM-YYYY':
      return `${dd}-${mm}-${yyyy}`;
    case 'DD/MM/YYYY':
      return `${dd}/${mm}/${yyyy}`;
    case 'DDMMYYYY':
      return `${dd}${mm}${yyyy}`;
    case 'YYYYMMDD':
      return `${yyyy}${mm}${dd}`;
    case 'YYYY/MM/DD':
      return `${yyyy}/${mm}/${dd}`;
    case 'YYYY-MM':
      return `${yyyy}-${mm}`;
    case 'YYYYMM':
      return `${yyyy}${mm}`;
    case 'MM/YYYY':
      return `${mm}/${yyyy}`;
    case 'YYYY-MM-DD':
    default:
      return `${yyyy}-${mm}-${dd}`;
  }
}

/**
 * Known semantic synonyms for high-confidence automatic field mapping.
 * Never guesses by position or loose substring!
 */
const FIELD_SYNONYM_GROUPS: string[][] = [
  ['id_obligacion', 'identificador', 'idobligacion', 'nro_obligacion', 'numero_obligacion', 'num_obligacion', 'obligacion'],
  ['nit', 'nit_deudor', 'identificacion', 'nro_identificacion', 'numero_identificacion', 'num_documento', 'id_deudor'],
  ['nombre', 'razon_social', 'nombres', 'primer_nombre', 'nombre_titular', 'nombre_deudor'],
  ['apellido_1', 'primer_apellido', 'apellido1', 'apellido_paterno'],
  ['fecha_corte', 'fecha', 'fecha_operacion', 'fechacorte', 'f_corte', 'fec_corte', 'periodo_corte'],
  ['saldo', 'saldo_capital', 'saldocapital', 'valor_saldo', 'monto', 'importe', 'saldo_obligacion'],
  ['calificacion', 'calificacion_riesgo', 'categoria_riesgo', 'nivel_riesgo', 'calificacionriesgo'],
  ['tasa_ea', 'tasa_efectiva', 'tasa_interes', 'tasa'],
  ['dias_mora', 'altura_mora', 'mora_dias', 'diasmora'],
  ['estado_homologado', 'estado', 'estado_cartera', 'activo', 'estado_activo', 'es_activo', 'vigente'],
  ['moneda', 'monedaoperacion', 'cod_moneda', 'codigo_moneda'],
];

function normalizeIdentifier(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]/g, '')
    .trim();
}

function areTypesCompatible(
  sourceType: DataContractField['dataType'],
  targetType: StructureField['dataType']
): boolean {
  if (sourceType === targetType) return true;
  if (targetType === 'Texto') return true; // Any atomic type can be serialized as text if needed
  if (sourceType === 'Entero' && targetType === 'Decimal') {
    return true;
  }
  return false;
}

/**
 * Proposes high-confidence mappings between output structure fields and data contract columns.
 * NEVER falls back to arbitrary columns (like sourceCols[0]) when no semantic match exists.
 */
export function proposeFieldMappings(
  fields: StructureField[],
  contractFields: DataContractField[],
  contractId: string,
  overwriteManual = false
): {
  updatedFields: StructureField[];
  matchedCount: number;
  unmatchedCount: number;
  preservedCount: number;
  proposals: {
    fieldId: string;
    technicalName: string;
    proposedSource: string | null;
    reason: string;
    status: 'Propuesta automática (Requiere confirmación)' | 'Confirmado por usuario' | 'Sin asignar';
  }[];
} {
  let matchedCount = 0;
  let unmatchedCount = 0;
  let preservedCount = 0;
  const proposals: {
    fieldId: string;
    technicalName: string;
    proposedSource: string | null;
    reason: string;
    status: 'Propuesta automática (Requiere confirmación)' | 'Confirmado por usuario' | 'Sin asignar';
  }[] = [];

  const updatedFields = fields.map((field) => {
    const hasExistingMapping =
      Boolean(field.mapping.sourceField) ||
      field.mapping.transformationKind === 'Constante' ||
      field.mapping.transformationKind === 'Variable de contexto' ||
      field.mapping.transformationKind === 'Concatenación tipada';

    if (
      hasExistingMapping &&
      !overwriteManual &&
      field.mapping.mappingStatus === 'Confirmado por usuario'
    ) {
      preservedCount++;
      proposals.push({
        fieldId: field.id,
        technicalName: field.technicalName,
        proposedSource: field.mapping.sourceField || field.mapping.expression,
        reason: 'Asignación manual previa conservada',
        status: 'Confirmado por usuario',
      });
      return field;
    }

    const normTarget = normalizeIdentifier(field.technicalName);
    const normLabel = normalizeIdentifier(field.label);

    // 1. Check exact technical name match
    let matchedCol = contractFields.find(
      (c) =>
        normalizeIdentifier(c.name) === normTarget &&
        areTypesCompatible(c.dataType, field.dataType)
    );
    let matchReason = 'Coincidencia exacta de nombre técnico y tipo compatible';

    // 2. Check synonym group match
    if (!matchedCol) {
      const group = FIELD_SYNONYM_GROUPS.find(
        (g) => g.includes(normTarget) || g.includes(normLabel)
      );
      if (group) {
        matchedCol = contractFields.find(
          (c) =>
            group.includes(normalizeIdentifier(c.name)) &&
            areTypesCompatible(c.dataType, field.dataType)
        );
        if (matchedCol) {
          matchReason = `Equivalencia semántica reconocida (${field.technicalName} ↔ ${matchedCol.name}) con tipo compatible`;
        }
      }
    }

    // 3. Special case for full name concatenation ("nombre_completo" / "razon_social_deudor")
    if (
      !matchedCol &&
      (normTarget.includes('nombre_completo') || normTarget.includes('nombre_razon_social')) &&
      contractFields.some((c) => c.name === 'nombre') &&
      contractFields.some((c) => c.name === 'apellido_1')
    ) {
      matchedCount++;
      proposals.push({
        fieldId: field.id,
        technicalName: field.technicalName,
        proposedSource: "nombre + ' ' + apellido_1",
        reason: 'Propuesta de concatenación de nombre y primer apellido (requiere revisión)',
        status: 'Propuesta automática (Requiere confirmación)',
      });
      return {
        ...field,
        mapping: {
          ...field.mapping,
          sourceContractId: contractId,
          transformationKind: 'Concatenación tipada' as const,
          sourceField: 'nombre',
          expression: "nombre + ' ' + apellido_1",
          mappingStatus: 'Propuesta automática (Requiere confirmación)' as const,
        },
      };
    }

    if (matchedCol) {
      matchedCount++;
      const nextKind =
        field.dataType === 'Fecha' && field.formatMask && field.formatMask !== 'yyyy-MM-dd'
          ? ('Máscara fecha/número' as const)
          : ('Directo' as const);
      proposals.push({
        fieldId: field.id,
        technicalName: field.technicalName,
        proposedSource: matchedCol.name,
        reason: matchReason,
        status: 'Propuesta automática (Requiere confirmación)',
      });
      return {
        ...field,
        mapping: {
          ...field.mapping,
          sourceContractId: contractId,
          transformationKind: nextKind,
          sourceField: matchedCol.name,
          expression: nextKind === 'Máscara fecha/número' ? field.formatMask : matchedCol.name,
          mappingStatus: 'Propuesta automática (Requiere confirmación)' as const,
        },
      };
    }

    // No reliable match found -> Do NOT guess! Leave unassigned so user reviews it.
    unmatchedCount++;
    proposals.push({
      fieldId: field.id,
      technicalName: field.technicalName,
      proposedSource: null,
      reason:
        'Sin coincidencia confiable en el contrato de datos; requiere selección manual por el usuario',
      status: 'Sin asignar',
    });
    return {
      ...field,
      mapping: {
        ...field.mapping,
        sourceContractId: contractId,
        transformationKind: 'Directo' as const,
        sourceField: '',
        expression: '',
        mappingStatus: 'Sin asignar' as const,
      },
    };
  });

  return {
    updatedFields,
    matchedCount,
    unmatchedCount,
    preservedCount,
    proposals,
  };
}

/**
 * Evaluates a field value from a data row and applies formatting, padding, and validation rules.
 * Never truncates silently when a value exceeds its maximum length.
 */
export function evaluateAndFormatField(
  field: StructureField,
  row: Record<string, string | number | null>,
  rowIndex: number,
  ctx: FileNameContext,
  decimalSeparator: ',' | '.' = ',',
  isFixedWidth = false
): { formatted: string; findings: ExecutionFinding[] } {
  const findings: ExecutionFinding[] = [];
  let rawVal: string | number | null = null;

  const { transformationKind, sourceField, expression } = field.mapping;

  if (transformationKind === 'Constante') {
    const constVal = (expression || field.defaultValue || '').trim();
    if (!constVal && field.required) {
      findings.push({
        id: `F-CONST-EMPTY-${rowIndex}-${field.technicalName}`,
        code: 'CES-MAP-002',
        layer: 'Mapeo y tipos',
        severity: 'Bloqueante',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `El campo "${field.technicalName}" tiene transformación "Valor fijo (constante)", pero no se ha definido ningún valor constante.`,
        suggestedAction: 'Ingrese el valor constante fijo en la columna "Parámetro / Expresión" del Paso 3.',
      });
    }
    rawVal = constVal;
  } else if (transformationKind === 'Variable de contexto') {
    const exprKey = (expression || sourceField || '').trim().toLowerCase();
    if (exprKey === 'contexto.fecha_corte' || exprKey === 'fecha_corte') {
      rawVal = getCutoffDateForPeriod(ctx.periodo);
    } else if (exprKey === 'contexto.entidad' || exprKey === 'entidad') {
      rawVal = ctx.entidad;
    } else if (exprKey === 'contexto.formato' || exprKey === 'formato') {
      rawVal = ctx.formato;
    } else if (exprKey === 'contexto.periodo' || exprKey === 'periodo') {
      rawVal = ctx.periodo;
    } else if (exprKey === 'contexto.version' || exprKey === 'version') {
      rawVal = ctx.version;
    } else {
      findings.push({
        id: `F-CTX-INVALID-${rowIndex}-${field.technicalName}`,
        code: 'CES-MAP-005',
        layer: 'Mapeo y tipos',
        severity: 'Bloqueante',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Variable de contexto no reconocida "${expression || sourceField}" en "${field.technicalName}".`,
        suggestedAction:
          'Seleccione una variable de contexto válida: contexto.fecha_corte, contexto.entidad, contexto.formato, contexto.periodo o contexto.version.',
      });
      rawVal = '';
    }
  } else if (transformationKind === 'Concatenación tipada') {
    const concatFormula = (expression || sourceField || '').trim();
    if (!concatFormula) {
      findings.push({
        id: `F-CONCAT-EMPTY-${rowIndex}-${field.technicalName}`,
        code: 'CES-MAP-003',
        layer: 'Mapeo y tipos',
        severity: 'Bloqueante',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Fórmula de concatenación vacía en "${field.technicalName}".`,
        suggestedAction: "Escriba las columnas a unir separadas por '+', por ejemplo: nombre + ' ' + apellido_1.",
      });
      rawVal = '';
    } else {
      const tokens = concatFormula.split('+').map((p) => p.trim()).filter(Boolean);
      const resolvedParts: string[] = [];
      for (const token of tokens) {
        if (
          (token.startsWith("'") && token.endsWith("'")) ||
          (token.startsWith('"') && token.endsWith('"'))
        ) {
          resolvedParts.push(token.slice(1, -1));
        } else if (token in row) {
          const val = row[token];
          resolvedParts.push(val !== null && val !== undefined ? String(val) : '');
        } else {
          findings.push({
            id: `F-CONCAT-COL-${rowIndex}-${field.technicalName}-${token}`,
            code: 'CES-MAP-003',
            layer: 'Mapeo y tipos',
            severity: 'Bloqueante',
            location: `Paso 3 · Campo ${field.technicalName}`,
            fieldTechnicalName: field.technicalName,
            description: `La columna "${token}" referenciada en la concatenación "${concatFormula}" no existe en el contrato de datos.`,
            suggestedAction: `Use nombres de columna válidos (${Object.keys(row).join(', ')}) o encierre el texto fijo entre comillas simples (' ').`,
          });
        }
      }
      rawVal = resolvedParts.join('').trim();
    }
  } else if (transformationKind === 'Expresión declarativa') {
    const expr = (expression || '').trim();
    const upperMatch = /^UPPER\(\s*([a-zA-Z0-9_]+)\s*\)$/i.exec(expr);
    const lowerMatch = /^LOWER\(\s*([a-zA-Z0-9_]+)\s*\)$/i.exec(expr);
    const trimMatch = /^TRIM\(\s*([a-zA-Z0-9_]+)\s*\)$/i.exec(expr);
    const substrMatch = /^SUBSTR\(\s*([a-zA-Z0-9_]+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(expr);
    const lpadMatch = /^LPAD\(\s*([a-zA-Z0-9_]+)\s*,\s*(\d+)\s*,\s*['"](.)['"]\s*\)$/i.exec(expr);
    const rpadMatch = /^RPAD\(\s*([a-zA-Z0-9_]+)\s*,\s*(\d+)\s*,\s*['"](.)['"]\s*\)$/i.exec(expr);
    const coalesceMatch = /^COALESCE\(\s*([a-zA-Z0-9_]+)\s*,\s*['"]([^'"]*)['"]\s*\)$/i.exec(expr);
    const replaceMatch = /^REPLACE\(\s*([a-zA-Z0-9_]+)\s*,\s*['"]([^'"]*)['"]\s*,\s*['"]([^'"]*)['"]\s*\)$/i.exec(expr);

    const checkColExists = (colName: string): boolean => {
      if (!(colName in row)) {
        findings.push({
          id: `F-EXP-COL-${rowIndex}-${field.technicalName}`,
          code: 'CES-MAP-004',
          layer: 'Mapeo y tipos',
          severity: 'Bloqueante',
          location: `Paso 3 · Campo ${field.technicalName}`,
          fieldTechnicalName: field.technicalName,
          description: `La expresión "${expr}" hace referencia a la columna "${colName}", que no existe en el contrato de datos.`,
          suggestedAction: `Corrija el nombre de la columna en la expresión. Columnas disponibles: ${Object.keys(row).join(', ')}.`,
        });
        return false;
      }
      return true;
    };

    if (upperMatch && checkColExists(upperMatch[1])) {
      const v = row[upperMatch[1]];
      rawVal = v !== null && v !== undefined ? String(v).toUpperCase() : null;
    } else if (lowerMatch && checkColExists(lowerMatch[1])) {
      const v = row[lowerMatch[1]];
      rawVal = v !== null && v !== undefined ? String(v).toLowerCase() : null;
    } else if (trimMatch && checkColExists(trimMatch[1])) {
      const v = row[trimMatch[1]];
      rawVal = v !== null && v !== undefined ? String(v).trim() : null;
    } else if (substrMatch && checkColExists(substrMatch[1])) {
      const v = row[substrMatch[1]];
      const start = Math.max(0, Number(substrMatch[2]) - 1);
      const len = Number(substrMatch[3]);
      rawVal = v !== null && v !== undefined ? String(v).slice(start, start + len) : null;
    } else if (lpadMatch && checkColExists(lpadMatch[1])) {
      const v = row[lpadMatch[1]];
      const len = Number(lpadMatch[2]);
      const ch = lpadMatch[3] || '0';
      rawVal = v !== null && v !== undefined ? String(v).padStart(len, ch) : null;
    } else if (rpadMatch && checkColExists(rpadMatch[1])) {
      const v = row[rpadMatch[1]];
      const len = Number(rpadMatch[2]);
      const ch = rpadMatch[3] || ' ';
      rawVal = v !== null && v !== undefined ? String(v).padEnd(len, ch) : null;
    } else if (coalesceMatch && checkColExists(coalesceMatch[1])) {
      const v = row[coalesceMatch[1]];
      rawVal =
        v !== null && v !== undefined && String(v).trim() !== '' ? String(v) : coalesceMatch[2];
    } else if (replaceMatch && checkColExists(replaceMatch[1])) {
      const v = row[replaceMatch[1]];
      rawVal =
        v !== null && v !== undefined
          ? String(v).split(replaceMatch[2]).join(replaceMatch[3])
          : null;
    } else if (
      findings.length === 0 // Only add generic syntax error if checkColExists didn't already report missing column
    ) {
      findings.push({
        id: `F-EXP-${rowIndex}-${field.technicalName}`,
        code: 'CES-MAP-004',
        layer: 'Mapeo y tipos',
        severity: 'Bloqueante',
        location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Expresión declarativa inválida o no autorizada "${expr}" en "${field.technicalName}".`,
        suggestedAction:
          "Use funciones declarativas soportadas: UPPER(col), LOWER(col), TRIM(col), SUBSTR(col,1,10), LPAD(col,10,'0'), RPAD(col,10,' '), COALESCE(col,'valor') o REPLACE(col,'a','b').",
      });
      rawVal = '';
    }
  } else {
    // Directo o Máscara fecha/número
    if (!sourceField) {
      if (field.required) {
        findings.push({
          id: `F-UNMAP-${rowIndex}-${field.technicalName}`,
          code: 'CES-MAP-001',
          layer: 'Mapeo y tipos',
          severity: 'Bloqueante',
          location: `Paso 3 · Campo ${field.technicalName}`,
          fieldTechnicalName: field.technicalName,
          description: `El campo obligatorio "${field.label}" (${field.technicalName}) no tiene columna de origen asignada en el contrato de datos.`,
          suggestedAction:
            'En el Paso 3, seleccione una columna del contrato o cambie el tipo de transformación a Constante o Variable de contexto.',
        });
      }
      rawVal = field.defaultValue || null;
    } else if (!(sourceField in row)) {
      findings.push({
        id: `F-MISSING-COL-${rowIndex}-${field.technicalName}`,
        code: 'CES-MAP-002',
        layer: 'Mapeo y tipos',
        severity: 'Bloqueante',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `La columna de origen "${sourceField}" asignada a "${field.technicalName}" no existe en el contrato de datos seleccionado.`,
        suggestedAction: 'Seleccione una columna existente del contrato en el Paso 3.',
      });
      rawVal = null;
    } else {
      rawVal = row[sourceField] ?? null;
    }
  }

  // Null / Empty check
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
    if (field.required && !field.nullable) {
      findings.push({
        id: `F-REQ-${rowIndex}-${field.technicalName}`,
        code: 'CES-STR-001',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Valor obligatorio ausente en "${field.technicalName}". No se permite reemplazo silencioso por cero o vacío.`,
        suggestedAction:
          'Corrija el registro en el origen de datos, defina un valor predeterminado permitido o revise la obligatoriedad normativa.',
      });
      return { formatted: '', findings };
    }
    rawVal = field.defaultValue || '';
  }

  let formatted = String(rawVal);

  // Format by dataType
  if (field.dataType === 'Fecha') {
    const activeMask =
      transformationKind === 'Máscara fecha/número' && expression
        ? expression
        : field.formatMask || 'yyyy-MM-dd';
    formatted = applyDateMask(formatted, activeMask);
  } else if (field.dataType === 'Decimal') {
    const num = Number(String(rawVal).replace(',', '.'));
    if (Number.isNaN(num)) {
      findings.push({
        id: `F-TYPE-${rowIndex}-${field.technicalName}`,
        code: 'CES-STR-002',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Conversión incompatible: el valor "${rawVal}" no es un número decimal válido para "${field.technicalName}".`,
        suggestedAction:
          'Verifique en el Paso 3 que la columna de origen sea numérica y corresponda al concepto del campo.',
      });
    } else {
      const scale = field.scale ?? 2;
      const fixed = num.toFixed(scale);
      // Check precision overflow
      const digitsOnly = fixed.replace(/[-.]/g, '');
      if (field.precision && digitsOnly.length > field.precision) {
        findings.push({
          id: `F-PREC-${rowIndex}-${field.technicalName}`,
          code: 'CES-STR-003',
          layer: 'Representación y archivo',
          severity: 'Bloqueante',
          location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
          fieldTechnicalName: field.technicalName,
          description: `Desbordamiento de precisión en "${field.technicalName}": ${digitsOnly.length} dígitos exceden la precisión máxima (${field.precision}, ${scale}).`,
          suggestedAction:
            'Verifique primero el importe de origen y la escala en el Paso 3; solo amplíe la precisión en el Paso 2 si el instructivo oficial lo admite.',
        });
      }
      formatted = decimalSeparator === ',' ? fixed.replace('.', ',') : fixed;
    }
  } else if (field.dataType === 'Entero') {
    const num = Number(rawVal);
    if (!Number.isInteger(num)) {
      findings.push({
        id: `F-INT-${rowIndex}-${field.technicalName}`,
        code: 'CES-STR-004',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `El valor "${rawVal}" no es un número entero válido para el campo "${field.technicalName}".`,
        suggestedAction:
          'Vincule una columna entera en el Paso 3 o cambie el tipo de dato a Decimal si el campo admite decimales.',
      });
    }
  }

  // Apply explicit zero-padding when configured on identifiers or fixed-width fields
  if (
    (isFixedWidth || field.paddingChar === '0') &&
    field.paddingChar !== 'Ninguno' &&
    field.length > 0
  ) {
    const currentLen = measureFieldLength(formatted, field.lengthUnit);
    if (currentLen < field.length) {
      const padNeeded = field.length - currentLen;
      const padStr = field.paddingChar.repeat(padNeeded);
      formatted =
        field.alignment === 'Derecha' ? padStr + formatted : formatted + padStr;
    }
  }

  // Length overflow check (NEVER silently truncate!)
  if (field.length > 0) {
    const measured = measureFieldLength(formatted, field.lengthUnit);
    if (measured > field.length) {
      findings.push({
        id: `F-LEN-${rowIndex}-${field.technicalName}`,
        code: 'CES-STR-005',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Fila ${rowIndex + 1} · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `El valor "${formatted}" mide ${measured} ${field.lengthUnit.toLowerCase()} y supera el límite configurado de ${field.length}. El sistema bloquea y no trunca silenciosamente.`,
        suggestedAction:
          'Revise primero en el Paso 3 si la columna asignada corresponde al campo y depure el dato de origen; solo modifique la longitud máxima en el Paso 2 si la especificación oficial del regulador lo permite.',
      });
    }
  }

  return { formatted, findings };
}

/**
 * Evaluates user-configured validationRules from Step 4 against the structure and rows.
 */
export function evaluateConfiguredValidationRules(params: {
  output: ConfiguredOutput;
  rows: Record<string, string | number | null>[];
  evaluatedRowsByField: Record<string, string>[];
}): ExecutionFinding[] {
  const { output, rows, evaluatedRowsByField } = params;
  const findings: ExecutionFinding[] = [];

  for (const rule of output.validationRules) {
    if (!rule.enabled) continue;

    const expr = (rule.conditionExpression || '').trim();
    const target = (rule.targetFieldOrRole || '').trim();
    const matchedField = output.fields.find(
      (f) => f.technicalName.toLowerCase() === target.toLowerCase()
    );

    // 1. RECORD_COUNT > N or >= N
    const countMatch = /^RECORD_COUNT\s*(>=|>|==|=)\s*(\d+)$/i.exec(expr);
    if (countMatch) {
      const op = countMatch[1];
      const threshold = Number(countMatch[2]);
      const actual = rows.length;
      const passed =
        op === '>'
          ? actual > threshold
          : op === '>='
          ? actual >= threshold
          : actual === threshold;
      if (!passed) {
        findings.push({
          id: `F-RULE-${rule.id}`,
          code: rule.code,
          layer: rule.layer,
          severity: rule.severity,
          location: `Regla ${rule.code} · Conjunto (${target})`,
          description: `${rule.diagnosticMessage} (Registros evaluados: ${actual}, condición: ${expr}).`,
          suggestedAction: 'Verifique la extracción de datos del periodo o ajuste la condición de la regla en el Paso 4.',
        });
      }
      continue;
    }

    // 2. LEN_CHARS(col) <= N or LEN(col) <= N
    const lenMatch = /^(?:LEN_CHARS|LEN)\(\s*([a-zA-Z0-9_]+)\s*\)\s*(<=|<|==|=)\s*(\d+)$/i.exec(expr);
    if (lenMatch) {
      const colName = lenMatch[1];
      const op = lenMatch[2];
      const limit = Number(lenMatch[3]);
      evaluatedRowsByField.forEach((evalRow, idx) => {
        const val = evalRow[colName] ?? String(rows[idx]?.[colName] ?? '');
        const len = Array.from(val).length;
        const passed =
          op === '<=' ? len <= limit : op === '<' ? len < limit : len === limit;
        if (!passed) {
          findings.push({
            id: `F-RULE-${rule.id}-R${idx}`,
            code: rule.code,
            layer: rule.layer,
            severity: rule.severity,
            location: `Fila ${idx + 1} · Campo ${colName}`,
            fieldTechnicalName: colName,
            description: `[${rule.name}] ${rule.diagnosticMessage} (Valor "${val}" tiene ${len} caracteres; condición: ${expr}).`,
            suggestedAction: 'Verifique el mapeo en el Paso 3 o la longitud normativa en el Paso 2.',
          });
        }
      });
      continue;
    }

    // 3. NOT_NULL(col) or REQUIRED(col)
    const notNullMatch = /^(?:NOT_NULL|REQUIRED)\(\s*([a-zA-Z0-9_]+)\s*\)$/i.exec(expr);
    if (notNullMatch) {
      const colName = notNullMatch[1];
      evaluatedRowsByField.forEach((evalRow, idx) => {
        const val = evalRow[colName] ?? String(rows[idx]?.[colName] ?? '');
        if (!val || val.trim() === '') {
          findings.push({
            id: `F-RULE-${rule.id}-R${idx}`,
            code: rule.code,
            layer: rule.layer,
            severity: rule.severity,
            location: `Fila ${idx + 1} · Campo ${colName}`,
            fieldTechnicalName: colName,
            description: `[${rule.name}] ${rule.diagnosticMessage}`,
            suggestedAction: `Asegure que el campo "${colName}" tenga origen asignado y valores no vacíos.`,
          });
        }
      });
      continue;
    }

    // 4. MATCH_REGEX(col, 'pattern') or REGEX(col, 'pattern')
    const regexMatch = /^(?:MATCH_REGEX|REGEX)\(\s*([a-zA-Z0-9_]+)\s*,\s*['"]([^'"]+)['"]\s*\)$/i.exec(expr);
    if (regexMatch) {
      const colName = regexMatch[1];
      const patternStr = regexMatch[2];
      try {
        const re = new RegExp(patternStr);
        evaluatedRowsByField.forEach((evalRow, idx) => {
          const val = evalRow[colName] ?? String(rows[idx]?.[colName] ?? '');
          if (!re.test(val)) {
            findings.push({
              id: `F-RULE-${rule.id}-R${idx}`,
              code: rule.code,
              layer: rule.layer,
              severity: rule.severity,
              location: `Fila ${idx + 1} · Campo ${colName}`,
              fieldTechnicalName: colName,
              description: `[${rule.name}] ${rule.diagnosticMessage} (Valor "${val}" no cumple el patrón /${patternStr}/).`,
              suggestedAction: `Revise el formato o transformación del campo "${colName}" en el Paso 3.`,
            });
          }
        });
      } catch {
        findings.push({
          id: `F-RULE-INVALID-REGEX-${rule.id}`,
          code: rule.code,
          layer: 'Diseño y estructura',
          severity: 'Advertencia',
          location: `Paso 4 · Regla ${rule.code}`,
          fieldTechnicalName: matchedField?.technicalName,
          description: `La expresión regular "${patternStr}" configurada en la regla "${rule.name}" no tiene sintaxis válida.`,
          suggestedAction: 'Corrija el patrón regular en el Paso 4.',
        });
      }
      continue;
    }

    // 5. Numeric comparison: col > N, col >= N, col != 0, VALOR(col) > N
    const numCompMatch = /^(?:VALOR\()?\s*([a-zA-Z0-9_]+)\s*\)?\s*(>=|<=|!=|>|<|==|=)\s*(-?\d+(?:\.\d+)?)$/i.exec(expr);
    if (numCompMatch) {
      const colName = numCompMatch[1];
      const op = numCompMatch[2];
      const threshold = Number(numCompMatch[3]);
      evaluatedRowsByField.forEach((evalRow, idx) => {
        const raw = rows[idx]?.[colName] ?? evalRow[colName];
        if (raw === undefined) return;
        const num = Number(String(raw).replace(',', '.'));
        if (Number.isNaN(num)) return;
        const passed =
          op === '>'
            ? num > threshold
            : op === '>='
            ? num >= threshold
            : op === '<'
            ? num < threshold
            : op === '<='
            ? num <= threshold
            : op === '!='
            ? num !== threshold
            : num === threshold;
        if (!passed) {
          findings.push({
            id: `F-RULE-${rule.id}-R${idx}`,
            code: rule.code,
            layer: rule.layer,
            severity: rule.severity,
            location: `Fila ${idx + 1} · Campo ${colName}`,
            fieldTechnicalName: matchedField?.technicalName || colName,
            description: `[${rule.name}] ${rule.diagnosticMessage} (Valor evaluado: ${num}, condición requerida: ${expr}).`,
            suggestedAction: 'Revise el registro en el conjunto de datos o verifique el criterio de la regla en el Paso 4.',
          });
        }
      });
      continue;
    }

    // 6. IN_LIST(col, 'A,B,C')
    const inListMatch = /^IN_LIST\(\s*([a-zA-Z0-9_]+)\s*,\s*['"]([^'"]+)['"]\s*\)$/i.exec(expr);
    if (inListMatch) {
      const colName = inListMatch[1];
      const allowed = inListMatch[2].split(',').map((s) => s.trim());
      evaluatedRowsByField.forEach((evalRow, idx) => {
        const val = (evalRow[colName] ?? String(rows[idx]?.[colName] ?? '')).trim();
        if (!allowed.includes(val)) {
          findings.push({
            id: `F-RULE-${rule.id}-R${idx}`,
            code: rule.code,
            layer: rule.layer,
            severity: rule.severity,
            location: `Fila ${idx + 1} · Campo ${colName}`,
            fieldTechnicalName: matchedField?.technicalName || colName,
            description: `[${rule.name}] ${rule.diagnosticMessage} (Valor "${val}" no pertenece a [${allowed.join(', ')}]).`,
            suggestedAction: `Verifique el catálogo permitido para "${colName}".`,
          });
        }
      });
    }
  }

  return findings;
}

/**
 * Escapes a CSV field according to delimiter and quote rules.
 */
export function escapeCsvCell(
  value: string,
  delimiter: string,
  quoteChar: '"' | "'" | 'Ninguno',
  escapeChar: '\\' | '"' = '"'
): string {
  if (quoteChar === 'Ninguno') return value;
  const mustQuote =
    value.includes(delimiter) ||
    value.includes(quoteChar) ||
    value.includes('\n') ||
    value.includes('\r');
  if (!mustQuote) return value;
  const escapedInner = value.replace(
    new RegExp(quoteChar, 'g'),
    escapeChar === '\\' ? `\\${quoteChar}` : `${quoteChar}${quoteChar}`
  );
  return `${quoteChar}${escapedInner}${quoteChar}`;
}

/**
 * Validates fixed-width TXT fields for position overlaps and unauthorized gaps per recordSection.
 */
export function validateFixedWidthStructure(fields: StructureField[]): ExecutionFinding[] {
  const findings: ExecutionFinding[] = [];
  const fieldsBySection = new Map<string, StructureField[]>();

  for (const f of fields) {
    if (f.startPosition === undefined) continue;
    const sec = f.recordSection || 'Detalle';
    const list = fieldsBySection.get(sec) || [];
    list.push(f);
    fieldsBySection.set(sec, list);
  }

  for (const [sectionName, secFields] of fieldsBySection.entries()) {
    const ordered = [...secFields].sort(
      (a, b) => (a.startPosition ?? 0) - (b.startPosition ?? 0)
    );

    let expectedNextPos = 1;
    for (let i = 0; i < ordered.length; i++) {
      const f = ordered[i];
      const start = f.startPosition ?? expectedNextPos;
      const end = start + f.length - 1;

      if (i > 0 && start < expectedNextPos) {
        const prev = ordered[i - 1];
        findings.push({
          id: `F-POS-OVERLAP-${f.id}`,
          code: 'CES-TXT-001',
          layer: 'Diseño y estructura',
          severity: 'Bloqueante',
          location: `Registro ${sectionName} · Campo ${f.technicalName} (Pos ${start}..${end})`,
          fieldTechnicalName: f.technicalName,
          description: `Superposición de posiciones en ancho fijo (${sectionName}): "${f.technicalName}" inicia en posición ${start}, pero "${prev.technicalName}" termina en ${expectedNextPos - 1}.`,
          suggestedAction: `Ajuste la posición inicial de "${f.technicalName}" a ${expectedNextPos} o reduzca la longitud de "${prev.technicalName}".`,
        });
      } else if (i > 0 && start > expectedNextPos) {
        findings.push({
          id: `F-POS-GAP-${f.id}`,
          code: 'CES-TXT-002',
          layer: 'Diseño y estructura',
          severity: 'Advertencia',
          location: `Registro ${sectionName} · Posiciones ${expectedNextPos}..${start - 1}`,
          fieldTechnicalName: f.technicalName,
          description: `Vacío de posición no declarado en ${sectionName} entre posición ${expectedNextPos} y ${start - 1} antes de "${f.technicalName}".`,
          suggestedAction: 'Agregue un campo de relleno explícito (filler) o alinee las posiciones consecutivamente.',
        });
      }
      expectedNextPos = end + 1;
    }
  }

  return findings;
}

/**
 * Computes the 6-dimension readiness matrix so preview, config validation, DAQUE validation,
 * physical file generation, download availability, and delivery readiness are never conflated.
 */
export function computeOutputReadinessMatrix(params: {
  outputType: OutputType;
  findings: ExecutionFinding[];
  configBlockingCount?: number;
  daqueProfile?: DaqueFormatProfile;
  hasCompatibleDataBatch?: boolean;
}): OutputReadinessMatrix {
  const {
    outputType,
    findings,
    configBlockingCount = 0,
    daqueProfile,
    hasCompatibleDataBatch = true,
  } = params;

  const daqueFindings = findings.filter((f) => f.layer === 'Datos del formato (DAQUE)');
  const daqueBlockers = daqueFindings.filter((f) => f.severity === 'Bloqueante').length;
  const daqueWarnings = daqueFindings.filter((f) => f.severity === 'Advertencia').length;

  const nonDaqueFindings = findings.filter((f) => f.layer !== 'Datos del formato (DAQUE)');
  const structBlockers =
    nonDaqueFindings.filter((f) => f.severity === 'Bloqueante').length + configBlockingCount;
  const structWarnings = nonDaqueFindings.filter((f) => f.severity === 'Advertencia').length;

  const missingBatchBlocker = hasCompatibleDataBatch ? 0 : 1;
  const totalBlockers = structBlockers + daqueBlockers + missingBatchBlocker;
  const canGenerateInBrowser = outputType.canGenerateRealFileInBrowser;

  const previewStatus: OutputReadinessMatrix['previewStatus'] = {
    state: structBlockers > 0 || !hasCompatibleDataBatch ? 'Con advertencias' : 'Disponible',
    detail: !hasCompatibleDataBatch
      ? `Vista previa estructural ${outputType.family} sin filas de datos (no hay lote compatible para la entidad y el periodo seleccionados).`
      : canGenerateInBrowser
      ? `Vista previa del contenido físico ${outputType.family} disponible.`
      : `Vista previa estructural y de esquema ${outputType.family} disponible (sin binario).`,
  };

  const configValidationStatus: OutputReadinessMatrix['configValidationStatus'] =
    structBlockers > 0
      ? {
          state: 'Con bloqueos',
          blockingCount: structBlockers,
          warningCount: structWarnings,
          detail: `${structBlockers} error(es) bloqueante(s) de estructura, mapeo o reglas de salida.`,
        }
      : structWarnings > 0
      ? {
          state: 'Con advertencias',
          blockingCount: 0,
          warningCount: structWarnings,
          detail: `Estructura válida con ${structWarnings} advertencia(s) por revisar.`,
        }
      : {
          state: 'Válida',
          blockingCount: 0,
          warningCount: 0,
          detail: 'Estructura, tipos, longitudes, orígenes y empaquetado conformes.',
        };

  const dataValidationStatus: OutputReadinessMatrix['dataValidationStatus'] = !hasCompatibleDataBatch
    ? {
        state: 'Sin lote compatible (No conforme)',
        blockingCount: Math.max(1, daqueBlockers),
        detail:
          'No hay un lote compatible para la entidad y el periodo seleccionados. No se declara conformidad de datos.',
      }
    : !daqueProfile
    ? {
        state: 'Evaluación básica (sin perfil DAQUE)',
        blockingCount: 0,
        detail: 'Se validaron tipos y longitudes sobre los datos del lote compatible (sin perfil DAQUE específico).',
      }
    : daqueBlockers > 0
    ? {
        state: 'Bloqueada por DAQUE',
        blockingCount: daqueBlockers,
        detail: `${daqueBlockers} bloqueo(s) en perfil de calidad de datos ${daqueProfile.code}.`,
      }
    : daqueWarnings > 0
    ? {
        state: 'Advertencia DAQUE',
        blockingCount: 0,
        detail: `Perfil ${daqueProfile.code} con ${daqueWarnings} advertencia(s).`,
      }
    : {
        state: 'Conforme',
        blockingCount: 0,
        detail: `Perfil ${daqueProfile.code} (${daqueProfile.version}) superado sin bloqueos sobre el lote compatible.`,
      };

  const artifactGenerationStatus: OutputReadinessMatrix['artifactGenerationStatus'] =
    !hasCompatibleDataBatch
      ? {
          state: 'Bloqueado por errores',
          isBinaryOrServerOnly: !canGenerateInBrowser,
          detail:
            'No hay un lote compatible para la entidad y el periodo seleccionados. La generación operativa está bloqueada.',
        }
      : totalBlockers > 0
      ? {
          state: 'Bloqueado por errores',
          isBinaryOrServerOnly: !canGenerateInBrowser,
          detail: `Generación detenida hasta resolver ${totalBlockers} bloqueo(s).`,
        }
      : canGenerateInBrowser
      ? {
          state: 'Archivo físico generado',
          isBinaryOrServerOnly: false,
          detail: `Archivo físico ${outputType.family} (${outputType.extension}) construido en navegador.`,
        }
      : {
          state: 'No generado (solo validación de estructura/esquema)',
          isBinaryOrServerOnly: true,
          detail: `El formato ${outputType.family} requiere el motor "${outputType.serializationEngine}" en servidor para producir el binario final.`,
        };

  const downloadAvailabilityStatus: OutputReadinessMatrix['downloadAvailabilityStatus'] =
    !hasCompatibleDataBatch
      ? {
          state: 'Bloqueado hasta corregir errores',
          canDownload: false,
          detail:
            'No hay un lote compatible para la entidad y el periodo seleccionados. Seleccione o cargue un lote compatible.',
        }
      : totalBlockers > 0
      ? {
          state: 'Bloqueado hasta corregir errores',
          canDownload: false,
          detail: 'Corrija los errores bloqueantes para habilitar la descarga.',
        }
      : canGenerateInBrowser
      ? {
          state: 'Disponible para descarga',
          canDownload: true,
          detail: `Archivo ${outputType.extension} listo para descarga directa.`,
        }
      : {
          state: 'No disponible en esta versión',
          canDownload: false,
          detail: `En esta versión web solo se descargan archivos físicos CSV, TXT y XML. Para ${outputType.family} solo se valida el esquema.`,
        };

  const deliveryReadinessStatus: OutputReadinessMatrix['deliveryReadinessStatus'] =
    !hasCompatibleDataBatch || daqueBlockers > 0
      ? {
          state: 'Bloqueada en precondición DAQUE',
          detail: !hasCompatibleDataBatch
            ? 'No habilitado para entrega: no hay un lote compatible para la entidad y el periodo seleccionados.'
            : 'No habilitado para entrega: existen rechazos en la validación de datos DAQUE.',
        }
      : structBlockers > 0
      ? {
          state: 'Bloqueada en estructura/archivo',
          detail: 'No habilitado para entrega: existen errores en la configuración de la salida.',
        }
      : canGenerateInBrowser
      ? {
          state: 'Lista para entrega',
          detail: 'Archivo físico generado, validado y habilitado para descarga o envío.',
        }
      : {
          state: 'Validación superada (Sin generador binario en esta versión)',
          detail: `Configuración y esquema ${outputType.family} conformes, pero la entrega requiere el motor binario en servidor.`,
        };

  return {
    previewStatus,
    configValidationStatus,
    dataValidationStatus,
    artifactGenerationStatus,
    downloadAvailabilityStatus,
    deliveryReadinessStatus,
    overallBlockingCount: totalBlockers,
  };
}

/**
 * Generates the physical output artifact or conceptual representation, plus all validation findings across layers.
 */
export function generateOutputArtifact(params: {
  output: ConfiguredOutput;
  outputType: OutputType;
  contract: DataContract;
  allContracts?: DataContract[];
  daqueProfile?: DaqueFormatProfile;
  context: FileNameContext;
  entidad?: string;
}): {
  fileName: string;
  content: string;
  mimeType: string;
  isRealExecutableGeneration: boolean;
  engineNotice: string;
  findings: ExecutionFinding[];
  rowsProcessed: number;
  readinessMatrix: OutputReadinessMatrix;
  sourceExecutionBatchId?: string;
  sourceExecutionSummary?: string;
  resolvedPrimaryBatch?: SourceExecutionBatch;
  incompatiblePinnedBatch?: SourceExecutionBatch;
  batchCompatibilityStatus?: BatchCompatibilityStatus;
  batchCutoffPeriod?: string;
  batchCutoffDate?: string;
  batchCreatedAt?: string;
  artifactGeneratedAt: string;
  batchCompatibilityDetail: string;
  encodedBytes?: Uint8Array;
  encoding?: string;
  byteLength?: number;
  sha256Hash?: string;
} {
  const { output, outputType, contract, allContracts = [], daqueProfile, context, entidad } = params;
  const findings: ExecutionFinding[] = [];
  const effectiveEntity = (entidad || context.entidad.replace(/_/g, ' ')).trim();
  const artifactGeneratedAt = new Date().toISOString();

  // Resolve primary source rows using strict period, entity, and catalog compatibility (never mutating dates!)
  const resolvedPrimary = resolveSourceExecutionRows({
    contract,
    periodo: context.periodo,
    entidad: effectiveEntity,
    selectedSourceExecutionId: output.selectedSourceExecutionId,
    sourceCatalogEntryId: output.sourceCatalogEntryId,
  });

  const commonBatchMeta = {
    sourceExecutionBatchId: resolvedPrimary.resolvedBatch?.id,
    sourceExecutionSummary: resolvedPrimary.sourceExecutionSummary,
    resolvedPrimaryBatch: resolvedPrimary.resolvedBatch,
    incompatiblePinnedBatch: resolvedPrimary.incompatiblePinnedBatch,
    batchCompatibilityStatus: resolvedPrimary.compatibilityStatus,
    batchCutoffPeriod:
      resolvedPrimary.resolvedBatch?.cutoffPeriod ||
      resolvedPrimary.incompatiblePinnedBatch?.cutoffPeriod,
    batchCutoffDate:
      resolvedPrimary.resolvedBatch?.cutoffDate ||
      resolvedPrimary.incompatiblePinnedBatch?.cutoffDate,
    batchCreatedAt:
      resolvedPrimary.resolvedBatch?.createdAt ||
      resolvedPrimary.incompatiblePinnedBatch?.createdAt,
    artifactGeneratedAt,
    batchCompatibilityDetail: resolvedPrimary.compatibilityDetail,
  };

  // Merge secondary sources when explicitly configured in attachedSources
  let rows = resolvedPrimary.rows.map((r) => ({ ...r }));
  const attachedSources = output.attachedSources || [];
  const contractsById = new Map<string, DataContract>([[contract.id, contract]]);
  for (const c of allContracts) {
    contractsById.set(c.id, c);
  }

  // Check if any field references a secondary source
  for (const secSource of attachedSources) {
    if (secSource.dataContractId === contract.id) continue;
    const secContract = contractsById.get(secSource.dataContractId);
    if (!secContract) continue;
    const secResolved = resolveSourceExecutionRows({
      contract: secContract,
      periodo: context.periodo,
      entidad: effectiveEntity,
      selectedSourceExecutionId: secSource.selectedExecutionBatchId,
      sourceCatalogEntryId: secSource.sourceCatalogEntryId,
    });

    const isDetailTarget =
      secSource.targetSection === 'Detalle' || secSource.targetSection === 'Todas las secciones';

    if (
      isDetailTarget &&
      secSource.combinationRule &&
      secSource.combinationRule.relationType !== 'Sin unión (Secciones separadas)'
    ) {
      const { relationType, leftKeyField, rightKeyField } = secSource.combinationRule;
      if (relationType === 'No soportada (Requiere preparación previa en TÓTAL REPORT®)') {
        findings.push({
          id: `F-SRC-UNSUPPORTED-${secSource.alias}`,
          code: 'CES-SRC-001',
          layer: 'Coherencia de conjunto',
          severity: 'Bloqueante',
          location: `Paso 3 · Fuente secundaria ${secSource.alias}`,
          description: `La relación entre la fuente primaria y "${secSource.alias}" (${secContract.code}) está marcada como "No soportada".`,
          suggestedAction:
            'Defina una clave de cruce válida (1:1 Exacta, Izquierda o 1:N Detalle) o asigne la fuente a una sección independiente.',
        });
      } else if (!leftKeyField || !rightKeyField) {
        findings.push({
          id: `F-SRC-NOKEY-${secSource.alias}`,
          code: 'CES-SRC-002',
          layer: 'Coherencia de conjunto',
          severity: 'Bloqueante',
          location: `Paso 3 · Fuente secundaria ${secSource.alias}`,
          description: `La fuente secundaria "${secSource.alias}" alimenta la sección Detalle pero no tiene llave primaria y secundaria definidas. No se permiten cruces implícitos.`,
          suggestedAction: 'Seleccione el campo llave en ambas fuentes dentro del Paso 3.',
        });
      } else {
        // Explicit key join in Detalle
        const mergedRows: Record<string, string | number | null>[] = [];
        let orphanCount = 0;
        let duplicateMatches = 0;

        for (const pRow of rows) {
          const leftVal = String(pRow[leftKeyField] ?? '').trim();
          const matches = secResolved.rows.filter(
            (sRow) => String(sRow[rightKeyField] ?? '').trim() === leftVal && leftVal !== ''
          );

          if (matches.length === 0) {
            orphanCount++;
            mergedRows.push({ ...pRow });
          } else if (matches.length === 1) {
            mergedRows.push({ ...matches[0], ...pRow });
          } else {
            duplicateMatches++;
            if (relationType === '1:N Detalle (Advierte multiplicación de filas)') {
              for (const m of matches) {
                mergedRows.push({ ...m, ...pRow });
              }
            } else {
              // 1:1 Exacta or Izquierda with duplicate keys in secondary source
              mergedRows.push({ ...matches[0], ...pRow });
            }
          }
        }

        if (relationType === '1:1 Exacta por clave única' && orphanCount > 0) {
          findings.push({
            id: `F-SRC-ORPHAN-${secSource.alias}`,
            code: 'CES-SRC-003',
            layer: 'Coherencia de conjunto',
            severity: 'Advertencia',
            location: `Paso 3 · Cruce con ${secSource.alias} (${leftKeyField} = ${rightKeyField})`,
            description: `${orphanCount} registro(s) de la fuente primaria no tienen correspondencia en "${secSource.alias}" bajo la relación 1:1 Exacta.`,
            suggestedAction:
              'Cambie la relación a "Izquierda (Conservar principal sin coincidencia)" o complete los registros faltantes en la fuente secundaria.',
          });
        }
        if (relationType === '1:1 Exacta por clave única' && duplicateMatches > 0) {
          findings.push({
            id: `F-SRC-DUPKEY-${secSource.alias}`,
            code: 'CES-SRC-004',
            layer: 'Coherencia de conjunto',
            severity: 'Advertencia',
            location: `Paso 3 · Cruce con ${secSource.alias} (${leftKeyField} = ${rightKeyField})`,
            description: `Se detectaron claves duplicadas en "${secSource.alias}" para ${duplicateMatches} registro(s) primarios. Para evitar multiplicación silenciosa de filas, se tomó el primer registro coincidente.`,
            suggestedAction:
              'Si desea generar una fila por cada registro secundario, cambie la relación a "1:N Detalle (Advierte multiplicación de filas)".',
          });
        }
        rows = mergedRows;
      }
    } else if (!isDetailTarget && secResolved.rows.length > 0) {
      // Separate section (e.g. Cabecera / Totales) -> make row 0 columns available without joining or multiplying rows
      const headerRow0 = secResolved.rows[0];
      rows = rows.map((r) => ({ ...headerRow0, ...r }));
    }
  }

  const detailFields = output.fields
    .filter((f) => f.recordSection === 'Detalle' || f.recordSection === 'Nodo raíz / Hecho')
    .sort((a, b) => a.order - b.order);

  const fileName = resolveDynamicFileName(
    output.composition.fileNamePattern,
    context,
    output.composition.extension
  );

  // Layer 0: Package & Filename validation
  findings.push(...validateFileNameAndPackage(output, context));

  // Layer 1: Structure & Evidence checks
  for (const field of output.fields) {
    if (field.evidenceState === 'Fuentes en conflicto') {
      findings.push({
        id: `F-EVID-CONFLICT-${field.id}`,
        code: 'CES-EVI-001',
        layer: 'Diseño y estructura',
        severity: 'Bloqueante',
        location: `Paso 2 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Fuentes normativas en conflicto en "${field.label}" (${field.evidenceSourceRef}). Requiere decisión humana antes de aprobar o publicar.`,
        suggestedAction: 'Revise la evidencia en el Paso 2 del diseñador y confirme la especificación aplicable.',
      });
    } else if (field.evidenceState === 'Requiere confirmación' && field.required) {
      findings.push({
        id: `F-EVID-PEND-${field.id}`,
        code: 'CES-EVI-002',
        layer: 'Diseño y estructura',
        severity: 'Advertencia',
        location: `Paso 2 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `Propiedad inferida de muestra en "${field.technicalName}" pendiente de confirmación normativa.`,
        suggestedAction: 'Confirme el tipo y obligatoriedad contra el instructivo oficial en el Paso 2.',
      });
    }
    if (field.mapping.mappingStatus === 'Propuesta automática (Requiere confirmación)') {
      findings.push({
        id: `F-MAP-UNCONFIRMED-${field.id}`,
        code: 'CES-MAP-006',
        layer: 'Mapeo y tipos',
        severity: 'Advertencia',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description: `El origen "${field.mapping.sourceField || field.mapping.expression}" de "${field.technicalName}" fue propuesto automáticamente y requiere confirmación del usuario.`,
        suggestedAction: 'Verifique en el Paso 3 que los datos correspondan al mismo concepto y haga clic en "Confirmar".',
      });
    } else if (field.mapping.mappingStatus === 'Requiere revisión por cambio en fuente') {
      findings.push({
        id: `F-MAP-SOURCE-CHANGED-${field.id}`,
        code: 'CES-MAP-007',
        layer: 'Mapeo y tipos',
        severity: field.required ? 'Bloqueante' : 'Advertencia',
        location: `Paso 3 · Campo ${field.technicalName}`,
        fieldTechnicalName: field.technicalName,
        description:
          field.mapping.changeImpactNote ||
          `El campo "${field.technicalName}" requiere revisión porque la estructura de su fuente de datos fue actualizada o reemplazada.`,
        suggestedAction:
          'Revise la correspondencia del campo en el Paso 3 y confirme el nuevo campo de origen.',
      });
    }

    // Check if field points to a secondary contract in Detalle that was NOT configured with a join key
    if (
      field.recordSection === 'Detalle' &&
      field.mapping.sourceContractId &&
      field.mapping.sourceContractId !== contract.id &&
      field.mapping.transformationKind === 'Directo' &&
      field.mapping.sourceField
    ) {
      const configuredSec = attachedSources.find(
        (s) => s.dataContractId === field.mapping.sourceContractId
      );
      if (
        !configuredSec ||
        ((configuredSec.targetSection === 'Detalle' ||
          configuredSec.targetSection === 'Todas las secciones') &&
          (!configuredSec.combinationRule?.leftKeyField ||
            !configuredSec.combinationRule?.rightKeyField))
      ) {
        findings.push({
          id: `F-IMPLICIT-JOIN-${field.id}`,
          code: 'CES-SRC-002',
          layer: 'Mapeo y tipos',
          severity: 'Bloqueante',
          location: `Paso 3 · Campo ${field.technicalName}`,
          fieldTechnicalName: field.technicalName,
          description: `El campo "${field.technicalName}" referencia la fuente secundaria "${field.mapping.sourceContractId}" en la sección Detalle sin una regla de cruce explícita.`,
          suggestedAction:
            'Configure la clave de unión (llave primaria y secundaria) en el panel de fuentes del Paso 3.',
        });
      }
    }
  }

  // Layer 2: Format-specific DAQUE data validation rules (before serialization!)
  if (daqueProfile) {
    if (daqueProfile.evidenceStatus === 'Caducada / Requiere revalidación') {
      findings.push({
        id: `F-DAQUE-EXPIRED-${daqueProfile.id}`,
        code: 'DAQUE-PRE-001',
        layer: 'Datos del formato (DAQUE)',
        severity: 'Bloqueante',
        location: `Precondición DAQUE · Perfil ${daqueProfile.code} ${daqueProfile.version}`,
        description: `La evidencia de validación de datos del formato (${daqueProfile.code}) está caducada o no coincide con el snapshot ${contract.snapshotId}.`,
        suggestedAction: 'Ejecute la validación del perfil DAQUE sobre el corte actual antes de serializar.',
      });
    }

    for (const rule of daqueProfile.keyBusinessRules) {
      if (rule.rejectsZeroBalance) {
        rows.forEach((r, idx) => {
          const saldo = Number(r.saldo ?? r.monto ?? 0);
          if (saldo === 0) {
            findings.push({
              id: `F-DAQUE-ZERO-${idx}`,
              code: rule.code,
              layer: 'Datos del formato (DAQUE)',
              severity: 'Bloqueante',
              location: `Fila ${idx + 1} · Obligación ${r.id_obligacion ?? idx + 1}`,
              fieldTechnicalName: 'saldo_capital',
              description: `[Perfil ${daqueProfile.code}] ${rule.description}: se detectó saldo igual a 0.00 no admitido para este formato.`,
              suggestedAction: 'Depure el registro en el conjunto de datos de TÓTAL REPORT®.',
            });
          }
        });
      }
    }
  }

  // Enforce strict batch compatibility: without a compatible batch for the selected entity and period,
  // never declare data conformity or allow operational generation, while still allowing structure design & draft saving.
  if (!resolvedPrimary.hasDataBatch) {
    findings.push({
      id: 'F-STRUCT-WITHOUT-DATA-BATCH',
      code: 'CES-DAT-000',
      layer: 'Datos del formato (DAQUE)',
      severity: 'Bloqueante',
      location: `Paso 3 · Fuente ${contract.code} (${effectiveEntity} · ${context.periodo})`,
      description: resolvedPrimary.diagnosticDetail,
      suggestedAction:
        'Puede continuar el diseño estructural y guardar como borrador; para declarar conformidad de datos o generar el archivo operativo, seleccione una entidad/periodo con lote compatible o cargue un lote en el Paso 3.',
    });
  } else if (rows.length === 0 && output.composition.emptyDatasetPolicy === 'Bloquear generación') {
    findings.push({
      id: 'F-EMPTY-DATASET',
      code: 'CES-PKG-001',
      layer: 'Coherencia de conjunto',
      severity: 'Bloqueante',
      location: 'Conjunto de datos de entrada',
      description: 'El conjunto de datos tiene 0 registros y la política del rol exige bloquear en ausencia de datos.',
      suggestedAction: 'Verifique la extracción en TÓTAL REPORT® o cambie la política de datos vacíos si el ente admite envío vacío.',
    });
  }

  const family = outputType.family;
  const evaluatedRowsByField: Record<string, string>[] = [];

  // Family 1: CSV (Real generation)
  if (family === 'CSV') {
    const delim =
      output.composition.delimiter === 'Ancho fijo' || output.composition.delimiter === 'N/A'
        ? outputType.csvParams?.delimiter ?? ';'
        : output.composition.delimiter;
    const quoteChar = outputType.csvParams?.quoteChar ?? '"';
    const escapeChar = outputType.csvParams?.escapeChar ?? '"';
    const decSep = output.composition.decimalSeparator ?? outputType.csvParams?.decimalSeparator ?? ',';

    const lines: string[] = [];
    if (output.composition.includeHeader) {
      lines.push(
        detailFields
          .map((f) => escapeCsvCell(f.technicalName, delim, quoteChar, escapeChar))
          .join(delim)
      );
    }

    let totalNumericControl = 0;
    rows.forEach((row, rowIdx) => {
      const evalRowMap: Record<string, string> = {};
      const cells = detailFields.map((field) => {
        const res = evaluateAndFormatField(field, row, rowIdx, context, decSep, false);
        findings.push(...res.findings);
        evalRowMap[field.technicalName] = res.formatted;
        if (field.dataType === 'Decimal') {
          const n = Number(String(row[field.mapping.sourceField] ?? 0));
          if (!Number.isNaN(n)) totalNumericControl += n;
        }
        return escapeCsvCell(res.formatted, delim, quoteChar, escapeChar);
      });
      evaluatedRowsByField.push(evalRowMap);
      lines.push(cells.join(delim));
    });

    if (output.composition.includeControlTotals || output.composition.includeFooter) {
      const totalFormatted =
        decSep === ','
          ? totalNumericControl.toFixed(2).replace('.', ',')
          : totalNumericControl.toFixed(2);
      lines.push(`CONTROL_TOTAL${delim}${rows.length}${delim}${totalFormatted}`);
    }

    if (resolvedPrimary.hasDataBatch) {
      findings.push(
        ...evaluateConfiguredValidationRules({
          output,
          rows,
          evaluatedRowsByField,
        })
      );
    }

    const csvContent = lines.join('\n');
    const encodedCsv = encodeTextToPhysicalBytes(csvContent, output.composition.encoding);
    if (encodedCsv.hasIncompatibleChars) {
      const sample = encodedCsv.incompatibleChars
        .slice(0, 5)
        .map((c) => `"${c.char}" (${c.codePointHex}, línea ${c.line})`)
        .join(', ');
      findings.push({
        id: `F-ENC-ISO-CSV-${output.id}`,
        code: 'ENC-ISO-INCOMPATIBLE',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Paso 5 · Codificación ${output.composition.encoding}`,
        description: `Se detectaron ${encodedCsv.incompatibleChars.length} carácter(es) no representable(s) en ${output.composition.encoding}: ${sample}.`,
        suggestedAction:
          'Cambie la codificación a UTF-8 o UTF-8 con BOM, o depure los caracteres fuera de ISO-8859-1 en los datos de origen.',
      });
    }

    const readinessMatrix = computeOutputReadinessMatrix({
      outputType,
      findings,
      daqueProfile,
      hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
    });

    return {
      fileName,
      content: csvContent,
      mimeType: buildMimeTypeWithCharset('text/csv', output.composition.encoding),
      encodedBytes: encodedCsv.bytes,
      encoding: output.composition.encoding,
      byteLength: encodedCsv.byteLength,
      sha256Hash: formatSha256Digest(sha256HexFromBytes(encodedCsv.bytes)),
      isRealExecutableGeneration: resolvedPrimary.hasDataBatch,
      engineNotice: resolvedPrimary.hasDataBatch
        ? `Generación física real ejecutada por ${outputType.serializationEngine} (${outputType.engineVersion}) en ${output.composition.encoding} (${encodedCsv.byteLength} bytes).`
        : `No hay un lote compatible para la entidad y el periodo seleccionados (${effectiveEntity} · ${context.periodo}). Generación física bloqueada.`,
      findings,
      rowsProcessed: rows.length,
      readinessMatrix,
      ...commonBatchMeta,
    };
  }

  // Family 2: TXT (Real generation — Fixed width or delimited with Cabecera, Detalle, Cierre)
  if (family === 'TXT') {
    const isFixed =
      outputType.txtParams?.mode === 'Ancho fijo' ||
      output.composition.delimiter === 'Ancho fijo';
    if (isFixed) {
      findings.push(...validateFixedWidthStructure(output.fields));
    }

    const decSep = output.composition.decimalSeparator ?? '.';
    const lines: string[] = [];

    if (output.composition.includeHeader || outputType.txtParams?.hasHeaderRecord) {
      const cleanPeriod = context.periodo.replace(/-/g, '');
      lines.push(`01${context.entidad.padEnd(12, ' ')}${context.formato.padEnd(10, ' ')}${cleanPeriod.padEnd(8, ' ')}`);
    }

    let totalAmount = 0;
    rows.forEach((row, rowIdx) => {
      const evalRowMap: Record<string, string> = {};
      if (isFixed) {
        let line = '';
        detailFields.forEach((field) => {
          const res = evaluateAndFormatField(field, row, rowIdx, context, decSep, true);
          findings.push(...res.findings);
          evalRowMap[field.technicalName] = res.formatted;
          if (field.dataType === 'Decimal') {
            const n = Number(String(row[field.mapping.sourceField] ?? 0));
            if (!Number.isNaN(n)) totalAmount += n;
          }
          line += res.formatted;
        });
        lines.push(line);
      } else {
        const delim =
          output.composition.delimiter === 'Ancho fijo' || output.composition.delimiter === 'N/A'
            ? '|'
            : output.composition.delimiter;
        const cells = detailFields.map((field) => {
          const res = evaluateAndFormatField(field, row, rowIdx, context, decSep, false);
          findings.push(...res.findings);
          evalRowMap[field.technicalName] = res.formatted;
          return res.formatted;
        });
        lines.push(cells.join(delim));
      }
      evaluatedRowsByField.push(evalRowMap);
    });

    if (output.composition.includeFooter || outputType.txtParams?.hasFooterControlRecord) {
      const countStr = String(rows.length).padStart(8, '0');
      const sumStr = totalAmount.toFixed(2).replace('.', '').padStart(16, '0');
      lines.push(`99${countStr}${sumStr}`);
    }

    if (resolvedPrimary.hasDataBatch) {
      findings.push(
        ...evaluateConfiguredValidationRules({
          output,
          rows,
          evaluatedRowsByField,
        })
      );
    }

    const txtContent = lines.join('\n');
    const encodedTxt = encodeTextToPhysicalBytes(txtContent, output.composition.encoding);
    if (encodedTxt.hasIncompatibleChars) {
      const sample = encodedTxt.incompatibleChars
        .slice(0, 5)
        .map((c) => `"${c.char}" (${c.codePointHex}, línea ${c.line})`)
        .join(', ');
      findings.push({
        id: `F-ENC-ISO-TXT-${output.id}`,
        code: 'ENC-ISO-INCOMPATIBLE',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Paso 5 · Codificación ${output.composition.encoding}`,
        description: `Se detectaron ${encodedTxt.incompatibleChars.length} carácter(es) no representable(s) en ${output.composition.encoding}: ${sample}.`,
        suggestedAction:
          'Cambie la codificación a UTF-8 o UTF-8 con BOM, o depure los caracteres fuera de ISO-8859-1 en los datos de origen.',
      });
    }

    const readinessMatrix = computeOutputReadinessMatrix({
      outputType,
      findings,
      daqueProfile,
      hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
    });

    return {
      fileName,
      content: txtContent,
      mimeType: buildMimeTypeWithCharset('text/plain', output.composition.encoding),
      encodedBytes: encodedTxt.bytes,
      encoding: output.composition.encoding,
      byteLength: encodedTxt.byteLength,
      sha256Hash: formatSha256Digest(sha256HexFromBytes(encodedTxt.bytes)),
      isRealExecutableGeneration: resolvedPrimary.hasDataBatch,
      engineNotice: resolvedPrimary.hasDataBatch
        ? `Generación física real ejecutada por ${outputType.serializationEngine} (${outputType.engineVersion}) en ${output.composition.encoding} (${encodedTxt.byteLength} bytes).`
        : `No hay un lote compatible para la entidad y el periodo seleccionados (${effectiveEntity} · ${context.periodo}). Generación física bloqueada.`,
      findings,
      rowsProcessed: rows.length,
      readinessMatrix,
      ...commonBatchMeta,
    };
  }

  // Family 3: XML (Real generation with strict XML 1.0 escaping & physical byte encoding)
  if (family === 'XML') {
    const rawRootEl = outputType.xmlParams?.rootElement || 'ReporteRegulatorio';
    if (!isValidXmlName(rawRootEl)) {
      findings.push({
        id: `F-XML-ROOT-NAME-${output.id}`,
        code: 'XML-NAME-INVALID',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Paso 5 · Elemento raíz XML`,
        description: `El nombre del elemento raíz XML "${rawRootEl}" contiene caracteres inválidos según XML 1.0.`,
        suggestedAction: 'Configure un identificador XML válido que inicie por letra o guion bajo.',
      });
    }
    const rootEl = sanitizeXmlName(rawRootEl, 'ReporteRegulatorio');
    const ns = outputType.xmlParams?.targetNamespace || 'urn:totalreport:regulatorio:v1';
    const xsd = outputType.xmlParams?.xsdSchemaRef || 'esquema_oficial_v1.xsd';
    const decSep = output.composition.decimalSeparator ?? '.';

    const xmlLines: string[] = [
      `<?xml version="1.0" encoding="${output.composition.encoding === 'ISO-8859-1' ? 'ISO-8859-1' : 'UTF-8'}"?>`,
      `<${rootEl} xmlns="${escapeXmlAttribute(ns)}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${escapeXmlAttribute(ns)} ${escapeXmlAttribute(xsd)}" entidad="${escapeXmlAttribute(context.entidad)}" formato="${escapeXmlAttribute(context.formato)}" periodo="${escapeXmlAttribute(context.periodo)}" version="${escapeXmlAttribute(output.version)}">`,
      `  <Encabezado>`,
      `    <CodigoEntidad>${escapeXmlText(context.entidad)}</CodigoEntidad>`,
      `    <CodigoFormato>${escapeXmlText(context.formato)}</CodigoFormato>`,
      `    <PeriodoCorte>${escapeXmlText(context.periodo)}</PeriodoCorte>`,
      `    <TotalRegistros>${rows.length}</TotalRegistros>`,
      `  </Encabezado>`,
      `  <DetalleRegistros>`,
    ];

    const invalidXmlFieldNamesReported = new Set<string>();

    rows.forEach((row, rowIdx) => {
      const evalRowMap: Record<string, string> = {};
      const attrs: string[] = [];
      const childNodes: string[] = [];

      detailFields.forEach((field) => {
        const res = evaluateAndFormatField(field, row, rowIdx, context, decSep, false);
        findings.push(...res.findings);
        evalRowMap[field.technicalName] = res.formatted;

        if (!isValidXmlName(field.technicalName) && !invalidXmlFieldNamesReported.has(field.technicalName)) {
          invalidXmlFieldNamesReported.add(field.technicalName);
          findings.push({
            id: `F-XML-FIELD-NAME-${field.id}`,
            code: 'XML-NAME-INVALID',
            layer: 'Representación y archivo',
            severity: 'Bloqueante',
            location: `Paso 2 · Campo ${field.technicalName}`,
            fieldTechnicalName: field.technicalName,
            description: `El nombre técnico "${field.technicalName}" no es un identificador de nodo/atributo XML 1.0 válido.`,
            suggestedAction: 'Renombre el campo técnico usando únicamente letras, dígitos, "_", "-" o ".", iniciando por letra o "_".',
          });
        }
        const safeNodeName = sanitizeXmlName(field.technicalName, `Campo_${field.order}`);

        const illegalChars = findIllegalXml10Chars(res.formatted);
        if (illegalChars.length > 0) {
          findings.push({
            id: `F-XML-CTRL-${field.id}-${rowIdx}`,
            code: 'XML-CTRL-001',
            layer: 'Representación y archivo',
            severity: 'Bloqueante',
            location: `Registro #${rowIdx + 1} · Campo ${field.technicalName}`,
            fieldTechnicalName: field.technicalName,
            description: `El valor del campo "${field.technicalName}" contiene ${illegalChars.length} carácter(es) de control inválido(s) para XML 1.0 (${illegalChars
              .slice(0, 3)
              .map((c) => c.codePointHex)
              .join(', ')}).`,
            suggestedAction: 'Depure los caracteres de control no imprimibles en los datos de origen antes de generar la entrega XML.',
          });
        }

        if (field.xmlNodeKind === 'Atributo') {
          attrs.push(`${safeNodeName}="${escapeXmlAttribute(res.formatted)}"`);
        } else {
          if (!res.formatted && outputType.xmlParams?.emptyElementHandling === 'xsi:nil="true"') {
            childNodes.push(`      <${safeNodeName} xsi:nil="true" />`);
          } else if (!res.formatted && outputType.xmlParams?.emptyElementHandling === 'Omitir nodo') {
            // omit
          } else {
            childNodes.push(`      <${safeNodeName}>${escapeXmlText(res.formatted)}</${safeNodeName}>`);
          }
        }
      });

      evaluatedRowsByField.push(evalRowMap);
      const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
      xmlLines.push(`    <Registro secuencia="${rowIdx + 1}"${attrStr}>`);
      xmlLines.push(...childNodes);
      xmlLines.push(`    </Registro>`);
    });

    xmlLines.push(`  </DetalleRegistros>`);
    xmlLines.push(`</${rootEl}>`);

    if (resolvedPrimary.hasDataBatch) {
      findings.push(
        ...evaluateConfiguredValidationRules({
          output,
          rows,
          evaluatedRowsByField,
        })
      );
    }

    const xmlContent = xmlLines.join('\n');
    const encodedXml = encodeTextToPhysicalBytes(xmlContent, output.composition.encoding);
    if (encodedXml.hasIncompatibleChars) {
      const sample = encodedXml.incompatibleChars
        .slice(0, 5)
        .map((c) => `"${c.char}" (${c.codePointHex}, línea ${c.line})`)
        .join(', ');
      findings.push({
        id: `F-ENC-ISO-XML-${output.id}`,
        code: 'ENC-ISO-INCOMPATIBLE',
        layer: 'Representación y archivo',
        severity: 'Bloqueante',
        location: `Paso 5 · Codificación ${output.composition.encoding}`,
        description: `Se detectaron ${encodedXml.incompatibleChars.length} carácter(es) no representable(s) en ${output.composition.encoding}: ${sample}.`,
        suggestedAction:
          'Cambie la codificación a UTF-8 o UTF-8 con BOM, o depure los caracteres fuera de ISO-8859-1 en los datos de origen.',
      });
    }

    const readinessMatrix = computeOutputReadinessMatrix({
      outputType,
      findings,
      daqueProfile,
      hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
    });

    return {
      fileName,
      content: xmlContent,
      mimeType: buildMimeTypeWithCharset('application/xml', output.composition.encoding),
      encodedBytes: encodedXml.bytes,
      encoding: output.composition.encoding,
      byteLength: encodedXml.byteLength,
      sha256Hash: formatSha256Digest(sha256HexFromBytes(encodedXml.bytes)),
      isRealExecutableGeneration: resolvedPrimary.hasDataBatch,
      engineNotice: resolvedPrimary.hasDataBatch
        ? `Generación XML real con escape estricto XML 1.0 ejecutada por ${outputType.serializationEngine} en ${output.composition.encoding} (${encodedXml.byteLength} bytes). (La validación contra XSD externo se ejecuta en servidor).`
        : `No hay un lote compatible para la entidad y el periodo seleccionados (${effectiveEntity} · ${context.periodo}). Generación física bloqueada.`,
      findings,
      rowsProcessed: rows.length,
      readinessMatrix,
      ...commonBatchMeta,
    };
  }

  // Family 4: AVRO (Conceptual Schema + Logical Record View — binary OCF requires backend worker)
  if (family === 'AVRO') {
    const avroFields = detailFields.map((field) => {
      let avroType: unknown = 'string';
      if (field.dataType === 'Entero') avroType = 'long';
      else if (field.dataType === 'Booleano') avroType = 'boolean';
      else if (field.dataType === 'Decimal') {
        avroType = {
          type: 'bytes',
          logicalType: 'decimal',
          precision: field.precision ?? 18,
          scale: field.scale ?? 2,
        };
      } else if (field.dataType === 'Fecha') {
        avroType = {
          type: 'int',
          logicalType: 'date',
        };
      }
      return {
        name: field.technicalName,
        doc: field.label,
        type: field.nullable ? ['null', avroType] : avroType,
      };
    });

    const logicalRecords = rows.map((row, rowIdx) => {
      const evalRowMap: Record<string, string> = {};
      const obj: Record<string, unknown> = {};
      detailFields.forEach((field) => {
        const res = evaluateAndFormatField(field, row, rowIdx, context, '.', false);
        findings.push(...res.findings);
        evalRowMap[field.technicalName] = res.formatted;
        obj[field.technicalName] = res.formatted;
      });
      evaluatedRowsByField.push(evalRowMap);
      return obj;
    });

    if (resolvedPrimary.hasDataBatch) {
      findings.push(
        ...evaluateConfiguredValidationRules({
          output,
          rows,
          evaluatedRowsByField,
        })
      );
    }

    const readinessMatrix = computeOutputReadinessMatrix({
      outputType,
      findings,
      daqueProfile,
      hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
    });

    const payload = {
      _avisoMotor:
        'VALIDACIÓN DE ESQUEMA Y VISTA LÓGICA AVRO (SIN BINARIO EN NAVEGADOR): El esquema de escritura y los registros lógicos fueron evaluados. La codificación binaria Object Container File (.avro) con codec ' +
        (outputType.avroParams?.codec || 'deflate') +
        ' no está disponible en navegador y se ejecuta en el Worker Avro en servidor.',
      esquemaEscrituraAvro: {
        type: 'record',
        namespace: outputType.avroParams?.namespace || 'co.totalreport.regulatorio',
        name: outputType.avroParams?.recordName || output.code.replace(/[^a-zA-Z0-9_]/g, '_'),
        fields: avroFields,
      },
      metadatosContenedor: {
        formato: outputType.avroParams?.containerFormat || 'OCF (Object Container File)',
        codec: outputType.avroParams?.codec || 'deflate',
        compatibilidadDeclarada: outputType.avroParams?.schemaCompatibility || 'BACKWARD',
        registrosEvaluados: rows.length,
      },
      vistaLogicaRegistros: logicalRecords,
    };

    return {
      fileName,
      content: JSON.stringify(payload, null, 2),
      mimeType: 'application/json;charset=utf-8',
      isRealExecutableGeneration: false,
      engineNotice:
        'VALIDACIÓN DE ESQUEMA (SIN ARCHIVO FÍSICO EN NAVEGADOR): Se verificó el esquema Avro JSON y los registros lógicos. El archivo binario .avro requiere el Worker en servidor.',
      findings,
      rowsProcessed: rows.length,
      readinessMatrix,
      ...commonBatchMeta,
    };
  }

  // Family 5: XBRL (Conceptual Instance & Taxonomy Preview)
  if (family === 'XBRL') {
    const taxonomyUri =
      outputType.xbrlParams?.entryPointUri ||
      'http://supervision.demo.gov/taxonomia/2026/sfc_estados_financieros_entry.xsd';
    const scheme = outputType.xbrlParams?.defaultEntityScheme || 'http://supervision.demo.gov/entidades';

    const factsXml: string[] = [];
    rows.forEach((row, rowIdx) => {
      const evalRowMap: Record<string, string> = {};
      detailFields.forEach((field) => {
        const res = evaluateAndFormatField(field, row, rowIdx, context, '.', false);
        findings.push(...res.findings);
        evalRowMap[field.technicalName] = res.formatted;
        const concept = field.xbrlConcept || `ifrs-full:${field.technicalName}`;
        const ctxRef = field.xbrlContextRef || `CTX_${context.periodo.replace('-', '_')}_F${rowIdx + 1}`;
        const unitAttr =
          field.dataType === 'Decimal' || field.dataType === 'Entero'
            ? ` unitRef="${field.xbrlUnitRef || 'U_COP'}" decimals="${field.scale ?? 2}"`
            : '';
        factsXml.push(`  <${concept} contextRef="${ctxRef}"${unitAttr}>${res.formatted}</${concept}>`);
      });
      evaluatedRowsByField.push(evalRowMap);
    });

    if (resolvedPrimary.hasDataBatch) {
      findings.push(
        ...evaluateConfiguredValidationRules({
          output,
          rows,
          evaluatedRowsByField,
        })
      );
    }

    const readinessMatrix = computeOutputReadinessMatrix({
      outputType,
      findings,
      daqueProfile,
      hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
    });

    const xbrlPreview = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<!-- VISTA PREVIA ESTRUCTURAL XBRL 2.1 (SIN EMPAQUETADO TAXONÓMICO OFFLINE) — La certificación de dimensiones y fórmulas XBRL requiere el motor procesador XBRL en servidor -->`,
      `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:ifrs-full="http://xbrl.ifrs.org/taxonomy/2026-01-01/ifrs-full">`,
      `  <link:schemaRef xlink:type="simple" xlink:href="${taxonomyUri}" />`,
      `  <xbrli:context id="CTX_${context.periodo.replace('-', '_')}_F1">`,
      `    <xbrli:entity>`,
      `      <xbrli:identifier scheme="${scheme}">${context.entidad}</xbrli:identifier>`,
      `    </xbrli:entity>`,
      `    <xbrli:period>`,
      `      <xbrli:instant>${getCutoffDateForPeriod(context.periodo)}</xbrli:instant>`,
      `    </xbrli:period>`,
      `  </xbrli:context>`,
      `  <xbrli:unit id="U_COP">`,
      `    <xbrli:measure>iso4217:COP</xbrli:measure>`,
      `  </xbrli:unit>`,
      ...factsXml,
      `</xbrli:xbrl>`,
    ].join('\n');

    return {
      fileName,
      content: xbrlPreview,
      mimeType: 'application/xml;charset=utf-8',
      isRealExecutableGeneration: false,
      engineNotice:
        'VALIDACIÓN DE ESTRUCTURA XBRL (SIN CERTIFICADOR TAXONÓMICO EN NAVEGADOR): Previsualización de hechos, contextos y unidades. La generación certificada exige el motor XBRL 2.1 en servidor.',
      findings,
      rowsProcessed: rows.length,
      readinessMatrix,
      ...commonBatchMeta,
    };
  }

  // Family 6 & 7: PDF or XLSX candidate
  const docLines: string[] = [
    `================================================================================`,
    `VISTA PREVIA ESTRUCTURAL DE PLANTILLA DOCUMENTAL (${family}) — ${output.name}`,
    `NOTA: El archivo binario ${family} no se genera en navegador; requiere ${outputType.serializationEngine} en servidor.`,
    `Rol del documento: ${outputType.pdfParams?.documentRoleUse || 'Anexo regulatorio'}`,
    `Estándar requerido: ${outputType.pdfParams?.pdfStandard || 'PDF 1.7'}`,
    `Entidad: ${context.entidad} | Formato: ${context.formato} | Corte: ${context.periodo} (${getCutoffDateForPeriod(context.periodo)})`,
    `================================================================================`,
    ``,
    `[SECCIÓN CABECERA INSTITUCIONAL]`,
    `Reporte: ${output.code} (${output.version}) - Regulador: ${output.regulator}`,
    ``,
    `[SECCIÓN TABLA DE DETALLE]`,
    detailFields.map((f) => f.label.padEnd(18, ' ')).join(' | '),
    detailFields.map(() => '------------------').join('-+-'),
  ];

  rows.forEach((row, rowIdx) => {
    const evalRowMap: Record<string, string> = {};
    const rowCells = detailFields.map((field) => {
      const res = evaluateAndFormatField(field, row, rowIdx, context, ',', false);
      findings.push(...res.findings);
      evalRowMap[field.technicalName] = res.formatted;
      return res.formatted.padEnd(18, ' ');
    });
    evaluatedRowsByField.push(evalRowMap);
    docLines.push(rowCells.join(' | '));
  });

  docLines.push(``);
  docLines.push(`[PIE DE PÁGINA Y CONTROL DE PAGINACIÓN: Página 1 de 1 · Sin cortes de fila · Total Filas: ${rows.length}]`);

  if (resolvedPrimary.hasDataBatch) {
    findings.push(
      ...evaluateConfiguredValidationRules({
        output,
        rows,
        evaluatedRowsByField,
      })
    );
  }

  const readinessMatrix = computeOutputReadinessMatrix({
    outputType,
    findings,
    daqueProfile,
    hasCompatibleDataBatch: resolvedPrimary.hasDataBatch,
  });

  return {
    fileName,
    content: docLines.join('\n'),
    mimeType: 'text/plain;charset=utf-8',
    isRealExecutableGeneration: false,
    engineNotice:
      family === 'XLSX'
        ? 'CAPACIDAD CANDIDATA POR CERTIFICAR: XLSX regulatorio está registrado como candidato y no genera binario en esta versión.'
        : 'VALIDACIÓN DE MAQUETACIÓN (SIN RENDERIZADO PDF EN NAVEGADOR): Estructura de bandas verificada. El archivo PDF/A binario se genera en servidor.',
    findings,
    rowsProcessed: rows.length,
    readinessMatrix,
    ...commonBatchMeta,
  };
}

/**
 * Resolves a unique FormatOutputAssociation for a given operational context.
 * Enforces single-match rule ("Coincidencia única") and blocks on 0 or multiple overlapping matches.
 */
export function resolveFormatAssociation(params: {
  associations: FormatOutputAssociation[];
  formatId: string;
  transmissionTypeId: string;
  modality: 'Inicial' | 'Corrección' | 'Reemplazo';
  environment: 'QA' | 'Producción';
  cutoffPeriod: string; // YYYY-MM
}): {
  status: 'Coincidencia única' | 'Bloqueo: Cero coincidencias' | 'Bloqueo: Ambigüedad por solapamiento';
  resolvedAssociation?: FormatOutputAssociation;
  matchingAssociations: FormatOutputAssociation[];
  diagnosticMessage: string;
} {
  const { associations, formatId, transmissionTypeId, modality, environment, cutoffPeriod } = params;
  const cutoffDate = `${cutoffPeriod}-15`;

  const matches = associations.filter((a) => {
    if (a.status !== 'Activa' && a.status !== 'Instalada sin activar') return false;
    if (a.formatId !== formatId) return false;
    if (a.transmissionTypeId !== transmissionTypeId) return false;
    if (a.modality !== modality) return false;
    if (a.environment !== environment) return false;

    const fromOk = !a.validFrom || a.validFrom <= cutoffDate;
    const toOk = !a.validTo || a.validTo === 'Abierta' || a.validTo >= cutoffDate;
    return fromOk && toOk;
  });

  const activeMatches = matches.filter((m) => m.status === 'Activa');

  if (activeMatches.length === 1) {
    const resolved = activeMatches[0];
    return {
      status: 'Coincidencia única',
      resolvedAssociation: resolved,
      matchingAssociations: activeMatches,
      diagnosticMessage: `Resolución inequívoca: Asociación ${resolved.code} -> Salida ${resolved.configuredOutputId} (${resolved.configuredOutputVersion}) con Perfil DAQUE ${resolved.daqueProfileId}.`,
    };
  }

  if (activeMatches.length > 1) {
    const codes = activeMatches.map((m) => `${m.code} (${m.configuredOutputVersion})`).join(', ');
    return {
      status: 'Bloqueo: Ambigüedad por solapamiento',
      matchingAssociations: activeMatches,
      diagnosticMessage: `Se encontraron ${activeMatches.length} asociaciones activas simultáneas para el mismo formato, transmisión, modalidad y corte (${codes}). El sistema bloquea la ejecución y no selecciona automáticamente.`,
    };
  }

  return {
    status: 'Bloqueo: Cero coincidencias',
    matchingAssociations: matches,
    diagnosticMessage:
      matches.length > 0
        ? `Existe configuración instalada (${matches[0].code}), pero aún no ha sido activada para el ambiente ${environment}.`
        : `No existe ninguna asociación activa compatible para el formato, modalidad ${modality}, ambiente ${environment} y periodo ${cutoffPeriod}.`,
  };
}

/**
 * Determines whether two ConfiguredOutput records share the same logical identity (revision family).
 * Revisions preserve the same logical code (`code`) and link via `baseOutputId` / `derivationType === 'Revisión'`,
 * whereas variants and independent duplicates have distinct codes.
 */
export function areOutputsInSameLogicalFamily(
  a: ConfiguredOutput,
  b: ConfiguredOutput
): boolean {
  if (a.id === b.id) return true;
  if (a.code !== b.code) return false;
  // Revisions of the same variant stay in the variant's own logical family (linked via previousRevisionId or shared variant code)
  if (a.previousRevisionId === b.id || b.previousRevisionId === a.id) return true;
  if (a.previousRevisionId && b.previousRevisionId && a.previousRevisionId === b.previousRevisionId) {
    return true;
  }
  if (a.derivationType === 'Variante autorizada' && b.derivationType === 'Variante autorizada') {
    return true;
  }
  if (a.baseOutputId === b.id || b.baseOutputId === a.id) return true;
  if (a.baseOutputId && b.baseOutputId && a.baseOutputId === b.baseOutputId) return true;
  return a.derivationType === 'Revisión' || b.derivationType === 'Revisión';
}

/**
 * Resolves the exact ConfiguredOutput record for a FormatOutputAssociation.
 * Never falls back silently to another version when the requested version does not match.
 */
export function resolveExactOutputForAssociation(
  assoc: FormatOutputAssociation,
  configuredOutputs: ConfiguredOutput[]
): {
  output: ConfiguredOutput | null;
  error?: string;
} {
  const exactByIdAndVersion = configuredOutputs.find(
    (o) => o.id === assoc.configuredOutputId && o.version === assoc.configuredOutputVersion
  );
  if (exactByIdAndVersion) {
    return { output: exactByIdAndVersion };
  }

  const byIdOnly = configuredOutputs.find((o) => o.id === assoc.configuredOutputId);
  if (byIdOnly) {
    // Check if there is a revision in the same logical family that matches the requested version
    const exactInFamily = configuredOutputs.find(
      (o) =>
        o.version === assoc.configuredOutputVersion &&
        areOutputsInSameLogicalFamily(o, byIdOnly)
    );
    if (exactInFamily) {
      return { output: exactInFamily };
    }
    return {
      output: null,
      error: `La asociación "${assoc.code}" solicita la versión v${assoc.configuredOutputVersion} de la salida "${byIdOnly.code}", pero esa versión no existe (el registro referenciado "${assoc.configuredOutputId}" tiene versión v${byIdOnly.version}). No se permite ejecutar silenciosamente otra versión.`,
    };
  }

  return {
    output: null,
    error: `La salida configurada "${assoc.configuredOutputId}" (v${assoc.configuredOutputVersion}) referenciada por la asociación "${assoc.code}" no existe.`,
  };
}

export function resolveAssociationCountryContext(
  format: RegulatoryFormat,
  output?: ConfiguredOutput,
  explicitCountry?: string
): string {
  if (explicitCountry && explicitCountry !== 'ALL') {
    return explicitCountry;
  }
  const isMultiRegulatorOutput =
    !output ||
    output.jurisdiction === 'Multirregulador' ||
    (output.regulator || '').toLowerCase().includes('multirregulador');
  if (isMultiRegulatorOutput) {
    return format.country || format.jurisdiction;
  }
  return output.jurisdiction;
}

/**
 * Validates all preconditions before adopting a new output revision in a FormatOutputAssociation:
 * 1. Logical identity (same output code / revision family)
 * 2. Exact version existence
 * 3. Lifecycle status (blocks adopting a Borrador/En revisión/Descontinuada revision on an Activa association)
 * 4. Technical & regulatory compatibility via validateAssociationContext
 * 5. Consumer isolation (identifies sibling consumer associations that remain on their current version)
 */
export function validateVersionAdoptionInAssociation(params: {
  association: FormatOutputAssociation;
  newVersion: string;
  targetOutputId?: string;
  configuredOutputs: ConfiguredOutput[];
  regulatoryFormats: RegulatoryFormat[];
  transmissionTypes: TransmissionType[];
  outputTypes: OutputType[];
  existingAssociations: FormatOutputAssociation[];
}): {
  canAdopt: boolean;
  targetOutput: ConfiguredOutput | null;
  blockers: string[];
  warnings: string[];
  preservedConsumers: FormatOutputAssociation[];
} {
  const {
    association,
    newVersion,
    targetOutputId,
    configuredOutputs,
    regulatoryFormats,
    transmissionTypes,
    outputTypes,
    existingAssociations,
  } = params;

  const blockers: string[] = [];
  const warnings: string[] = [];

  const currentOutput = configuredOutputs.find((o) => o.id === association.configuredOutputId);
  if (!currentOutput) {
    blockers.push(
      `La asociación "${association.code}" referencia una salida base inexistente (${association.configuredOutputId}).`
    );
  }

  // Resolve candidate target output by explicit ID + version or within the same logical family
  let targetOutput: ConfiguredOutput | null = null;
  if (targetOutputId) {
    targetOutput =
      configuredOutputs.find((o) => o.id === targetOutputId && o.version === newVersion) ||
      configuredOutputs.find((o) => o.id === targetOutputId) ||
      null;
  } else if (currentOutput) {
    targetOutput =
      configuredOutputs.find(
        (o) =>
          o.version === newVersion &&
          areOutputsInSameLogicalFamily(o, currentOutput)
      ) || null;
  }

  if (!targetOutput) {
    blockers.push(
      `No existe ninguna revisión con versión v${newVersion} que comparta la identidad lógica de la salida "${currentOutput?.code || association.configuredOutputId}".`
    );
  } else {
    // 1. Verify logical identity
    if (currentOutput && !areOutputsInSameLogicalFamily(currentOutput, targetOutput)) {
      blockers.push(
        `Incompatibilidad de identidad lógica: La salida "${targetOutput.code}" (v${targetOutput.version}) no es una revisión de "${currentOutput.code}" (${currentOutput.id}). Use una nueva asociación si desea cambiar a otra salida independiente o variante.`
      );
    }

    // 2. Verify exact version match
    if (targetOutput.version !== newVersion) {
      blockers.push(
        `Discrepancia de versión: Se solicitó adoptar v${newVersion}, pero el registro seleccionado (${targetOutput.id}) corresponde a v${targetOutput.version}.`
      );
    }

    // 3. Verify lifecycle status (Borrador/En revisión/Descontinuada cannot be adopted into an Activa operational association)
    if (association.status === 'Activa') {
      if (targetOutput.status === 'Borrador') {
        blockers.push(
          `Estado no elegible para operación activa: La revisión "${targetOutput.code}" v${targetOutput.version} está en estado "Borrador". Apruebe o publique la revisión antes de adoptarla en la asociación activa "${association.code}".`
        );
      } else if (targetOutput.status === 'En revisión') {
        blockers.push(
          `Estado pendiente de aprobación: La revisión "${targetOutput.code}" v${targetOutput.version} está "En revisión". Debe pasar a estado "Aprobada" o "Publicada" antes de adoptarse en la asociación activa "${association.code}".`
        );
      } else if (targetOutput.status === 'Descontinuada') {
        blockers.push(
          `Revisión descontinuada: La versión "${targetOutput.code}" v${targetOutput.version} está "Descontinuada" y no puede adoptarse en la asociación activa "${association.code}".`
        );
      }
    }

    // 4. Verify compatibility via validateAssociationContext
    const format = regulatoryFormats.find((f) => f.id === association.formatId);
    const transmissionType = transmissionTypes.find((t) => t.id === association.transmissionTypeId);
    const outputType = outputTypes.find((t) => t.id === targetOutput!.outputTypeId);

    if (format) {
      const contextCountry = resolveAssociationCountryContext(format, targetOutput);
      const proposedStatus =
        association.status === 'Retirada' ? 'Borrador' : association.status;
      const ctxValidation = validateAssociationContext({
        format,
        transmissionType,
        configuredOutput: targetOutput,
        outputType,
        entityType: association.entityTypeScope,
        country: contextCountry,
        existingAssociations,
        currentAssociationId: association.id,
        proposedStatus,
        proposedModality: association.modality,
        proposedEnvironment: association.environment,
        proposedValidFrom: association.validFrom,
        proposedValidTo: association.validTo,
      });

      if (!ctxValidation.isValid || (association.status === 'Activa' && !ctxValidation.canActivate)) {
        blockers.push(...ctxValidation.blockers);
      }
      warnings.push(...ctxValidation.warnings);
    } else {
      blockers.push(`El formato regulatorio (${association.formatId}) asociado a "${association.code}" no existe.`);
    }
  }

  // 5. Identify sibling consumer associations that must remain untouched
  const refOutput = targetOutput || currentOutput;
  const preservedConsumers = existingAssociations.filter((a) => {
    if (a.id === association.id) return false;
    if (!refOutput) return a.configuredOutputId === association.configuredOutputId;
    const assocOut = configuredOutputs.find((o) => o.id === a.configuredOutputId);
    return assocOut
      ? areOutputsInSameLogicalFamily(assocOut, refOutput)
      : a.configuredOutputId === association.configuredOutputId;
  });

  return {
    canAdopt: blockers.length === 0 && targetOutput !== null,
    targetOutput,
    blockers,
    warnings,
    preservedConsumers,
  };
}

/**
 * Analyzes impact of modifying or creating a new version of a shared ConfiguredOutput.
 */
export function analyzeVersionImpact(params: {
  output: ConfiguredOutput;
  previousFields?: StructureField[];
  associations: FormatOutputAssociation[];
  formats: RegulatoryFormat[];
  allOutputs?: ConfiguredOutput[];
}): {
  affectedAssociations: FormatOutputAssociation[];
  affectedFormats: RegulatoryFormat[];
  structuralChanges: string[];
  requiresConsumerReview: boolean;
} {
  const { output, previousFields, associations, formats, allOutputs } = params;
  const familyOutputIds = new Set<string>([output.id]);
  if (output.derivationType === 'Revisión' && output.baseOutputId) {
    familyOutputIds.add(output.baseOutputId);
  }
  if (output.previousRevisionId) {
    familyOutputIds.add(output.previousRevisionId);
  }
  if (allOutputs) {
    for (const candidate of allOutputs) {
      if (areOutputsInSameLogicalFamily(candidate, output)) {
        familyOutputIds.add(candidate.id);
      }
    }
  }
  const affectedAssociations = associations.filter((a) =>
    familyOutputIds.has(a.configuredOutputId)
  );
  const formatIds = new Set(affectedAssociations.map((a) => a.formatId));
  const affectedFormats = formats.filter((f) => formatIds.has(f.id));

  const structuralChanges: string[] = [];
  if (previousFields) {
    const prevMap = new Map(previousFields.map((f) => [f.technicalName, f]));
    const currMap = new Map(output.fields.map((f) => [f.technicalName, f]));

    for (const [name, curr] of currMap.entries()) {
      const prev = prevMap.get(name);
      if (!prev) {
        structuralChanges.push(`Campo agregado: ${curr.technicalName} (${curr.dataType}, long. ${curr.length})`);
      } else {
        if (prev.length !== curr.length) {
          structuralChanges.push(
            `Cambio de longitud en ${name}: ${prev.length} -> ${curr.length} ${curr.lengthUnit}`
          );
        }
        if (prev.dataType !== curr.dataType || prev.precision !== curr.precision || prev.scale !== curr.scale) {
          structuralChanges.push(
            `Cambio de tipo/precisión en ${name}: ${prev.dataType}(${prev.precision ?? '-'},${prev.scale ?? '-'}) -> ${curr.dataType}(${curr.precision ?? '-'},${curr.scale ?? '-'})`
          );
        }
        if (prev.required !== curr.required) {
          structuralChanges.push(
            `Cambio de obligatoriedad en ${name}: ${prev.required ? 'Requerido' : 'Opcional'} -> ${curr.required ? 'Requerido' : 'Opcional'}`
          );
        }
      }
    }

    for (const [name] of prevMap.entries()) {
      if (!currMap.has(name)) {
        structuralChanges.push(`Campo eliminado: ${name}`);
      }
    }
  }

  return {
    affectedAssociations,
    affectedFormats,
    structuralChanges,
    requiresConsumerReview: affectedAssociations.length > 0,
  };
}

/**
 * Infers source structure fields from a sample delimited/CSV or JSON file.
 * - Preserves strings with leading zeros (e.g. "000123") as 'Texto'.
 * - Flags ambiguous dates (dd/MM/yyyy vs MM/dd/yyyy) and decimal/thousand separators before converting.
 * - Never deduces mandatory/regulatory length/unique key from complete sample rows.
 * - Never creates fictitious data batches when importing structure.
 */
export function inferSourceStructureFromSampleText(params: {
  rawText: string;
  delimiter?: ';' | ',' | '|' | '\t' | 'Auto';
  headerRowIndex?: number; // 1-indexed
  sectionName?: string;
}): {
  detectedDelimiter: string;
  inferredFields: DataContractField[];
  samplePreviewRows: Record<string, string>[];
  ambiguityWarnings: string[];
  inferenceDisclaimer: string;
} {
  const { rawText, delimiter = 'Auto', headerRowIndex = 1, sectionName = 'Detalle' } = params;
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      detectedDelimiter: ';',
      inferredFields: [],
      samplePreviewRows: [],
      ambiguityWarnings: ['El archivo de muestra está vacío.'],
      inferenceDisclaimer:
        'De un archivo de muestra no se deduce obligatoriedad normativa, clave única ni longitud oficial.',
    };
  }

  const headerIdx = Math.max(0, Math.min(lines.length - 1, headerRowIndex - 1));
  const headerLine = lines[headerIdx];

  let effectiveDelimiter = delimiter === 'Auto' ? ';' : delimiter;
  if (delimiter === 'Auto') {
    const candidates: Array<';' | ',' | '|' | '\t'> = [';', '|', ',', '\t'];
    let bestCount = -1;
    for (const cand of candidates) {
      const count = headerLine.split(cand).length - 1;
      if (count > bestCount) {
        bestCount = count;
        effectiveDelimiter = cand;
      }
    }
  }

  const rawHeaders = headerLine
    .split(effectiveDelimiter)
    .map((h, i) => h.replace(/^['"]|['"]$/g, '').trim() || `campo_${i + 1}`);

  const dataLines = lines.slice(headerIdx + 1, headerIdx + 21);
  const samplePreviewRows: Record<string, string>[] = dataLines.map((line) => {
    const cells = line.split(effectiveDelimiter).map((c) => c.replace(/^['"]|['"]$/g, '').trim());
    const obj: Record<string, string> = {};
    rawHeaders.forEach((h, idx) => {
      obj[h] = cells[idx] ?? '';
    });
    return obj;
  });

  const ambiguityWarnings: string[] = [];

  const inferredFields: DataContractField[] = rawHeaders.map((colName) => {
    const values = samplePreviewRows.map((r) => r[colName] ?? '').filter((v) => v !== '');
    const sampleVal = values[0] ?? '';

    let inferredType: DataContractField['dataType'] = 'Texto';
    let formatWarning: string | undefined;

    if (values.length > 0) {
      // 1. Leading zeros check: NEVER convert "000123" to Entero!
      const leadingZeroVal = values.find((v) => /^0\d+$/.test(v));
      if (leadingZeroVal) {
        inferredType = 'Texto';
        formatWarning = `Conservado como Texto para no perder ceros a la izquierda detectados en la muestra (ej. "${leadingZeroVal}").`;
        ambiguityWarnings.push(`${colName}: ${formatWarning}`);
      } else if (values.every((v) => /^(true|false|si|no|s|n)$/i.test(v))) {
        inferredType = 'Booleano';
      } else if (
        values.every(
          (v) =>
            /^\d{4}-\d{2}-\d{2}$/.test(v) ||
            /^\d{2}\/\d{2}\/\d{4}$/.test(v) ||
            /^\d{2}-\d{2}-\d{4}$/.test(v)
        )
      ) {
        inferredType = 'Fecha';
        // Check dd/MM/yyyy vs MM/dd/yyyy ambiguity
        const slashDates = values.filter((v) => /^\d{2}\/\d{2}\/\d{4}$/.test(v));
        if (slashDates.length > 0) {
          const allPartsLe12 = slashDates.every((v) => {
            const [p1, p2] = v.split('/').map(Number);
            return p1 <= 12 && p2 <= 12;
          });
          if (allPartsLe12) {
            formatWarning = `Formato de fecha ambiguo en muestra ("${slashDates[0]}": puede ser dd/MM/aaaa o MM/dd/aaaa). Confirme la máscara antes de convertir.`;
            ambiguityWarnings.push(`${colName}: ${formatWarning}`);
          }
        }
      } else if (values.every((v) => /^-?[1-9]\d*$/.test(v) || v === '0')) {
        inferredType = 'Entero';
      } else if (
        values.every((v) => /^-?\d+([.,]\d+)?$/.test(v) || /^-?\d{1,3}([.,]\d{3})+([.,]\d+)?$/.test(v))
      ) {
        inferredType = 'Decimal';
        const hasMixedSep = values.some(
          (v) => (v.includes('.') && v.includes(',')) || /^\d{1,3}(\.\d{3})+$/.test(v)
        );
        const hasCommaDec = values.some((v) => /,\d+$/.test(v));
        if (hasMixedSep || hasCommaDec) {
          formatWarning = `Separador numérico detectado en muestra ("${sampleVal}"). Confirme separador decimal y de miles antes de convertir.`;
          ambiguityWarnings.push(`${colName}: ${formatWarning}`);
        }
      }
    }

    return {
      name: colName,
      label: colName,
      dataType: inferredType,
      length: Math.max(10, ...values.map((v) => v.length)),
      precision: inferredType === 'Decimal' ? 18 : undefined,
      scale: inferredType === 'Decimal' ? 2 : undefined,
      // Never deduce mandatory (nullable: false) simply because sample rows are non-empty!
      nullable: true,
      lineage: `MUESTRA_CLIENTE.${sectionName.toUpperCase()}.${colName.toUpperCase()}`,
      sampleValues: values.slice(0, 3),
      sectionName,
      propertyOrigin: 'Inferida de muestra (Requiere confirmación)',
      formatWarning,
    };
  });

  return {
    detectedDelimiter: effectiveDelimiter,
    inferredFields,
    samplePreviewRows,
    ambiguityWarnings,
    inferenceDisclaimer:
      'Propiedades inferidas de muestra: que todas las filas del ejemplo tengan dato NO implica obligatoriedad normativa, clave única ni longitud máxima oficial. Al registrar esta estructura no se crean filas de datos ficticias.',
  };
}

/**
 * Evaluates multi-source combinations for Step 3 without allowing silent/implicit joins.
 */
export function evaluateMultiSourceCombination(params: {
  primaryContract: DataContract;
  attachedSources: AttachedOutputSource[];
  allContracts: DataContract[];
  periodo: string;
  entidad?: string;
}): {
  sourceEvaluations: Array<{
    alias: string;
    contractId: string;
    contractName: string;
    targetSection: AttachedOutputSource['targetSection'];
    relationKind: string;
    status: 'Conforme' | 'Secciones independientes (Sin cruce de filas)' | 'Advertencia de cruce' | 'Bloqueo de cruce';
    matchedPrimaryCount: number;
    orphanPrimaryCount: number;
    duplicateSecondaryKeysCount: number;
    resultingRowCount: number;
    diagnostic: string;
  }>;
} {
  const { primaryContract, attachedSources, allContracts, periodo, entidad } = params;
  const primaryResolved = resolveSourceExecutionRows({
    contract: primaryContract,
    periodo,
    entidad,
  });
  const primaryRows = primaryResolved.rows;
  const contractsById = new Map<string, DataContract>(allContracts.map((c) => [c.id, c]));
  contractsById.set(primaryContract.id, primaryContract);

  const sourceEvaluations = attachedSources.map((src, idx) => {
    const contract = contractsById.get(src.dataContractId);
    if (!contract) {
      return {
        alias: src.alias,
        contractId: src.dataContractId,
        contractName: 'Fuente no encontrada',
        targetSection: src.targetSection,
        relationKind: src.combinationRule?.relationType || 'No definida',
        status: 'Bloqueo de cruce' as const,
        matchedPrimaryCount: 0,
        orphanPrimaryCount: primaryRows.length,
        duplicateSecondaryKeysCount: 0,
        resultingRowCount: primaryRows.length,
        diagnostic: `La fuente "${src.dataContractId}" no está disponible en el catálogo.`,
      };
    }

    if (idx === 0 && src.dataContractId === primaryContract.id) {
      return {
        alias: src.alias,
        contractId: contract.id,
        contractName: contract.name,
        targetSection: src.targetSection,
        relationKind: 'Fuente base de sección Detalle',
        status: 'Conforme' as const,
        matchedPrimaryCount: primaryRows.length,
        orphanPrimaryCount: 0,
        duplicateSecondaryKeysCount: 0,
        resultingRowCount: primaryRows.length,
        diagnostic: `Fuente primaria activa con ${primaryRows.length} fila(s) para el periodo ${periodo}.`,
      };
    }

    const secResolved = resolveSourceExecutionRows({
      contract,
      periodo,
      entidad,
      selectedSourceExecutionId: src.selectedExecutionBatchId,
    });
    const secRows = secResolved.rows;
    const relKind = src.combinationRule?.relationType || 'Sin unión (Secciones separadas)';
    const isDetailTarget =
      src.targetSection === 'Detalle' || src.targetSection === 'Todas las secciones';

    if (!isDetailTarget || relKind === 'Sin unión (Secciones separadas)') {
      return {
        alias: src.alias,
        contractId: contract.id,
        contractName: contract.name,
        targetSection: src.targetSection,
        relationKind: 'Sin unión (Secciones separadas)',
        status: 'Secciones independientes (Sin cruce de filas)' as const,
        matchedPrimaryCount: secRows.length,
        orphanPrimaryCount: 0,
        duplicateSecondaryKeysCount: 0,
        resultingRowCount: primaryRows.length,
        diagnostic: `Alimenta la sección "${src.targetSection}" de forma independiente (${secRows.length} fila(s)); no requiere cruzar ni multiplicar registros con Detalle.`,
      };
    }

    if (relKind === 'No soportada (Requiere preparación previa en TÓTAL REPORT®)') {
      return {
        alias: src.alias,
        contractId: contract.id,
        contractName: contract.name,
        targetSection: src.targetSection,
        relationKind: relKind,
        status: 'Bloqueo de cruce' as const,
        matchedPrimaryCount: 0,
        orphanPrimaryCount: primaryRows.length,
        duplicateSecondaryKeysCount: 0,
        resultingRowCount: primaryRows.length,
        diagnostic:
          'Relación marcada como "No soportada": no se puede combinar en la misma sección sin una regla de cruce autorizada.',
      };
    }

    const leftKey = src.combinationRule?.leftKeyField || '';
    const rightKey = src.combinationRule?.rightKeyField || '';
    if (!leftKey || !rightKey) {
      return {
        alias: src.alias,
        contractId: contract.id,
        contractName: contract.name,
        targetSection: src.targetSection,
        relationKind: relKind,
        status: 'Bloqueo de cruce' as const,
        matchedPrimaryCount: 0,
        orphanPrimaryCount: primaryRows.length,
        duplicateSecondaryKeysCount: 0,
        resultingRowCount: primaryRows.length,
        diagnostic:
          'Falta definir la llave primaria o secundaria para combinar en la sección Detalle. El sistema prohíbe cruces implícitos.',
      };
    }

    let matchedPrimaryCount = 0;
    let orphanPrimaryCount = 0;
    let duplicateSecondaryKeysCount = 0;
    let resultingRowCount = 0;

    for (const pRow of primaryRows) {
      const keyVal = String(pRow[leftKey] ?? '').trim();
      const matches = secRows.filter((sRow) => String(sRow[rightKey] ?? '').trim() === keyVal && keyVal !== '');
      if (matches.length === 0) {
        orphanPrimaryCount++;
        resultingRowCount += 1;
      } else {
        matchedPrimaryCount++;
        if (matches.length > 1) {
          duplicateSecondaryKeysCount++;
        }
        resultingRowCount +=
          relKind === '1:N Detalle (Advierte multiplicación de filas)' ? matches.length : 1;
      }
    }

    const hasWarning =
      (relKind === '1:1 Exacta por clave única' &&
        (orphanPrimaryCount > 0 || duplicateSecondaryKeysCount > 0)) ||
      (relKind === '1:N Detalle (Advierte multiplicación de filas)' &&
        resultingRowCount > primaryRows.length);

    return {
      alias: src.alias,
      contractId: contract.id,
      contractName: contract.name,
      targetSection: src.targetSection,
      relationKind: `${relKind} (${leftKey} = ${rightKey})`,
      status: hasWarning ? ('Advertencia de cruce' as const) : ('Conforme' as const),
      matchedPrimaryCount,
      orphanPrimaryCount,
      duplicateSecondaryKeysCount,
      resultingRowCount,
      diagnostic:
        `Cruce explícito por ${leftKey} = ${rightKey}: ${matchedPrimaryCount} coincidencia(s), ${orphanPrimaryCount} huérfano(s) sin pareja y ${duplicateSecondaryKeysCount} clave(s) con múltiples registros secundarios. ` +
        `Filas resultantes en Detalle: ${resultingRowCount}.`,
    };
  });

  return { sourceEvaluations };
}

/**
 * Analyzes the impact of updating or replacing a source DataContract on an output's mapped fields.
 * Marks affected mappings as 'Requiere revisión por cambio en fuente' without silently wiping unaffected mappings.
 */
export function analyzeSourceStructureUpdateImpact(params: {
  fields: StructureField[];
  updatedContract: DataContract;
  previousContractId?: string;
}): {
  updatedFields: StructureField[];
  impactedCount: number;
  preservedCount: number;
  impactedDetails: Array<{
    fieldId: string;
    technicalName: string;
    previousSourceField: string;
    reason: string;
  }>;
} {
  const { fields, updatedContract, previousContractId } = params;
  const targetContractIds = new Set([updatedContract.id, previousContractId].filter(Boolean));
  const contractFieldsByName = new Map(updatedContract.fields.map((f) => [f.name, f]));

  let impactedCount = 0;
  let preservedCount = 0;
  const impactedDetails: Array<{
    fieldId: string;
    technicalName: string;
    previousSourceField: string;
    reason: string;
  }> = [];

  const updatedFields = fields.map((field) => {
    const isTargetingThisSource =
      targetContractIds.has(field.mapping.sourceContractId) || !field.mapping.sourceContractId;

    if (
      !isTargetingThisSource ||
      field.mapping.transformationKind === 'Constante' ||
      field.mapping.transformationKind === 'Variable de contexto' ||
      !field.mapping.sourceField
    ) {
      return field;
    }

    const colName = field.mapping.sourceField;
    const matchedCol = contractFieldsByName.get(colName);

    if (!matchedCol) {
      impactedCount++;
      const reason = `La columna de origen "${colName}" ya no existe en "${updatedContract.name}" (${updatedContract.version}).`;
      impactedDetails.push({
        fieldId: field.id,
        technicalName: field.technicalName,
        previousSourceField: colName,
        reason,
      });
      return {
        ...field,
        mapping: {
          ...field.mapping,
          sourceContractId: updatedContract.id,
          mappingStatus: 'Requiere revisión por cambio en fuente' as const,
          changeImpactNote: reason,
        },
      };
    }

    if (!areTypesCompatible(matchedCol.dataType, field.dataType)) {
      impactedCount++;
      const reason = `El tipo de la columna "${colName}" cambió a "${matchedCol.dataType}" en "${updatedContract.name}" (${updatedContract.version}) y es incompatible con el tipo de salida "${field.dataType}".`;
      impactedDetails.push({
        fieldId: field.id,
        technicalName: field.technicalName,
        previousSourceField: colName,
        reason,
      });
      return {
        ...field,
        mapping: {
          ...field.mapping,
          sourceContractId: updatedContract.id,
          mappingStatus: 'Requiere revisión por cambio en fuente' as const,
          changeImpactNote: reason,
        },
      };
    }

    preservedCount++;
    return {
      ...field,
      mapping: {
        ...field.mapping,
        sourceContractId: updatedContract.id,
        changeImpactNote: undefined,
      },
    };
  });

  return {
    updatedFields,
    impactedCount,
    preservedCount,
    impactedDetails,
  };
}

/**
 * Audits Colombia (Excel) and Perú (Image) catalog entries for:
 * - Duplicate format codes across countries or organisms (e.g. 410 in DIAN Colombia vs 410 in SBS Perú)
 * - Catalog anomalies (empty code, "MENSUAL" in code column, "EXÓGENA" in periodicity column)
 * - Separation between registered catalog entry and actual data structure availability
 */
export function auditCatalogImportEntries(entries: CatalogSourceFormatEntry[]): {
  totalEntries: number;
  withStructureCount: number;
  pendingStructureCount: number;
  sharedCodeGroups: Array<{
    formatCode: string;
    entries: Array<{ id: string; country: string; regulatorOrOrganism: string; reportName: string }>;
  }>;
  anomalies: Array<{
    entryId: string;
    country: string;
    regulatorOrOrganism: string;
    formatCode: string;
    reportName: string;
    issue: string;
  }>;
} {
  let withStructureCount = 0;
  let pendingStructureCount = 0;
  const byCode = new Map<string, CatalogSourceFormatEntry[]>();
  const anomalies: Array<{
    entryId: string;
    country: string;
    regulatorOrOrganism: string;
    formatCode: string;
    reportName: string;
    issue: string;
  }> = [];

  for (const entry of entries) {
    if (
      entry.catalogStatus === 'Estructura disponible' ||
      entry.catalogStatus === 'Estructura y datos disponibles' ||
      Boolean(entry.linkedDataContractId)
    ) {
      withStructureCount++;
    } else {
      pendingStructureCount++;
    }

    const cleanCode = (entry.formatCode || '').trim();
    if (cleanCode) {
      const list = byCode.get(cleanCode) || [];
      list.push(entry);
      byCode.set(cleanCode, list);
    }

    if (!cleanCode) {
      anomalies.push({
        entryId: entry.id,
        country: entry.country,
        regulatorOrOrganism: entry.regulatorOrOrganism,
        formatCode: '(Vacío)',
        reportName: entry.reportName,
        issue:
          entry.catalogAnomalies?.[0] ||
          'Código vacío en el archivo de catálogo; requiere revisión humana sin inventar código.',
      });
    } else if (/^(MENSUAL|TRIMESTRAL|ANUAL|SEMANAL|DIARIA)$/i.test(cleanCode)) {
      anomalies.push({
        entryId: entry.id,
        country: entry.country,
        regulatorOrOrganism: entry.regulatorOrOrganism,
        formatCode: cleanCode,
        reportName: entry.reportName,
        issue:
          entry.catalogAnomalies?.[0] ||
          `Valor de periodicidad ("${cleanCode}") detectado en la columna Código del Excel.`,
      });
    } else if (
      !/^(Mensual|Trimestral|Semestral|Anual|Diaria|Semanal|Bimestral|Eventual)$/i.test(
        (entry.periodicity || '').trim()
      )
    ) {
      anomalies.push({
        entryId: entry.id,
        country: entry.country,
        regulatorOrOrganism: entry.regulatorOrOrganism,
        formatCode: cleanCode,
        reportName: entry.reportName,
        issue:
          entry.catalogAnomalies?.[0] ||
          `Valor atípico ("${entry.periodicity}") en la columna Periodicidad del catálogo.`,
      });
    } else if (entry.catalogAnomalies && entry.catalogAnomalies.length > 0) {
      anomalies.push({
        entryId: entry.id,
        country: entry.country,
        regulatorOrOrganism: entry.regulatorOrOrganism,
        formatCode: cleanCode,
        reportName: entry.reportName,
        issue: entry.catalogAnomalies[0],
      });
    }
  }

  const sharedCodeGroups: Array<{
    formatCode: string;
    entries: Array<{ id: string; country: string; regulatorOrOrganism: string; reportName: string }>;
  }> = [];

  for (const [code, list] of byCode.entries()) {
    if (list.length > 1) {
      sharedCodeGroups.push({
        formatCode: code,
        entries: list.map((e) => ({
          id: e.id,
          country: e.country,
          regulatorOrOrganism: e.regulatorOrOrganism,
          reportName: e.reportName,
        })),
      });
    }
  }

  return {
    totalEntries: entries.length,
    withStructureCount,
    pendingStructureCount,
    sharedCodeGroups,
    anomalies,
  };
}

/**
 * Filter criteria for destination regulatory formats
 */
export interface FormatFilterCriteria {
  country?: string;
  entityType?: string; // e.g. "Establecimientos Bancarios" or "ALL"
  regulator?: string; // e.g. "SFC", "DIAN", "SBS Perú", or "ALL"
  periodicity?: string; // e.g. "Mensual", "Trimestral", or "ALL"
  reportingModality?: 'ALL' | 'Periódico' | 'Por evento';
  lifecycleStatus?: 'ALL' | FormatLifecycleStatus;
  classificationStatus?:
    | 'ALL'
    | 'Clasificado y validado'
    | 'Pendiente de clasificación'
    | 'Con observaciones de aplicabilidad';
  normativeAvailability?:
    | 'ALL'
    | 'Vigente'
    | 'Por entrar en vigencia'
    | 'Histórico / En revisión'
    | 'Pendiente de especificación';
  searchQuery?: string;
}

export interface FilterRegulatoryFormatsResult {
  filtered: RegulatoryFormat[];
  totalInCountry: number;
  applicableCount: number;
  pendingClassificationCount: number;
  withObservationsCount: number;
  hasActiveFilters: boolean;
}

/**
 * Filters regulatory formats based on independent and combinable dimensions:
 * Country, Receiving Organism, Reporting Entity Type, Format/Annex, Version/Validity,
 * Periodicity, Reporting Modality, Lifecycle Status, Classification Status, and text search.
 */
export function filterRegulatoryFormats(
  formats: RegulatoryFormat[],
  criteria: FormatFilterCriteria
): FilterRegulatoryFormatsResult {
  const country = criteria.country || 'ALL';
  const entityType = criteria.entityType || 'ALL';
  const regulator = criteria.regulator || 'ALL';
  const periodicity = criteria.periodicity || 'ALL';
  const reportingModality = criteria.reportingModality || 'ALL';
  const lifecycleStatus = criteria.lifecycleStatus || 'ALL';
  const classificationStatus = criteria.classificationStatus || 'ALL';
  const normativeAvailability = criteria.normativeAvailability || 'ALL';
  const query = (criteria.searchQuery || '').trim().toLowerCase();

  // First partition by country
  const countryFormats = formats.filter((f) => {
    if (country === 'ALL') return true;
    return f.jurisdiction === country || f.country === country;
  });

  const totalInCountry = countryFormats.length;

  let applicableCount = 0;
  let pendingClassificationCount = 0;
  let withObservationsCount = 0;

  countryFormats.forEach((f) => {
    if (f.classificationStatus === 'Pendiente de clasificación') {
      pendingClassificationCount++;
    } else if (f.classificationStatus === 'Con observaciones de aplicabilidad') {
      withObservationsCount++;
    }

    if (entityType === 'ALL' || f.applicableEntityTypes.includes(entityType)) {
      applicableCount++;
    }
  });

  const filtered = countryFormats.filter((f) => {
    // Entity Type filter
    if (entityType !== 'ALL') {
      const isExplicitlyApplicable = f.applicableEntityTypes.includes(entityType);
      const isPending = f.classificationStatus === 'Pendiente de clasificación';
      if (classificationStatus === 'Clasificado y validado' && !isExplicitlyApplicable) {
        return false;
      }
      if (!isExplicitlyApplicable && !isPending) {
        return false;
      }
    }

    // Regulator filter
    if (regulator !== 'ALL') {
      const regPrefix = regulator.split(' - ')[0].trim().toLowerCase();
      const fmtReg = f.regulator.trim().toLowerCase();
      if (
        f.regulator !== regulator &&
        !fmtReg.startsWith(regPrefix) &&
        !regulator.toLowerCase().startsWith(fmtReg)
      ) {
        return false;
      }
    }

    // Periodicity filter
    if (periodicity !== 'ALL' && f.periodicity !== periodicity) {
      return false;
    }

    // Reporting modality filter
    if (reportingModality !== 'ALL') {
      const effectiveModality = f.reportingModality || 'Periódico';
      if (effectiveModality !== reportingModality) {
        return false;
      }
    }

    // Lifecycle status filter
    if (lifecycleStatus !== 'ALL') {
      const effectiveLifecycle: FormatLifecycleStatus =
        f.lifecycleStatus ||
        (f.classificationStatus === 'Pendiente de clasificación'
          ? 'Pendiente de validación'
          : 'Activo');
      if (effectiveLifecycle !== lifecycleStatus) {
        return false;
      }
    }

    // Classification status filter
    if (classificationStatus !== 'ALL' && f.classificationStatus !== classificationStatus) {
      return false;
    }

    // Normative availability filter
    if (
      normativeAvailability !== 'ALL' &&
      f.normativeAvailability !== normativeAvailability
    ) {
      return false;
    }

    // Search query
    if (query) {
      const matchCode = f.code.toLowerCase().includes(query);
      const matchInternalCode = (f.internalCode || '').toLowerCase().includes(query);
      const matchName = f.name.toLowerCase().includes(query);
      const matchInternal = (f.internalNumberPeru || '').toLowerCase().includes(query);
      const matchAnnex = (f.annexOrFormLabelPeru || '').toLowerCase().includes(query);
      const matchReg = f.regulator.toLowerCase().includes(query);
      const matchIssuer = (f.issuingOrganism || '').toLowerCase().includes(query);
      const matchObligation = (f.obligation || '').toLowerCase().includes(query);
      if (
        !matchCode &&
        !matchInternalCode &&
        !matchName &&
        !matchInternal &&
        !matchAnnex &&
        !matchReg &&
        !matchIssuer &&
        !matchObligation
      ) {
        return false;
      }
    }

    return true;
  });

  const hasActiveFilters =
    country !== 'ALL' ||
    entityType !== 'ALL' ||
    regulator !== 'ALL' ||
    periodicity !== 'ALL' ||
    reportingModality !== 'ALL' ||
    lifecycleStatus !== 'ALL' ||
    classificationStatus !== 'ALL' ||
    normativeAvailability !== 'ALL' ||
    query.length > 0;

  return {
    filtered,
    totalInCountry,
    applicableCount,
    pendingClassificationCount,
    withObservationsCount,
    hasActiveFilters,
  };
}

/**
 * Result of validating an association between a format, transmission type, and configured output.
 */
export interface AssociationValidationResult {
  isValid: boolean;
  canActivate: boolean;
  blockers: string[];
  warnings: string[];
  pendingChecks: string[];
  summary: string;
}

/**
 * Validates the operational and technical compatibility of associating an output with a format and transmission.
 * Enforces anti-regression, duplicate checking, and prevents activating associations on unclassified formats.
 */
export function validateAssociationContext(params: {
  format: RegulatoryFormat;
  transmissionType?: TransmissionType;
  configuredOutput?: ConfiguredOutput;
  outputType?: OutputType;
  entityType?: string;
  country?: string;
  existingAssociations: FormatOutputAssociation[];
  currentAssociationId?: string;
  proposedStatus: 'Activa' | 'Instalada sin activar' | 'Borrador';
  proposedModality: 'Inicial' | 'Corrección' | 'Reemplazo';
  proposedEnvironment: 'QA' | 'Producción';
  proposedValidFrom?: string;
  proposedValidTo?: string;
}): AssociationValidationResult {
  const {
    format,
    transmissionType,
    configuredOutput,
    outputType,
    entityType,
    country,
    existingAssociations,
    currentAssociationId,
    proposedStatus,
    proposedModality,
    proposedEnvironment,
    proposedValidFrom,
    proposedValidTo,
  } = params;

  const blockers: string[] = [];
  const warnings: string[] = [];
  const pendingChecks: string[] = [];

  const isIsoDate = (v?: string): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()));

  // 1. Country / jurisdiction match check
  if (country && format.jurisdiction !== country && format.country !== country) {
    blockers.push(
      `Incompatibilidad de país: El formato pertenece a ${format.jurisdiction}, pero el contexto seleccionado es ${country}.`
    );
  }

  // 2. Entity type applicability and classification status
  if (format.classificationStatus === 'Pendiente de clasificación') {
    if (proposedStatus === 'Activa') {
      blockers.push(
        `Formato pendiente de clasificación: La referencia normativa "${format.name}" aún no tiene validada su aplicabilidad institucional. No se puede activar operativamente hasta que un administrador valide los tipos de entidad a los que aplica.`
      );
    } else {
      warnings.push(
        `Formato pendiente de clasificación: Se puede guardar la asociación en estado "${proposedStatus}" para avanzar en el diseño, pero requerirá validación antes de su activación en Producción.`
      );
    }
    pendingChecks.push('Validación administrativa de aplicabilidad institucional');
  } else if (
    entityType &&
    entityType !== 'ALL' &&
    !format.applicableEntityTypes.includes(entityType)
  ) {
    blockers.push(
      `Incompatibilidad institucional: El formato "${format.code || format.name}" no está clasificado como aplicable para "${entityType}". Tipos aplicables documentados: ${format.applicableEntityTypes.join(', ')}.`
    );
  }

  // 3. Technical family compatibility
  if (transmissionType && outputType) {
    const isFamilyCompatible = transmissionType.compatibleFamilies.includes(outputType.family);
    if (!isFamilyCompatible) {
      blockers.push(
        `Incompatibilidad técnica de serialización: La transmisión "${transmissionType.name}" admite familias [${transmissionType.compatibleFamilies.join(
          ', '
        )}], pero la salida "${configuredOutput?.code || ''}" es de tipo ${outputType.family}.`
      );
    }

    if (
      format.supportedFamilies &&
      format.supportedFamilies.length > 0 &&
      !format.supportedFamilies.includes(outputType.family)
    ) {
      warnings.push(
        `El formato documenta soporte principal para [${format.supportedFamilies.join(
          ', '
        )}]. La salida usa ${outputType.family}; verifique que el receptor admita esta familia técnica.`
      );
    }
  } else {
    pendingChecks.push('Comprobación de serializador técnico y familia de archivo');
  }

  // 4. Output lifecycle state (Borrador, En revisión, Descontinuada cannot be activated operationally)
  if (configuredOutput) {
    if (configuredOutput.status === 'Borrador') {
      if (proposedStatus === 'Activa') {
        blockers.push(
          `Salida en borrador no activable: La salida "${configuredOutput.code}" (v${configuredOutput.version}) está en estado "Borrador" y no puede activarse operativamente como configuración vigente (${proposedEnvironment}). Guarde la asociación como "Borrador" o "Instalada sin activar" para pruebas controladas, o apruebe y publique primero la salida.`
        );
      } else {
        warnings.push(
          `La salida "${configuredOutput.code}" (v${configuredOutput.version}) está en estado "Borrador". Se vincula como "${proposedStatus}" para diseño y pruebas controladas; requerirá aprobación y publicación antes de activarse como configuración vigente.`
        );
      }
    } else if (configuredOutput.status === 'En revisión') {
      if (proposedStatus === 'Activa') {
        blockers.push(
          `Salida en revisión no activable: La salida "${configuredOutput.code}" (v${configuredOutput.version}) está en estado "En revisión" y no puede activarse operativamente (${proposedEnvironment}). Complete la aprobación y publicación o guárdela como "Instalada sin activar" / "Borrador" para pruebas controladas.`
        );
      } else {
        warnings.push(
          `La salida "${configuredOutput.code}" (v${configuredOutput.version}) está "En revisión". Se conserva como "${proposedStatus}" hasta su aprobación y publicación.`
        );
      }
    } else if (configuredOutput.status === 'Descontinuada') {
      if (proposedStatus === 'Activa') {
        blockers.push(
          `Salida descontinuada: La salida "${configuredOutput.code}" (v${configuredOutput.version}) está en estado "Descontinuada" y no puede activarse como configuración vigente.`
        );
      } else {
        warnings.push(
          `La salida "${configuredOutput.code}" (v${configuredOutput.version}) está en estado "Descontinuada".`
        );
      }
    }
  } else {
    blockers.push('Debe seleccionar una salida configurada para vincular los datos y la estructura.');
  }

  // 4b. Validity date range check
  if (isIsoDate(proposedValidFrom) && isIsoDate(proposedValidTo) && proposedValidTo < proposedValidFrom) {
    blockers.push(
      `Vigencia inválida: La fecha de fin de vigencia (${proposedValidTo}) no puede ser anterior a la fecha de inicio (${proposedValidFrom}).`
    );
  }

  // 5. Duplicate and overlap prevention (considering format, transmission, modality, environment & validity range)
  if (transmissionType && proposedStatus === 'Activa') {
    const startA = isIsoDate(proposedValidFrom) ? proposedValidFrom.trim() : '0000-01-01';
    const endA = isIsoDate(proposedValidTo) ? proposedValidTo.trim() : '9999-12-31';

    const conflicting = existingAssociations.find((a) => {
      if (currentAssociationId && a.id === currentAssociationId) return false;
      if (a.status !== 'Activa') return false;
      const sameKey =
        a.formatId === format.id &&
        a.transmissionTypeId === transmissionType.id &&
        a.modality === proposedModality &&
        a.environment === proposedEnvironment;
      if (!sameKey) return false;

      const startB = isIsoDate(a.validFrom) ? a.validFrom.trim() : '0000-01-01';
      const endB = isIsoDate(a.validTo) ? a.validTo.trim() : '9999-12-31';
      return startA <= endB && startB <= endA;
    });

    if (conflicting) {
      blockers.push(
        `Conflicto de coincidencia única: Ya existe una asociación activa (${conflicting.code}) para el formato "${format.code}", modalidad "${proposedModality}" y ambiente "${proposedEnvironment}" con vigencia solapada (${conflicting.validFrom || 'Inicio'} a ${conflicting.validTo || 'Abierta'}). Para activar esta asociación, desactive la anterior o guárdela como "Instalada sin activar".`
      );
    }
  }

  // 6. Normative availability & Lifecycle status checks
  if (format.lifecycleStatus === 'Inactivo') {
    if (proposedStatus === 'Activa') {
      blockers.push(
        `Formato desactivado: El formato "${format.code || format.name}" se encuentra en estado "Inactivo"${
          format.deactivatedAt ? ` desde ${format.deactivatedAt}` : ''
        }. No se permite activar nuevas asociaciones operativas sobre un formato desactivado.`
      );
    } else {
      warnings.push(
        `El formato está en estado "Inactivo". Se conserva solo para trazabilidad e historial; no podrá activarse en operación a menos que sea reactivado.`
      );
    }
  } else if (format.lifecycleStatus === 'Borrador') {
    if (proposedStatus === 'Activa') {
      blockers.push(
        `Formato en borrador: El formato "${format.code || format.name}" aún se encuentra en estado "Borrador". Debe activar el formato con sus datos y evidencias completos antes de activar una asociación operativa.`
      );
    } else {
      warnings.push(
        `El formato se encuentra en estado "Borrador". Puede guardar la asociación como "${proposedStatus}" durante el diseño preparatorio.`
      );
    }
  }

  if (format.normativeAvailability === 'Por entrar en vigencia') {
    const validFrom = format.specificationValidity?.validFrom || '';
    if (proposedStatus === 'Activa') {
      blockers.push(
        `Vigencia futura: El formato "${format.code || format.name}" tiene inicio de vigencia programado (${validFrom || 'Por entrar en vigencia'}). Se permite asociarlo como "Instalada sin activar" o "Borrador", pero no activarlo operativamente antes de su fecha de entrada en vigor.`
      );
    } else {
      warnings.push(
        `El formato está marcado como "Por entrar en vigencia" (${validFrom}). La asociación quedará preparada para su futura activación.`
      );
    }
  } else if (format.normativeAvailability === 'Histórico / En revisión') {
    warnings.push(
      `El formato se encuentra marcado como "${format.normativeAvailability}". Verifique la vigencia de la circular antes de generar archivos para ente supervisor.`
    );
  }

  const isValid = blockers.length === 0;
  const canActivate =
    isValid &&
    configuredOutput?.status !== 'Borrador' &&
    configuredOutput?.status !== 'En revisión' &&
    configuredOutput?.status !== 'Descontinuada' &&
    format.classificationStatus !== 'Pendiente de clasificación' &&
    format.lifecycleStatus !== 'Inactivo' &&
    format.lifecycleStatus !== 'Borrador' &&
    format.normativeAvailability !== 'Por entrar en vigencia';

  let summary = 'Asociación compatible y lista para registrar.';
  if (blockers.length > 0) {
    summary = `Bloqueada por ${blockers.length} incompatibilidad(es): ${blockers[0]}`;
  } else if (warnings.length > 0) {
    summary = `Válida con ${warnings.length} observación(es): ${warnings[0]}`;
  }

  return {
    isValid,
    canActivate,
    blockers,
    warnings,
    pendingChecks,
    summary,
  };
}

/**
 * Generates TOTALiA contextual recommendations for a destination regulatory format
 */
export function generateTotaliaFormatRecommendations(params: {
  format: RegulatoryFormat;
  configuredOutputs: ConfiguredOutput[];
  outputTypes: OutputType[];
  transmissionTypes: TransmissionType[];
  entityType?: string;
  referenceOutput?: Partial<ConfiguredOutput>;
  associations?: FormatOutputAssociation[];
  dataContracts?: DataContract[];
  allFormats?: RegulatoryFormat[];
}): {
  reusableOutputs: Array<{
    output: ConfiguredOutput;
    matchScore: number;
    matchReason: string;
    suggestedTransmissionId: string;
    structuralAnalysis?: StructuralSimilarityCandidate;
  }>;
  suggestedAction: 'reuse' | 'create_new' | 'validate_classification';
  explanation: string;
  requirementsSummary: string[];
  similarityReport?: StructuralSimilarityReport;
} {
  const {
    format,
    configuredOutputs,
    outputTypes,
    transmissionTypes,
    referenceOutput,
    associations = [],
    dataContracts = [],
    allFormats,
  } = params;

  if (format.classificationStatus === 'Pendiente de clasificación') {
    return {
      reusableOutputs: [],
      suggestedAction: 'validate_classification',
      explanation: `El formato "${format.name}" se encuentra pendiente de clasificación institucional. Para garantizar la integridad normativa, valide los tipos de entidad a los que aplica antes de programar entregas automáticas.`,
      requirementsSummary: [
        'Referencia documental registrada sin tipos de entidad formalmente documentados',
        'Se permite diseñar estructuras y borradores preparatorios',
        'Requiere validación administrativa antes de activación en Producción',
      ],
    };
  }

  const defaultTx =
    transmissionTypes.find((t) => format.enabledTransmissionTypes.includes(t.id)) ||
    transmissionTypes[0];

  const similarityReport = findSimilarReusableOutputs({
    query: {
      name: referenceOutput?.name || format.name,
      purpose: referenceOutput?.purpose || format.description || format.name,
      jurisdiction: referenceOutput?.jurisdiction || format.country || format.jurisdiction,
      regulator: referenceOutput?.regulator || format.regulator,
      preferredFamilies: format.supportedFamilies?.length
        ? format.supportedFamilies
        : defaultTx?.compatibleFamilies,
      outputTypeId: referenceOutput?.outputTypeId,
      composition: referenceOutput?.composition,
      fields: referenceOutput?.fields,
      validationRules: referenceOutput?.validationRules,
      defaultDeliveryChannelId: referenceOutput?.defaultDeliveryChannelId,
      signatureServiceRef: referenceOutput?.signatureServiceRef,
      encryptionPolicy: referenceOutput?.encryptionPolicy,
      dataContractId: referenceOutput?.dataContractId,
    },
    configuredOutputs,
    outputTypes,
    targetFormat: format,
    transmissionTypes,
    associations,
    formats: allFormats && allFormats.length > 0 ? allFormats : [format],
    dataContracts,
    minScore: 30,
  });

  const reusableOutputs: Array<{
    output: ConfiguredOutput;
    matchScore: number;
    matchReason: string;
    suggestedTransmissionId: string;
    structuralAnalysis?: StructuralSimilarityCandidate;
  }> = similarityReport.candidates.map((cand) => {
    const reasons = [
      ...cand.matches.slice(0, 3),
      `Compatibilidad: ${cand.technicalCompatibility}`,
      `Equivalencia normativa: ${cand.normativeEquivalence}`,
    ];
    return {
      output: cand.output,
      matchScore: cand.similarityScore,
      matchReason: reasons.join(' · '),
      suggestedTransmissionId: defaultTx?.id || 'TX-ORDINARIO',
      structuralAnalysis: cand,
    };
  });

  const suggestedAction = reusableOutputs.length > 0 ? 'reuse' : 'create_new';
  const explanation =
    reusableOutputs.length > 0
      ? `Evaluación estructural determinista detectó ${reusableOutputs.length} salida(s) candidata(s) para "${format.code || format.name}". Revise similitud, compatibilidad técnica y equivalencia normativa antes de asociar, derivar variante o crear una nueva definición.`
      : `No se encontraron salidas existentes con similitud estructural o compatibilidad técnica suficiente para este formato. Se sugiere diseñar una nueva salida configurada en Borrador.`;

  const requirementsSummary = [
    `Organismo receptor: ${format.regulator}`,
    ...(format.issuingOrganism ? [`Organismo emisor del instructivo: ${format.issuingOrganism}`] : []),
    `Periodicidad de presentación: ${format.periodicity} (${format.reportingModality || 'Periódico'})`,
    `Vigencia de la especificación: ${format.specificationValidity?.versionLabel || format.normativeVersion} (${format.normativeAvailability})`,
    ...(format.documentedRequirements || []),
  ];

  return {
    reusableOutputs,
    suggestedAction,
    explanation,
    requirementsSummary,
    similarityReport,
  };
}

/**
 * Detects duplicate or conflicting regulatory formats before creation or import.
 * Checks by Country + Receiving Organism + (Official Code, Internal Code, Peru Internal Number, or Normalized Name).
 */
export function checkFormatDuplicateCandidates(
  existingFormats: RegulatoryFormat[],
  candidate: {
    jurisdiction?: string;
    regulator?: string;
    code?: string;
    internalCode?: string;
    internalNumberPeru?: string;
    annexOrFormLabelPeru?: string;
    name?: string;
  },
  excludeFormatId?: string
): {
  hasExactDuplicate: boolean;
  hasWarningCandidates: boolean;
  duplicates: Array<{
    format: RegulatoryFormat;
    severity: 'Bloqueante' | 'Advertencia';
    reason: string;
  }>;
} {
  const duplicates: Array<{
    format: RegulatoryFormat;
    severity: 'Bloqueante' | 'Advertencia';
    reason: string;
  }> = [];

  const candCountry = candidate.jurisdiction || 'Colombia';
  const candReg = (candidate.regulator || '').trim().toLowerCase();
  const candCode = (candidate.code || '').trim().toLowerCase();
  const candInternal = (candidate.internalCode || '').trim().toLowerCase();
  const candPeruNro = (candidate.internalNumberPeru || '').trim().toLowerCase();
  const candName = (candidate.name || '').trim().toLowerCase();

  for (const fmt of existingFormats) {
    if (excludeFormatId && fmt.id === excludeFormatId) continue;

    // 1. Check global internalCode collision
    if (
      candInternal &&
      (fmt.internalCode || fmt.id).trim().toLowerCase() === candInternal
    ) {
      duplicates.push({
        format: fmt,
        severity: 'Bloqueante',
        reason: `Identificador interno duplicado: "${candidate.internalCode}" ya está asignado al formato "${fmt.name}" (${fmt.regulator}).`,
      });
      continue;
    }

    const sameCountry = (fmt.country || fmt.jurisdiction) === candCountry;
    const sameRegulator = fmt.regulator.trim().toLowerCase() === candReg;

    if (sameCountry && sameRegulator) {
      // 2. Same Country + Same Regulator + Same non-empty Official Code
      if (candCode && fmt.code.trim().toLowerCase() === candCode) {
        duplicates.push({
          format: fmt,
          severity: 'Bloqueante',
          reason: `Ya existe un formato con el código oficial "${candidate.code}" para el organismo receptor "${fmt.regulator}" en ${candCountry} ("${fmt.name}").`,
        });
        continue;
      }

      // 3. Same Country + Same Regulator + Same Peru internal number
      if (
        candPeruNro &&
        (fmt.internalNumberPeru || '').trim().toLowerCase() === candPeruNro
      ) {
        duplicates.push({
          format: fmt,
          severity: 'Bloqueante',
          reason: `Ya existe un formato con el Nro Interno "${candidate.internalNumberPeru}" para "${fmt.regulator}" ("${fmt.name}").`,
        });
        continue;
      }

      // 4. Same Country + Same Regulator + Exact or very close name
      if (candName && candName.length >= 5 && fmt.name.trim().toLowerCase() === candName) {
        duplicates.push({
          format: fmt,
          severity: 'Bloqueante',
          reason: `Ya existe un formato con el mismo nombre exacto "${fmt.name}" registrado bajo "${fmt.regulator}".`,
        });
        continue;
      }
    } else if (candCode && fmt.code.trim().toLowerCase() === candCode) {
      // Shared official code across different countries or regulators (e.g. 410 DIAN CO vs 410 SBS PE)
      duplicates.push({
        format: fmt,
        severity: 'Advertencia',
        reason: `Aviso de código compartido: El código "${candidate.code}" también es utilizado por "${fmt.regulator}" (${fmt.jurisdiction} · "${fmt.name}"). Se permite su registro porque difiere el organismo receptor o país, manteniendo un identificador interno independiente.`,
      });
    }
  }

  return {
    hasExactDuplicate: duplicates.some((d) => d.severity === 'Bloqueante'),
    hasWarningCandidates: duplicates.some((d) => d.severity === 'Advertencia'),
    duplicates,
  };
}

/**
 * Evaluates whether a regulatory format can be physically deleted or if it must be deactivated instead.
 * Enforces requirement 4.1: Only allow deleting a format when it has NO associations, NO historical versions used,
 * NO executions/deliveries, and NO other dependencies.
 */
export function evaluateFormatDependencies(params: {
  format: RegulatoryFormat;
  associations: FormatOutputAssociation[];
  executionRuns: ExecutionRun[];
}): {
  canDelete: boolean;
  linkedAssociations: FormatOutputAssociation[];
  activeAssociationsCount: number;
  linkedRuns: ExecutionRun[];
  hasVersionHistoryDependencies: boolean;
  blockingReasons: string[];
  recommendedAction: 'Eliminar formato' | 'Desactivar formato';
  explanation: string;
} {
  const { format, associations, executionRuns } = params;
  const linkedAssociations = associations.filter((a) => a.formatId === format.id);
  const activeAssociationsCount = linkedAssociations.filter((a) => a.status === 'Activa').length;
  const linkedRuns = executionRuns.filter((r) => r.formatId === format.id);
  const versionHistoryCount = (format.versionHistory || []).length;
  const hasVersionHistoryDependencies = versionHistoryCount > 1;

  const blockingReasons: string[] = [];

  if (linkedAssociations.length > 0) {
    blockingReasons.push(
      `Tiene ${linkedAssociations.length} asociación(es) vinculada(s) (${activeAssociationsCount} activa(s)): ${linkedAssociations
        .map((a) => `${a.code} [${a.status}]`)
        .join(', ')}.`
    );
  }

  if (linkedRuns.length > 0) {
    blockingReasons.push(
      `Registra ${linkedRuns.length} ejecución(es) o entrega(s) histórica(s) (${linkedRuns
        .map((r) => r.runCode)
        .join(', ')}).`
    );
  }

  if (hasVersionHistoryDependencies) {
    blockingReasons.push(
      `Posee ${versionHistoryCount} versiones normativas registradas en su historial auditable.`
    );
  }

  const canDelete = blockingReasons.length === 0;
  const recommendedAction = canDelete ? 'Eliminar formato' : 'Desactivar formato';

  const explanation = canDelete
    ? `El formato "${format.code ? `${format.code} · ` : ''}${format.name}" no tiene salidas asociadas, versiones históricas utilizadas ni ejecuciones registradas. Puede eliminarse de forma segura.`
    : `No se permite eliminar físicamente el formato "${format.code ? `${format.code} · ` : ''}${format.name}" porque existen dependencias de trazabilidad (${blockingReasons.join(
        ' '
      )}). Utilice la opción "Desactivar formato" para impedir nuevas asociaciones operativas conservando íntegro el historial.`;

  return {
    canDelete,
    linkedAssociations,
    activeAssociationsCount,
    linkedRuns,
    hasVersionHistoryDependencies,
    blockingReasons,
    recommendedAction,
    explanation,
  };
}

/**
 * Evaluates the impact of editing a regulatory format, distinguishing a descriptive correction
 * from a specification, validity, or applicability change (which requires a new version/revision).
 */
export function evaluateFormatEditImpact(params: {
  original: RegulatoryFormat;
  updated: RegulatoryFormat;
  associations: FormatOutputAssociation[];
  configuredOutputs: ConfiguredOutput[];
}): {
  changeClassification: 'Corrección descriptiva' | 'Cambio de especificación, vigencia o aplicabilidad';
  requiresNewVersion: boolean;
  structuralDiffs: string[];
  descriptiveDiffs: string[];
  impactedAssociations: FormatOutputAssociation[];
  impactedOutputs: ConfiguredOutput[];
  impactWarningSummary: string;
} {
  const { original, updated, associations, configuredOutputs } = params;
  const structuralDiffs: string[] = [];
  const descriptiveDiffs: string[] = [];

  // Check structural / normative specification changes
  if (original.code !== updated.code) {
    structuralDiffs.push(`Código oficial: "${original.code || 'Sin código'}" → "${updated.code || 'Sin código'}"`);
  }
  if (original.regulator !== updated.regulator) {
    structuralDiffs.push(`Organismo receptor: "${original.regulator}" → "${updated.regulator}"`);
  }
  if (original.periodicity !== updated.periodicity) {
    structuralDiffs.push(`Periodicidad: "${original.periodicity}" → "${updated.periodicity}"`);
  }
  if ((original.reportingModality || 'Periódico') !== (updated.reportingModality || 'Periódico')) {
    structuralDiffs.push(
      `Modalidad de reporte: "${original.reportingModality || 'Periódico'}" → "${updated.reportingModality || 'Periódico'}"`
    );
  }
  if (original.normativeVersion !== updated.normativeVersion) {
    structuralDiffs.push(`Versión normativa: "${original.normativeVersion}" → "${updated.normativeVersion}"`);
  }
  if (original.normativeAvailability !== updated.normativeAvailability) {
    structuralDiffs.push(
      `Disponibilidad normativa: "${original.normativeAvailability}" → "${updated.normativeAvailability}"`
    );
  }
  if (
    (original.specificationValidity?.validFrom || '') !==
      (updated.specificationValidity?.validFrom || '') ||
    (original.specificationValidity?.validTo || '') !==
      (updated.specificationValidity?.validTo || '')
  ) {
    structuralDiffs.push(
      `Vigencia: [${original.specificationValidity?.validFrom || '-'} a ${
        original.specificationValidity?.validTo || '-'
      }] → [${updated.specificationValidity?.validFrom || '-'} a ${
        updated.specificationValidity?.validTo || '-'
      }]`
    );
  }

  const origEntities = [...original.applicableEntityTypes].sort().join('|');
  const updEntities = [...updated.applicableEntityTypes].sort().join('|');
  if (origEntities !== updEntities) {
    structuralDiffs.push(
      `Tipos de entidad aplicables: [${original.applicableEntityTypes.join(', ') || 'Sin clasificar'}] → [${
        updated.applicableEntityTypes.join(', ') || 'Sin clasificar'
      }]`
    );
  }

  const origFamilies = [...(original.supportedFamilies || [])].sort().join('|');
  const updFamilies = [...(updated.supportedFamilies || [])].sort().join('|');
  if (origFamilies !== updFamilies) {
    structuralDiffs.push(
      `Familias técnicas admitidas: [${(original.supportedFamilies || []).join(', ')}] → [${(
        updated.supportedFamilies || []
      ).join(', ')}]`
    );
  }

  const origTx = [...original.enabledTransmissionTypes].sort().join('|');
  const updTx = [...updated.enabledTransmissionTypes].sort().join('|');
  if (origTx !== updTx) {
    structuralDiffs.push(
      `Tipos de transmisión habilitados: [${original.enabledTransmissionTypes.join(', ')}] → [${updated.enabledTransmissionTypes.join(', ')}]`
    );
  }

  // Check descriptive changes
  if (original.name !== updated.name) {
    descriptiveDiffs.push(`Nombre del formato actualizado`);
  }
  if (original.description !== updated.description) {
    descriptiveDiffs.push(`Descripción actualizada`);
  }
  if (original.obligation !== updated.obligation) {
    descriptiveDiffs.push(`Referencia normativa / obligación actualizada`);
  }
  if ((original.sourceUrl || '') !== (updated.sourceUrl || '')) {
    descriptiveDiffs.push(`Enlace de soporte actualizado`);
  }
  if ((original.classificationNotes || '') !== (updated.classificationNotes || '')) {
    descriptiveDiffs.push(`Notas de clasificación actualizadas`);
  }

  const requiresNewVersion = structuralDiffs.length > 0;
  const changeClassification = requiresNewVersion
    ? 'Cambio de especificación, vigencia o aplicabilidad'
    : 'Corrección descriptiva';

  const impactedAssociations = associations.filter((a) => a.formatId === original.id);
  const impactedOutputIds = new Set(impactedAssociations.map((a) => a.configuredOutputId));
  const impactedOutputs = configuredOutputs.filter((o) => impactedOutputIds.has(o.id));

  let impactWarningSummary =
    'Corrección descriptiva menor: actualiza los textos informativos conservando el identificador, la versión vigente y las asociaciones.';
  if (requiresNewVersion) {
    impactWarningSummary =
      impactedAssociations.length > 0
        ? `Cambio de especificación/aplicabilidad detectado (${structuralDiffs.length} atributo(s) técnico-normativo(s)). Este ajuste afecta a ${impactedAssociations.length} asociación(es) y ${impactedOutputs.length} salida(s) configurada(s) (${impactedOutputs
            .map((o) => `${o.code} v${o.version}`)
            .join(', ')}). Se registrará una nueva revisión en el historial del formato sin alterar silenciosamente las salidas publicadas.`
        : `Cambio de especificación/aplicabilidad detectado (${structuralDiffs.length} atributo(s)). Se registrará una nueva entrada en el historial de versiones del formato.`;
  }

  return {
    changeClassification,
    requiresNewVersion,
    structuralDiffs,
    descriptiveDiffs,
    impactedAssociations,
    impactedOutputs,
    impactWarningSummary,
  };
}

export interface OrganismSummaryCard {
  organism: ReceivingOrganismDefinition;
  totalFormats: number;
  activeFormats: number;
  pendingClassificationFormats: number;
  inactiveFormats: number;
  associatedOutputsCount: number;
  activeAssociationsCount: number;
  formats: RegulatoryFormat[];
}

/**
 * Computes accurate summaries per receiving organism from the single catalog of formats.
 * Never inflates format counts by historical versions.
 */
export function computeOrganismSummaries(params: {
  organisms: ReceivingOrganismDefinition[];
  formats: RegulatoryFormat[];
  associations: FormatOutputAssociation[];
  countryFilter?: string;
  entityTypeFilter?: string;
}): OrganismSummaryCard[] {
  const {
    organisms,
    formats,
    associations,
    countryFilter = 'ALL',
    entityTypeFilter = 'ALL',
  } = params;

  const filteredOrganisms = organisms.filter(
    (org) => countryFilter === 'ALL' || org.country === countryFilter
  );

  return filteredOrganisms.map((org) => {
    const orgFormats = formats.filter((f) => {
      const fmtCountry = f.country || f.jurisdiction;
      if (fmtCountry !== org.country) return false;
      const sameOrg =
        f.regulator === org.name ||
        f.regulator === org.shortName ||
        f.regulator === org.code ||
        f.regulator.toLowerCase().startsWith(`${org.shortName.toLowerCase()} - `) ||
        org.name.toLowerCase().startsWith(`${f.regulator.toLowerCase()} - `);
      if (!sameOrg) return false;
      if (entityTypeFilter !== 'ALL') {
        return (
          f.applicableEntityTypes.includes(entityTypeFilter) ||
          f.classificationStatus === 'Pendiente de clasificación'
        );
      }
      return true;
    });

    let activeFormats = 0;
    let pendingClassificationFormats = 0;
    let inactiveFormats = 0;

    orgFormats.forEach((f) => {
      const life = f.lifecycleStatus || 'Activo';
      if (life === 'Inactivo') {
        inactiveFormats++;
      } else if (
        f.classificationStatus === 'Pendiente de clasificación' ||
        life === 'Pendiente de validación' ||
        life === 'Borrador'
      ) {
        pendingClassificationFormats++;
      } else {
        activeFormats++;
      }
    });

    const orgFormatIds = new Set(orgFormats.map((f) => f.id));
    const orgAssociations = associations.filter((a) => orgFormatIds.has(a.formatId));
    const activeAssociationsCount = orgAssociations.filter((a) => a.status === 'Activa').length;
    const associatedOutputsCount = new Set(orgAssociations.map((a) => a.configuredOutputId)).size;

    return {
      organism: org,
      totalFormats: orgFormats.length,
      activeFormats,
      pendingClassificationFormats,
      inactiveFormats,
      associatedOutputsCount,
      activeAssociationsCount,
      formats: orgFormats,
    };
  });
}

function stripDiacritics(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Derives a clean, collision-free uppercase output identifier code from a functional output name.
 */
export function buildAutoOutputCode(name: string, existingCodes: string[] = []): string {
  const normalizedSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  const stopWords = new Set(['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y', 'O', 'PARA', 'POR', 'EN', 'CON', 'A']);
  const tokens = stripDiacritics(name)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !stopWords.has(w));

  const coreTokens = tokens.slice(0, 3);
  const rawSlug = coreTokens.length > 0 ? coreTokens.join('-') : 'NUEVA';
  const trimmedSlug = rawSlug.slice(0, 18).replace(/-+$/, '');
  const baseCode = trimmedSlug.startsWith('SAL-') ? trimmedSlug : `SAL-${trimmedSlug}`;

  if (!normalizedSet.has(baseCode)) {
    return baseCode;
  }
  for (let i = 2; i < 100; i++) {
    const candidate = `${baseCode}-${String(i).padStart(2, '0')}`;
    if (!normalizedSet.has(candidate)) {
      return candidate;
    }
  }
  return `${baseCode}-${Date.now().toString().slice(-4)}`;
}

/**
 * Derives a valid snake_case technical field identifier from a human label, avoiding collisions.
 */
export function buildAutoTechnicalName(
  label: string,
  existingTechnicalNames: string[] = []
): string {
  const existingSet = new Set(existingTechnicalNames.map((n) => n.trim().toLowerCase()));
  let slug = stripDiacritics(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!slug) {
    slug = 'campo';
  }
  if (/^\d/.test(slug)) {
    slug = `campo_${slug}`;
  }

  if (!existingSet.has(slug)) {
    return slug;
  }
  for (let i = 2; i < 200; i++) {
    const candidate = `${slug}_${i}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }
  return `${slug}_${Date.now().toString().slice(-4)}`;
}

export interface SmartFieldDefaults {
  length: number;
  physicalType: string;
  precision?: number;
  scale?: number;
  alignment: 'Izquierda' | 'Derecha';
  paddingChar: ' ' | '0' | 'Ninguno';
  formatMask: string;
  avroLogicalType: string;
}

/**
 * Returns coherent physical & formatting defaults for a logical data type and target file family.
 */
export function getSmartFieldDefaults(
  dataType: StructureField['dataType'],
  family: TechnicalFamily
): SmartFieldDefaults {
  const isTxt = family === 'TXT';
  switch (dataType) {
    case 'Fecha':
      return {
        length: 10,
        physicalType: 'DATE',
        alignment: 'Izquierda',
        paddingChar: isTxt ? ' ' : 'Ninguno',
        formatMask: 'dd-MM-yyyy',
        avroLogicalType: 'int (date)',
      };
    case 'Entero':
      return {
        length: 12,
        physicalType: 'BIGINT',
        alignment: 'Derecha',
        paddingChar: isTxt ? '0' : 'Ninguno',
        formatMask: '',
        avroLogicalType: 'long',
      };
    case 'Decimal':
      return {
        length: 18,
        precision: 18,
        scale: 2,
        physicalType: 'DECIMAL(18,2)',
        alignment: 'Derecha',
        paddingChar: isTxt ? '0' : 'Ninguno',
        formatMask: '0.00',
        avroLogicalType: 'bytes (decimal 18,2)',
      };
    case 'Booleano':
      return {
        length: 5,
        physicalType: 'BOOLEAN',
        alignment: 'Izquierda',
        paddingChar: isTxt ? ' ' : 'Ninguno',
        formatMask: '',
        avroLogicalType: 'boolean',
      };
    case 'Catálogo':
      return {
        length: 15,
        physicalType: 'VARCHAR(15)',
        alignment: 'Izquierda',
        paddingChar: isTxt ? ' ' : 'Ninguno',
        formatMask: '',
        avroLogicalType: 'string',
      };
    case 'Registro / Grupo':
      return {
        length: 0,
        physicalType: 'RECORD',
        alignment: 'Izquierda',
        paddingChar: 'Ninguno',
        formatMask: '',
        avroLogicalType: 'record',
      };
    case 'Texto':
    default:
      return {
        length: 30,
        physicalType: 'VARCHAR(30)',
        alignment: 'Izquierda',
        paddingChar: isTxt ? ' ' : 'Ninguno',
        formatMask: '',
        avroLogicalType: 'string',
      };
  }
}

/**
 * Builds a complete StructureField from minimal simplified inputs while auto-filling technical properties.
 */
export function buildSmartStructureField(params: {
  label: string;
  dataType: StructureField['dataType'];
  family: TechnicalFamily;
  existingFields: StructureField[];
  sourceContractId: string;
  required?: boolean;
  customLength?: number;
  lengthUnit?: 'Caracteres' | 'Bytes';
  fieldId?: string;
}): StructureField {
  const {
    label,
    dataType,
    family,
    existingFields,
    sourceContractId,
    required = true,
    customLength,
    lengthUnit = 'Caracteres',
    fieldId,
  } = params;

  const cleanLabel = label.trim() || `Nuevo Campo ${existingFields.length + 1}`;
  const technicalName = buildAutoTechnicalName(
    cleanLabel,
    existingFields.map((f) => f.technicalName)
  );
  const defaults = getSmartFieldDefaults(dataType, family);
  const length =
    typeof customLength === 'number' && customLength > 0 ? customLength : defaults.length;
  const physicalType =
    dataType === 'Texto' || dataType === 'Catálogo'
      ? `VARCHAR(${length})`
      : dataType === 'Decimal'
      ? `DECIMAL(${length},${defaults.scale ?? 2})`
      : defaults.physicalType;

  const lastField = existingFields[existingFields.length - 1];
  const startPosition = lastField
    ? (lastField.startPosition || 1) + Math.max(1, lastField.length)
    : 1;

  return {
    id: fieldId || `FLD-${Date.now().toString(36).toUpperCase()}-${existingFields.length + 1}`,
    technicalName,
    label: cleanLabel,
    description: `Campo ${cleanLabel} configurado desde el asistente`,
    recordSection: 'Detalle',
    order: existingFields.length + 1,
    dataType,
    physicalType,
    length,
    lengthUnit,
    precision: dataType === 'Decimal' ? length : undefined,
    scale: dataType === 'Decimal' ? defaults.scale ?? 2 : undefined,
    required,
    nullable: !required,
    startPosition,
    formatMask: defaults.formatMask,
    defaultValue: '',
    paddingChar: defaults.paddingChar,
    alignment: defaults.alignment,
    overflowRule: 'Bloquear con error',
    protectionClass: 'Parametrizable',
    evidenceState: 'Sustento explícito',
    evidenceSourceRef: 'Configurado en diseñador',
    xmlNodeKind: 'Elemento',
    avroLogicalType: defaults.avroLogicalType,
    mapping: {
      transformationKind: 'Directo',
      sourceContractId,
      sourceField: '',
      expression: '',
      isParameterizedPoint: false,
      emptyTreatment: required ? 'Error bloqueante' : 'Nulo explícito',
      mappingStatus: 'Sin asignar',
    },
  };
}

/**
 * Normalizes field order, sequential fixed-width positions, and family-appropriate padding/alignment.
 */
export function recalculateStructureFieldsForFamily(
  fields: StructureField[],
  family: TechnicalFamily
): StructureField[] {
  const isTxt = family === 'TXT';
  let cursor = 1;
  return fields.map((f, idx) => {
    const isLengthPending =
      (f.length === 0 || f.length === undefined) &&
      Boolean(f.pendingAttributes?.includes('length'));
    const defaults = getSmartFieldDefaults(f.dataType, family);

    if (isLengthPending) {
      return {
        ...f,
        order: idx + 1,
        length: 0,
        startPosition: undefined,
        endPosition: undefined,
        paddingChar: isTxt
          ? f.paddingChar === 'Ninguno'
            ? defaults.paddingChar
            : f.paddingChar
          : 'Ninguno',
      };
    }

    const len = Math.max(1, f.length || 1);
    const start = cursor;
    const end = start + len - 1;
    cursor = end + 1;
    return {
      ...f,
      order: idx + 1,
      startPosition: start,
      endPosition: end,
      paddingChar: isTxt
        ? f.paddingChar === 'Ninguno'
          ? defaults.paddingChar
          : f.paddingChar
        : 'Ninguno',
    };
  });
}

/**
 * Builds a complete, valid ConfiguredOutput in Borrador using smart defaults for quick/simplified creation,
 * while preserving full editability of every technical parameter in Advanced View.
 */
export function buildQuickOutputDefaults(params: {
  name: string;
  outputType: OutputType;
  existingCodes?: string[];
  regulator?: string;
  jurisdiction?: ConfiguredOutput['jurisdiction'];
  description?: string;
  starterMode?: 'single' | 'five' | 'empty';
  customFields?: StructureField[];
  preserveExplicitPositions?: boolean;
  responsibleUser: string;
  defaultContractId?: string;
  defaultChannelId?: string;
  nowDate?: string;
  nowDateTime?: string;
  overrideCode?: string;
  overrideVersion?: string;
  overrideValidFrom?: string;
}): ConfiguredOutput {
  const {
    name,
    outputType,
    existingCodes = [],
    regulator,
    jurisdiction = 'Colombia',
    description,
    starterMode = 'single',
    customFields,
    responsibleUser,
    defaultContractId = 'DC-CARTERA-01',
    defaultChannelId = 'CHAN-MANUAL-01',
    nowDate = '2026-11-09',
    nowDateTime = '2026-11-09 09:00',
    overrideCode,
    overrideVersion,
    overrideValidFrom,
  } = params;

  const cleanName = name.trim() || 'Nueva Salida Regulatoria';
  const cleanCode =
    overrideCode && overrideCode.trim().length > 0
      ? overrideCode.trim().toUpperCase()
      : buildAutoOutputCode(cleanName, existingCodes);
  const cleanRegulator =
    regulator && regulator.trim().length > 0
      ? regulator.trim()
      : jurisdiction === 'Perú'
      ? 'SBS / Ente Supervisor'
      : 'SFC / Ente Supervisor';
  const cleanVersion = overrideVersion?.trim() || '1.0';
  const cleanValidFrom = overrideValidFrom?.trim() || nowDate;
  const cleanDescription =
    description && description.trim().length > 0
      ? description.trim()
      : `Salida ${outputType.family} configurada para ${cleanName} (${cleanRegulator}).`;

  const ext = outputType.extension.replace(/^\./, '').toLowerCase() || outputType.family.toLowerCase();
  const isAvro = outputType.family === 'AVRO';
  const isTxt = outputType.family === 'TXT';
  const isCsv = outputType.family === 'CSV';

  const starterFields: StructureField[] =
    starterMode === 'single'
      ? [
          {
            id: `FLD-${Date.now()}-1`,
            technicalName: 'id_obligacion',
            label: 'ID Obligación',
            description: 'Identificador único de la operación reportada',
            recordSection: 'Detalle',
            order: 1,
            dataType: 'Texto',
            physicalType: 'VARCHAR(12)',
            length: 12,
            lengthUnit: 'Caracteres',
            required: true,
            nullable: false,
            startPosition: 1,
            formatMask: '',
            defaultValue: '',
            paddingChar: isTxt ? '0' : 'Ninguno',
            alignment: isTxt ? 'Derecha' : 'Izquierda',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Definido por usuario',
            xmlNodeKind: 'Elemento',
            avroLogicalType: 'string',
            mapping: {
              transformationKind: 'Directo',
              sourceContractId: defaultContractId,
              sourceField: 'id_obligacion',
              expression: 'id_obligacion',
              isParameterizedPoint: false,
              emptyTreatment: 'Error bloqueante',
              mappingStatus: 'Confirmado por usuario',
            },
          },
        ]
      : [
          {
            id: `FLD-${Date.now()}-1`,
            technicalName: 'fecha_corte',
            label: 'Fecha de Corte',
            description: 'Fecha de corte del periodo reportado',
            recordSection: 'Detalle',
            order: 1,
            dataType: 'Fecha',
            physicalType: 'DATE',
            length: 10,
            lengthUnit: 'Caracteres',
            required: true,
            nullable: false,
            startPosition: 1,
            formatMask: 'dd-MM-yyyy',
            defaultValue: '',
            paddingChar: isTxt ? ' ' : 'Ninguno',
            alignment: 'Izquierda',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Instructivo Regulatorio',
            xmlNodeKind: 'Elemento',
            avroLogicalType: 'int (date)',
            mapping: {
              transformationKind: 'Máscara fecha/número',
              sourceContractId: defaultContractId,
              sourceField: 'fecha_corte',
              expression: 'dd-MM-yyyy',
              isParameterizedPoint: false,
              emptyTreatment: 'Error bloqueante',
              mappingStatus: 'Confirmado por usuario',
            },
          },
          {
            id: `FLD-${Date.now()}-2`,
            technicalName: 'id_obligacion',
            label: 'ID Obligación',
            description: 'Identificador único del contrato u obligación',
            recordSection: 'Detalle',
            order: 2,
            dataType: 'Texto',
            physicalType: 'VARCHAR(6)',
            length: 6,
            lengthUnit: 'Caracteres',
            required: true,
            nullable: false,
            startPosition: 11,
            formatMask: '',
            defaultValue: '',
            paddingChar: isTxt ? '0' : 'Ninguno',
            alignment: 'Derecha',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Instructivo Regulatorio',
            xmlNodeKind: 'Atributo',
            avroLogicalType: 'string',
            mapping: {
              transformationKind: 'Directo',
              sourceContractId: defaultContractId,
              sourceField: 'id_obligacion',
              expression: 'id_obligacion',
              isParameterizedPoint: false,
              emptyTreatment: 'Error bloqueante',
              mappingStatus: 'Confirmado por usuario',
            },
          },
          {
            id: `FLD-${Date.now()}-3`,
            technicalName: 'nombre_cliente',
            label: 'Nombre o Razón Social',
            description: 'Nombre completo del titular de la obligación',
            recordSection: 'Detalle',
            order: 3,
            dataType: 'Texto',
            physicalType: 'VARCHAR(50)',
            length: 50,
            lengthUnit: 'Caracteres',
            required: true,
            nullable: false,
            startPosition: 17,
            formatMask: '',
            defaultValue: '',
            paddingChar: isTxt ? ' ' : 'Ninguno',
            alignment: 'Izquierda',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Instructivo Regulatorio',
            xmlNodeKind: 'Elemento',
            avroLogicalType: 'string',
            mapping: {
              transformationKind: 'Concatenación tipada',
              sourceContractId: defaultContractId,
              sourceField: 'nombre',
              expression: "nombre + ' ' + apellido_1",
              isParameterizedPoint: false,
              emptyTreatment: 'Error bloqueante',
              mappingStatus: 'Confirmado por usuario',
            },
          },
          {
            id: `FLD-${Date.now()}-4`,
            technicalName: 'saldo',
            label: 'Saldo al Corte',
            description: 'Saldo capital en moneda local con 2 decimales',
            recordSection: 'Detalle',
            order: 4,
            dataType: 'Decimal',
            physicalType: 'DECIMAL(16,2)',
            length: 16,
            lengthUnit: 'Caracteres',
            precision: 16,
            scale: 2,
            required: true,
            nullable: false,
            startPosition: 67,
            formatMask: '0.00',
            defaultValue: '0.00',
            paddingChar: isTxt ? '0' : 'Ninguno',
            alignment: 'Derecha',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Instructivo Regulatorio',
            xmlNodeKind: 'Elemento',
            avroLogicalType: 'bytes (decimal 16,2)',
            mapping: {
              transformationKind: 'Directo',
              sourceContractId: defaultContractId,
              sourceField: 'saldo',
              expression: 'saldo',
              isParameterizedPoint: false,
              emptyTreatment: 'Error bloqueante',
              mappingStatus: 'Confirmado por usuario',
            },
          },
          {
            id: `FLD-${Date.now()}-5`,
            technicalName: 'estado_operacion',
            label: 'Estado de la Operación',
            description: 'Estado crediticio de la operación al corte',
            recordSection: 'Detalle',
            order: 5,
            dataType: 'Catálogo',
            physicalType: 'VARCHAR(12)',
            length: 12,
            lengthUnit: 'Caracteres',
            required: true,
            nullable: false,
            startPosition: 83,
            formatMask: '',
            defaultValue: 'VIGENTE',
            paddingChar: isTxt ? ' ' : 'Ninguno',
            alignment: 'Izquierda',
            overflowRule: 'Bloquear con error',
            protectionClass: 'Parametrizable',
            evidenceState: 'Sustento explícito',
            evidenceSourceRef: 'Instructivo Regulatorio',
            xmlNodeKind: 'Elemento',
            avroLogicalType: 'string',
            mapping: {
              transformationKind: 'Directo',
              sourceContractId: defaultContractId,
              sourceField: 'estado_homologado',
              expression: 'estado_homologado',
              isParameterizedPoint: false,
              emptyTreatment: 'Valor predeterminado',
              mappingStatus: 'Confirmado por usuario',
            },
          },
        ];

  const hasExplicitPositions = Boolean(
    customFields &&
      customFields.some(
        (f) => typeof f.startPosition === 'number' && typeof f.endPosition === 'number'
      )
  );

  const fields =
    customFields !== undefined
      ? customFields.length === 0
        ? starterMode === 'empty'
          ? []
          : starterFields
        : params.preserveExplicitPositions || hasExplicitPositions
        ? customFields.map((f, idx) => ({ ...f, order: idx + 1 }))
        : recalculateStructureFieldsForFamily(customFields, outputType.family)
      : starterMode === 'empty'
      ? []
      : starterFields;

  const basePattern = `{entidad}_${cleanCode}_{periodo}_v{version}`;

  const draftOutput: ConfiguredOutput = {
    id: `OUT-${Date.now().toString(36).toUpperCase()}`,
    code: cleanCode,
    name: cleanName,
    purpose: 'Entrega regulatoria configurada desde el asistente',
    jurisdiction,
    regulator: cleanRegulator,
    outputTypeId: outputType.id,
    description: cleanDescription,
    responsibleUser,
    validFrom: cleanValidFrom,
    validTo: 'Abierta',
    version: cleanVersion,
    status: 'Borrador',
    derivationType: 'Original',
    updatedAt: nowDate,
    fingerprint: '',
    composition: {
      fileNamePattern: basePattern,
      extension: ext,
      encoding: isAvro ? 'Binario' : 'UTF-8',
      delimiter: isCsv ? ';' : isTxt ? 'Ancho fijo' : 'N/A',
      decimalSeparator: isCsv ? ',' : '.',
      includeHeader: isCsv || isTxt,
      includeControlTotals: false,
      includeFooter: isTxt,
      packaging: 'Sin empaquetar',
      maxPackageBytes: 52428800,
      emptyDatasetPolicy: 'Producir vacío válido',
      packageMembers: [
        {
          id: `PKG-${Date.now()}`,
          role: 'Principal',
          cardinality: '1..1 (Obligatorio)',
          outputDefinitionId: cleanCode,
          outputVersion: cleanVersion,
          fileNamePattern: `${basePattern}.${ext}`,
          includeInRegulatoryDelivery: true,
          allowRoleMappingOverride: true,
        },
      ],
    },
    dataContractId: defaultContractId,
    fields,
    validationRules: [
      {
        id: `VR-${Date.now()}-1`,
        code: 'VAL-EST-01',
        name: 'Verificación de longitud y obligatoriedad de campos',
        layer: 'Diseño y estructura',
        targetFieldOrRole: 'Todos los campos',
        conditionExpression: 'ALL_REQUIRED_PRESENT() AND NO_FIELD_OVERFLOW()',
        severity: 'Bloqueante',
        isNormativeProtected: false,
        owner: 'Política de salida y entrega',
        diagnosticMessage:
          'Existen campos obligatorios vacíos o valores que exceden la longitud configurada.',
        enabled: true,
      },
    ],
    defaultDeliveryChannelId: defaultChannelId,
    signatureServiceRef: 'KMS-INST-01',
    encryptionPolicy: 'Sin cifrado adicional (TLS canal)',
    sourceDocIds: ['DOC-SFC-01'],
    versionHistory: [],
  };

  const canonicalFingerprint = computeCanonicalOutputFingerprint(draftOutput);
  draftOutput.fingerprint = canonicalFingerprint;
  draftOutput.versionHistory = [
    {
      version: cleanVersion,
      status: 'Borrador',
      createdAt: nowDateTime,
      createdBy: responsibleUser,
      justification: 'Creación inicial desde Salidas configuradas.',
      changesSummary: ['Creación inicial de estructura'],
      fingerprint: canonicalFingerprint,
      derivationKind: 'Creación inicial',
    },
  ];
  return draftOutput;
}

export const NO_REGULATOR_LABEL = 'Sin entidad reguladora (Salida personalizada)';

export interface WizardFormatSelection {
  formatId: string;
  transmissionTypeId: string;
  modality: 'Inicial' | 'Corrección' | 'Reemplazo';
  proposedStatus: 'Activa' | 'Instalada sin activar' | 'Borrador';
}

/**
 * Filters receiving organisms from the shared catalog according to the selected jurisdiction/country.
 */
export function getOrganismsForJurisdiction(
  organisms: ReceivingOrganismDefinition[],
  jurisdiction: ConfiguredOutput['jurisdiction']
): ReceivingOrganismDefinition[] {
  if (jurisdiction === 'Multirregulador') {
    return [...organisms];
  }
  return organisms.filter((org) => org.country === jurisdiction);
}

/**
 * Determines whether a RegulatoryFormat matches a selected regulator/organism name or short code.
 */
export function formatMatchesOrganism(
  format: RegulatoryFormat,
  selectedRegulator: string,
  organisms: ReceivingOrganismDefinition[]
): boolean {
  const normalized = (selectedRegulator || '').trim();
  if (
    !normalized ||
    normalized === 'ALL' ||
    normalized === NO_REGULATOR_LABEL ||
    normalized.toLowerCase().includes('sin entidad reguladora')
  ) {
    return true;
  }

  const targetLower = normalized.toLowerCase();
  const fmtRegLower = (format.regulator || '').trim().toLowerCase();
  if (fmtRegLower === targetLower) return true;

  const matchedOrg = organisms.find(
    (org) =>
      org.name.toLowerCase() === targetLower ||
      org.shortName.toLowerCase() === targetLower ||
      org.code.toLowerCase() === targetLower
  );

  if (matchedOrg) {
    return (
      fmtRegLower === matchedOrg.name.toLowerCase() ||
      fmtRegLower === matchedOrg.shortName.toLowerCase() ||
      fmtRegLower === matchedOrg.code.toLowerCase()
    );
  }

  // Also resolve against full Americas & Europe jurisdiction directory (shortName <-> full name)
  const fmtCountry = format.country || format.jurisdiction;
  for (const jurEntry of AMERICAS_AND_EUROPE_COUNTRIES) {
    if (fmtCountry && jurEntry.country !== fmtCountry) continue;
    const regMatch = jurEntry.regulators.find(
      (r) =>
        r.name.toLowerCase() === targetLower ||
        r.shortName.toLowerCase() === targetLower
    );
    if (regMatch) {
      const rName = regMatch.name.toLowerCase();
      const rShort = regMatch.shortName.toLowerCase();
      if (
        fmtRegLower === rName ||
        fmtRegLower === rShort ||
        fmtRegLower.includes(rShort) ||
        rShort.includes(fmtRegLower)
      ) {
        return true;
      }
    }
  }

  return fmtRegLower.includes(targetLower) || targetLower.includes(fmtRegLower);
}

/**
 * Returns transmission types permitted by a format, prioritizing those compatible with the output technical family.
 */
export function getCompatibleTransmissionsForFormat(
  format: RegulatoryFormat,
  transmissionTypes: TransmissionType[],
  family?: TechnicalFamily
): TransmissionType[] {
  const enabled =
    format.enabledTransmissionTypes && format.enabledTransmissionTypes.length > 0
      ? transmissionTypes.filter((t) => format.enabledTransmissionTypes.includes(t.id))
      : [...transmissionTypes];

  const candidates = enabled.length > 0 ? enabled : [...transmissionTypes];
  if (!family) return candidates;

  return [...candidates].sort((a, b) => {
    const aCompat = a.compatibleFamilies.includes(family) ? 0 : 1;
    const bCompat = b.compatibleFamilies.includes(family) ? 0 : 1;
    return aCompat - bCompat;
  });
}

/**
 * Builds and validates FormatOutputAssociation records for zero, one, or multiple formats chosen in the simplified wizard.
 */
export function buildWizardAssociationRecords(params: {
  selections: WizardFormatSelection[];
  configuredOutput: ConfiguredOutput;
  outputType?: OutputType;
  formats: RegulatoryFormat[];
  transmissionTypes: TransmissionType[];
  existingAssociations: FormatOutputAssociation[];
  entityScope: string;
  entityTypeScope?: string;
  environment: 'QA' | 'Producción';
  deliveryChannelId: string;
  activeUserRole: string;
  nowDate?: string;
}): {
  records: FormatOutputAssociation[];
  skipped: { formatId: string; formatLabel: string; reason: string }[];
} {
  const {
    selections,
    configuredOutput,
    outputType,
    formats,
    transmissionTypes,
    existingAssociations,
    entityScope,
    entityTypeScope,
    environment,
    deliveryChannelId,
    activeUserRole,
    nowDate = '2026-11-10',
  } = params;

  const records: FormatOutputAssociation[] = [];
  const skipped: { formatId: string; formatLabel: string; reason: string }[] = [];
  const accumulatedAssociations = [...existingAssociations];
  const baseTs = Date.now();

  selections.forEach((sel, idx) => {
    const format = formats.find((f) => f.id === sel.formatId);
    if (!format) {
      skipped.push({
        formatId: sel.formatId,
        formatLabel: sel.formatId,
        reason: 'El formato seleccionado no existe en el catálogo actual.',
      });
      return;
    }

    const trans = transmissionTypes.find((t) => t.id === sel.transmissionTypeId);
    const contextCountry: string =
      configuredOutput.jurisdiction === 'Multirregulador'
        ? format.country || format.jurisdiction
        : configuredOutput.jurisdiction;

    const initialValidation = validateAssociationContext({
      format,
      transmissionType: trans,
      configuredOutput,
      outputType,
      country: contextCountry,
      existingAssociations: accumulatedAssociations,
      proposedStatus: sel.proposedStatus,
      proposedModality: sel.modality,
      proposedEnvironment: environment,
      proposedValidFrom: format.specificationValidity?.validFrom || nowDate,
    });

    let effectiveStatus = sel.proposedStatus;
    let effectiveValidation = initialValidation;

    if (sel.proposedStatus === 'Activa' && !initialValidation.canActivate) {
      effectiveStatus =
        format.classificationStatus === 'Pendiente de clasificación' ||
        format.lifecycleStatus === 'Inactivo' ||
        format.lifecycleStatus === 'Borrador' ||
        format.normativeAvailability === 'Por entrar en vigencia'
          ? 'Instalada sin activar'
          : 'Borrador';
      effectiveValidation = validateAssociationContext({
        format,
        transmissionType: trans,
        configuredOutput,
        outputType,
        country: contextCountry,
        existingAssociations: accumulatedAssociations,
        proposedStatus: effectiveStatus,
        proposedModality: sel.modality,
        proposedEnvironment: environment,
        proposedValidFrom: format.specificationValidity?.validFrom || nowDate,
      });
    }

    if (!effectiveValidation.isValid) {
      skipped.push({
        formatId: format.id,
        formatLabel: `${format.code || format.internalCode || format.id} — ${format.name}`,
        reason: effectiveValidation.blockers[0] || 'Contexto de asociación inválido.',
      });
      return;
    }

    const cleanCode = (format.code || format.internalCode || 'FMT').replace(/[^A-Za-z0-9]/g, '');
    const seqNumber = accumulatedAssociations.length + 1;
    const newCode = `ASO-${cleanCode}-${seqNumber}`;

    const record: FormatOutputAssociation = {
      id: `ASO-${baseTs}-${idx + 1}`,
      code: newCode,
      formatId: format.id,
      transmissionTypeId: trans?.id || sel.transmissionTypeId,
      modality: sel.modality,
      configuredOutputId: configuredOutput.id,
      configuredOutputVersion: configuredOutput.version,
      deliveryChannelId,
      daqueProfileId: format.daqueProfileId || 'DAQUE-PROF-01',
      entityScope,
      entityTypeScope,
      environment,
      validFrom: format.specificationValidity?.validFrom || nowDate,
      validTo: 'Abierta',
      status: effectiveStatus,
      parameterOverrides: {
        fileNamePrefix: `${cleanCode}_`,
      },
      updatedAt: nowDate,
      updatedBy: activeUserRole,
    };

    records.push(record);
    accumulatedAssociations.push(record);
  });

  return { records, skipped };
}

// ============================================================================
// INCREMENTO 3 — REUTILIZACIÓN INTELIGENTE, HERENCIA CONTROLADA Y PROTECCIÓN NORMATIVA
// ============================================================================

/**
 * Determines whether a ConfiguredOutput is regulatory (subject to normative governance)
 * vs. a custom non-regulatory output (where artificial normative locks must NOT be applied).
 */
export function isRegulatoryConfiguredOutput(
  output: Pick<ConfiguredOutput, 'regulator' | 'purpose' | 'jurisdiction'>
): boolean {
  const reg = (output.regulator || '').trim();
  const purpose = (output.purpose || '').trim();
  if (!reg) return false;
  if (reg === NO_REGULATOR_LABEL) return false;
  if (/sin organismo|no regulatorio|salida personalizada|uso interno/i.test(reg)) return false;
  if (/salida personalizada no regulatoria/i.test(purpose)) return false;
  return true;
}

const SEMANTIC_CONCEPT_GROUPS: Array<{ concept: string; tokens: string[] }> = [
  { concept: 'fecha_corte', tokens: ['fecha', 'corte', 'periodo', 'date', 'reporte', 'proceso', 'emision'] },
  { concept: 'identificador', tokens: ['identificador', 'id', 'codigo', 'numero', 'nro', 'cuenta', 'operacion', 'obligacion', 'credito', 'contrato', 'rut', 'nit', 'ruc'] },
  { concept: 'titular_nombre', tokens: ['nombre', 'razon', 'social', 'titular', 'cliente', 'deudor', 'entidad', 'tercero', 'denominacion'] },
  { concept: 'monto_saldo', tokens: ['importe', 'saldo', 'monto', 'valor', 'capital', 'cartera', 'cuota', 'total', 'balance', 'deuda', 'provision'] },
  { concept: 'moneda', tokens: ['moneda', 'divisa', 'currency', 'iso', 'cod_moneda'] },
  { concept: 'tasa', tokens: ['tasa', 'interes', 'porcentaje', 'rate', 'spread'] },
  { concept: 'calificacion_riesgo', tokens: ['calificacion', 'riesgo', 'mora', 'dias_mora', 'estado', 'categoria', 'rating'] },
  { concept: 'tipo_documento', tokens: ['tipo_doc', 'tipo_identificacion', 'tipodoc', 'doc_tipo'] },
];

function tokenizeNormalized(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function getSemanticConceptsForTokens(tokens: string[]): Set<string> {
  const concepts = new Set<string>();
  for (const group of SEMANTIC_CONCEPT_GROUPS) {
    if (tokens.some((tok) => group.tokens.some((g) => tok === g || tok.includes(g) || g.includes(tok)))) {
      concepts.add(group.concept);
    }
  }
  return concepts;
}

function computeTokenJaccard(aText: string, bText: string): number {
  const aTokens = new Set(tokenizeNormalized(aText));
  const bTokens = new Set(tokenizeNormalized(bText));
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let inter = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) inter++;
  }
  const union = new Set([...aTokens, ...bTokens]).size;
  return union > 0 ? inter / union : 0;
}

function areFieldTypesCompatibleForReuse(
  queryType: StructureField['dataType'],
  candType: StructureField['dataType']
): boolean {
  if (queryType === candType) return true;
  if ((queryType === 'Entero' && candType === 'Decimal') || (queryType === 'Decimal' && candType === 'Entero')) {
    return true;
  }
  if ((queryType === 'Texto' && candType === 'Catálogo') || (queryType === 'Catálogo' && candType === 'Texto')) {
    return true;
  }
  return false;
}

export interface SimilarOutputQuery {
  excludeOutputId?: string;
  code?: string;
  name?: string;
  purpose?: string;
  jurisdiction?: string;
  regulator?: string;
  outputTypeId?: string;
  family?: TechnicalFamily;
  preferredFamilies?: TechnicalFamily[];
  composition?: Partial<ConfiguredOutput['composition']>;
  fields?: StructureField[];
  validationRules?: ConfiguredOutput['validationRules'];
  defaultDeliveryChannelId?: string;
  signatureServiceRef?: string;
  encryptionPolicy?: ConfiguredOutput['encryptionPolicy'];
  dataContractId?: string;
}

/**
 * Deterministic multi-dimensional structural similarity, technical compatibility,
 * and normative equivalence analyzer for smart output reuse (Incremento 3).
 * Reuses: proposeFieldMappings, analyzeVersionImpact, analyzeSourceStructureUpdateImpact,
 * and validateAssociationContext.
 */
export function findSimilarReusableOutputs(params: {
  query: SimilarOutputQuery;
  configuredOutputs: ConfiguredOutput[];
  outputTypes: OutputType[];
  targetFormat?: RegulatoryFormat;
  transmissionTypes?: TransmissionType[];
  associations?: FormatOutputAssociation[];
  formats?: RegulatoryFormat[];
  dataContracts?: DataContract[];
  minScore?: number;
  semanticNoteFromTotalia?: string;
}): StructuralSimilarityReport {
  const {
    query,
    configuredOutputs,
    outputTypes,
    targetFormat,
    transmissionTypes = [],
    associations = [],
    formats = [],
    dataContracts = [],
    minScore = 25,
    semanticNoteFromTotalia,
  } = params;

  const queryTypeObj = query.outputTypeId
    ? outputTypes.find((t) => t.id === query.outputTypeId)
    : undefined;
  const queryFamily: TechnicalFamily | undefined = query.family || queryTypeObj?.family;
  const queryFields = query.fields || [];
  const queryHasFields = queryFields.length > 0;
  const queryIsRegulatory =
    query.regulator !== undefined || query.purpose !== undefined
      ? isRegulatoryConfiguredOutput({
          regulator: query.regulator || targetFormat?.regulator || '',
          purpose: query.purpose || '',
          jurisdiction: query.jurisdiction || targetFormat?.jurisdiction || '',
        })
      : Boolean(targetFormat);

  const queryContract = query.dataContractId
    ? dataContracts.find((c) => c.id === query.dataContractId)
    : undefined;

  const defaultTx = targetFormat
    ? transmissionTypes.find((t) => targetFormat.enabledTransmissionTypes.includes(t.id)) ||
      transmissionTypes[0]
    : transmissionTypes[0];

  const candidates: StructuralSimilarityCandidate[] = [];

  for (const cand of configuredOutputs) {
    if (query.excludeOutputId && cand.id === query.excludeOutputId) continue;
    const candTypeObj = outputTypes.find((t) => t.id === cand.outputTypeId);
    if (!candTypeObj) continue;

    const matches: string[] = [];
    const differences: string[] = [];
    const restrictions: string[] = [];
    const matchedFields: StructuralFieldMatchPair[] = [];

    // 1. Identity & purpose (0-100)
    const queryIdentityText = [query.name, query.purpose, query.code, query.regulator]
      .filter(Boolean)
      .join(' ');
    const candIdentityText = [cand.name, cand.purpose, cand.code, cand.regulator]
      .filter(Boolean)
      .join(' ');
    const identityOverlap = computeTokenJaccard(queryIdentityText, candIdentityText);
    const sameJurisdiction =
      !query.jurisdiction ||
      cand.jurisdiction === query.jurisdiction ||
      cand.jurisdiction === 'Multirregulador';
    const sameRegulator =
      Boolean(query.regulator) &&
      cand.regulator.trim().toLowerCase() === query.regulator!.trim().toLowerCase();

    let identityScore = Math.round(identityOverlap * 55);
    if (sameJurisdiction && query.jurisdiction) identityScore += 25;
    if (sameRegulator) identityScore += 20;
    identityScore = Math.min(100, identityScore);

    if (sameRegulator) {
      matches.push(`Mismo organismo receptor (${cand.regulator})`);
    } else {
      if (query.regulator) {
        differences.push(
          `Organismo receptor distinto: candidata "${cand.regulator}" vs. solicitado "${query.regulator}"`
        );
      }
      if (sameJurisdiction && query.jurisdiction) {
        matches.push(`Jurisdicción compatible (${cand.jurisdiction})`);
      } else if (query.jurisdiction) {
        differences.push(
          `Jurisdicción distinta: candidata "${cand.jurisdiction}" vs. solicitada "${query.jurisdiction}"`
        );
      }
    }

    // 2. Technical family & serialization properties (0-100)
    let familyScore = 0;
    const familyExact = Boolean(queryFamily && candTypeObj.family === queryFamily);
    const familyPreferred = Boolean(
      !familyExact &&
        query.preferredFamilies &&
        query.preferredFamilies.includes(candTypeObj.family)
    );
    if (familyExact) {
      familyScore += 60;
      matches.push(`Familia técnica exacta (${candTypeObj.family})`);
    } else if (familyPreferred) {
      familyScore += 55;
      matches.push(`Familia técnica aceptada por el formato (${candTypeObj.family})`);
    } else if (!queryFamily && !query.preferredFamilies?.length) {
      familyScore += 45;
    } else {
      differences.push(
        `Familia técnica distinta: candidata ${candTypeObj.family} vs. ${queryFamily || query.preferredFamilies?.join('/')}`
      );
    }

    if (query.composition) {
      let serChecks = 0;
      let serHits = 0;
      if (query.composition.encoding) {
        serChecks++;
        if (cand.composition.encoding === query.composition.encoding) serHits++;
        else differences.push(`Codificación distinta (${cand.composition.encoding} vs. ${query.composition.encoding})`);
      }
      if (query.composition.delimiter) {
        serChecks++;
        if (cand.composition.delimiter === query.composition.delimiter) serHits++;
        else differences.push(`Delimitador distinto ("${cand.composition.delimiter}" vs. "${query.composition.delimiter}")`);
      }
      if (query.composition.decimalSeparator) {
        serChecks++;
        if (cand.composition.decimalSeparator === query.composition.decimalSeparator) serHits++;
        else differences.push(`Separador decimal distinto ("${cand.composition.decimalSeparator}" vs. "${query.composition.decimalSeparator}")`);
      }
      if (query.composition.includeHeader !== undefined) {
        serChecks++;
        if (cand.composition.includeHeader === query.composition.includeHeader) serHits++;
        else differences.push(`Encabezado distinto (${cand.composition.includeHeader ? 'Con' : 'Sin'} encabezado)`);
      }
      if (serChecks > 0) {
        familyScore += Math.round((serHits / serChecks) * 40);
        if (serHits === serChecks) {
          matches.push(
            `Serialización coincidente (${cand.composition.encoding}, delim. "${cand.composition.delimiter}", dec. "${cand.composition.decimalSeparator}")`
          );
        }
      } else {
        familyScore += 25;
      }
    } else {
      familyScore += 25;
    }
    familyScore = Math.min(100, familyScore);

    // 3, 4 & 5. Fields, semantic equivalence, types/lengths/precision & order/positions/required
    let fieldsSemanticsScore = 0;
    let typesLengthsScore = 0;
    let orderPositionsScore = 0;

    if (queryHasFields && cand.fields.length > 0) {
      // Reuse existing proposeFieldMappings by adapting candidate fields as a temporary contract
      const pseudoContractFields: DataContractField[] = cand.fields.map((cf) => ({
        name: cf.technicalName,
        label: cf.label,
        dataType:
          cf.dataType === 'Registro / Grupo' ? 'Texto' : cf.dataType,
        length: cf.length,
        precision: cf.precision,
        scale: cf.scale,
        nullable: cf.nullable,
        formatMask: cf.formatMask,
        lineage: `Candidata ${cand.code}`,
        sampleValues: [],
      }));

      const mappingProposal = proposeFieldMappings(
        queryFields.map((qf) => ({
          ...qf,
          mapping: { ...qf.mapping, sourceField: '', mappingStatus: 'Sin asignar' as const },
        })),
        pseudoContractFields,
        cand.id,
        true
      );

      const usedCandidateIds = new Set<string>();
      let typeHits = 0;
      let lengthHits = 0;
      let orderReqHits = 0;

      queryFields.forEach((qf, qIdx) => {
        const proposedName = mappingProposal.updatedFields[qIdx]?.mapping.sourceField;
        let matchedCand = proposedName
          ? cand.fields.find((cf) => cf.technicalName === proposedName && !usedCandidateIds.has(cf.id))
          : undefined;
        let matchType: 'Exacto' | 'Semántico' | 'Parcial' = 'Exacto';

        if (matchedCand) {
          matchType =
            matchedCand.technicalName.toLowerCase() === qf.technicalName.toLowerCase()
              ? 'Exacto'
              : 'Semántico';
        } else {
          // Secondary semantic concept group + token overlap match (handles renamed equivalent fields like fecha_corte <-> fecha, saldo <-> importe)
          const qTokens = tokenizeNormalized(`${qf.technicalName} ${qf.label}`);
          const qConcepts = getSemanticConceptsForTokens(qTokens);
          let bestCand: StructureField | undefined;
          let bestRank = 0;

          for (const cf of cand.fields) {
            if (usedCandidateIds.has(cf.id)) continue;
            const cTokens = tokenizeNormalized(`${cf.technicalName} ${cf.label}`);
            const cConcepts = getSemanticConceptsForTokens(cTokens);
            const sharedConcepts = [...qConcepts].filter((c) => cConcepts.has(c));
            const tokSim = computeTokenJaccard(
              `${qf.technicalName} ${qf.label}`,
              `${cf.technicalName} ${cf.label}`
            );
            const typeCompat = areFieldTypesCompatibleForReuse(qf.dataType, cf.dataType);

            let rank = tokSim * 0.6;
            if (sharedConcepts.length > 0) rank += 0.55;
            if (typeCompat) rank += 0.25;
            if (qf.recordSection === cf.recordSection) rank += 0.1;

            if (rank >= 0.65 && rank > bestRank) {
              bestRank = rank;
              bestCand = cf;
            }
          }

          if (bestCand) {
            matchedCand = bestCand;
            matchType = bestRank >= 0.8 ? 'Semántico' : 'Parcial';
          }
        }

        if (matchedCand) {
          usedCandidateIds.add(matchedCand.id);
          const typeCompat = areFieldTypesCompatibleForReuse(qf.dataType, matchedCand.dataType);
          const lengthCompat =
            matchedCand.length >= qf.length || Math.abs(matchedCand.length - qf.length) <= 2;
          const precisionCompat =
            qf.dataType !== 'Decimal' ||
            ((qf.precision || 0) === (matchedCand.precision || 0) &&
              (qf.scale || 0) === (matchedCand.scale || 0));

          if (typeCompat) typeHits += precisionCompat ? 1 : 0.7;
          if (lengthCompat) lengthHits += matchedCand.length === qf.length ? 1 : 0.7;

          const sameOrder = qf.order === matchedCand.order;
          const sameRequired = qf.required === matchedCand.required;
          const sameStartPos =
            candTypeObj.family !== 'TXT' || qf.startPosition === matchedCand.startPosition;
          orderReqHits +=
            (sameOrder ? 0.35 : 0.1) + (sameRequired ? 0.4 : 0) + (sameStartPos ? 0.25 : 0);

          const detailParts: string[] = [];
          if (qf.dataType !== matchedCand.dataType) {
            detailParts.push(`tipo ${qf.dataType} vs ${matchedCand.dataType}`);
          }
          if (qf.length !== matchedCand.length) {
            detailParts.push(`long. ${qf.length} vs ${matchedCand.length}`);
          }
          if (qf.required !== matchedCand.required) {
            detailParts.push(
              `obligatoriedad ${qf.required ? 'Requerido' : 'Opcional'} vs ${matchedCand.required ? 'Requerido' : 'Opcional'}`
            );
          }

          matchedFields.push({
            queryFieldName: qf.technicalName,
            candidateFieldName: matchedCand.technicalName,
            matchType,
            typeCompatible: typeCompat,
            lengthCompatible: lengthCompat,
            detail:
              detailParts.length === 0
                ? `${matchType} · ${matchedCand.dataType}(${matchedCand.length})`
                : `${matchType} · Ajustes: ${detailParts.join(', ')}`,
          });

          if (!typeCompat) {
            differences.push(
              `Campo "${qf.technicalName}" ↔ "${matchedCand.technicalName}": tipo incompatible (${qf.dataType} vs. ${matchedCand.dataType})`
            );
          } else if (qf.length !== matchedCand.length) {
            differences.push(
              `Campo "${qf.technicalName}" ↔ "${matchedCand.technicalName}": longitud ${qf.length} vs. ${matchedCand.length}`
            );
          }
        }
      });

      const coverageQuery = matchedFields.length / queryFields.length;
      const coverageCand = matchedFields.length / cand.fields.length;
      const f1 =
        coverageQuery + coverageCand > 0
          ? (2 * coverageQuery * coverageCand) / (coverageQuery + coverageCand)
          : 0;

      fieldsSemanticsScore = Math.round(f1 * 100);
      typesLengthsScore =
        matchedFields.length > 0
          ? Math.round(((typeHits + lengthHits) / (matchedFields.length * 2)) * 100)
          : 0;
      orderPositionsScore =
        matchedFields.length > 0
          ? Math.round((orderReqHits / matchedFields.length) * 100)
          : 0;

      if (matchedFields.length > 0) {
        const previewPairs = matchedFields
          .slice(0, 3)
          .map((p) =>
            p.queryFieldName === p.candidateFieldName
              ? p.queryFieldName
              : `${p.queryFieldName}↔${p.candidateFieldName}`
          )
          .join(', ');
        matches.push(
          `${matchedFields.length}/${queryFields.length} campos equivalentes (${previewPairs}${matchedFields.length > 3 ? '…' : ''})`
        );
      }

      const missingInCand = queryFields.length - matchedFields.length;
      if (missingInCand > 0) {
        differences.push(`${missingInCand} campo(s) solicitado(s) no presentes en ${cand.code}`);
      }
      const extraInCand = cand.fields.length - matchedFields.length;
      if (extraInCand > 0) {
        differences.push(`${extraInCand} campo(s) adicional(es) en ${cand.code}`);
      }
    } else {
      // No query fields yet (e.g., format-level search): score based on schema richness & stability
      fieldsSemanticsScore = cand.fields.length > 0 ? 55 : 15;
      typesLengthsScore = cand.fields.length > 0 ? 60 : 20;
      orderPositionsScore = cand.fields.length > 0 ? 60 : 20;
      if (cand.fields.length > 0) {
        matches.push(`Estructura definida con ${cand.fields.length} campo(s)`);
      }
    }

    // 6. Sections & package composition (0-100)
    const querySections = new Set(queryFields.map((f) => f.recordSection));
    const candSections = new Set(cand.fields.map((f) => f.recordSection));
    let sectionScore = 60;
    if (querySections.size > 0 && candSections.size > 0) {
      let inter = 0;
      querySections.forEach((s) => {
        if (candSections.has(s)) inter++;
      });
      const union = new Set([...querySections, ...candSections]).size;
      sectionScore = Math.round((inter / union) * 70);
    }
    if (query.composition?.packaging) {
      if (cand.composition.packaging === query.composition.packaging) {
        sectionScore += 30;
        matches.push(`Empaquetado compatible (${cand.composition.packaging})`);
      } else {
        differences.push(
          `Empaquetado distinto: candidata ${cand.composition.packaging} vs. ${query.composition.packaging}`
        );
      }
    } else {
      sectionScore += 25;
    }
    sectionScore = Math.min(100, sectionScore);

    // 7. Structural restrictions & applicable validations (0-100)
    let validationsScore = 50;
    const protectedFieldsCount = cand.fields.filter(
      (f) => f.protectionClass === 'Normativa protegida'
    ).length;
    const protectedRulesCount = cand.validationRules.filter((r) => r.isNormativeProtected).length;

    if (query.validationRules && query.validationRules.length > 0) {
      const qLayers = new Set(query.validationRules.map((r) => r.layer));
      const cLayers = new Set(cand.validationRules.map((r) => r.layer));
      let shared = 0;
      qLayers.forEach((l) => {
        if (cLayers.has(l)) shared++;
      });
      validationsScore = Math.round((shared / Math.max(1, qLayers.size)) * 100);
      if (shared > 0) {
        matches.push(`Cobertura de validaciones en ${shared}/${qLayers.size} capa(s)`);
      }
    } else if (cand.validationRules.length > 0) {
      validationsScore = 70;
      matches.push(`${cand.validationRules.length} validación(es) configurada(s)`);
    }

    if (protectedFieldsCount > 0 && isRegulatoryConfiguredOutput(cand)) {
      restrictions.push(
        `${protectedFieldsCount} campo(s) y ${protectedRulesCount} regla(s) con protección normativa (bloqueados en variantes sin revisión normativa)`
      );
    }

    // 8. Delivery conditions (0-100)
    let deliveryScore = 60;
    let deliveryChecks = 0;
    let deliveryHits = 0;
    if (query.defaultDeliveryChannelId) {
      deliveryChecks++;
      if (cand.defaultDeliveryChannelId === query.defaultDeliveryChannelId) deliveryHits++;
      else differences.push('Canal de entrega predeterminado diferente');
    }
    if (query.encryptionPolicy) {
      deliveryChecks++;
      if (cand.encryptionPolicy === query.encryptionPolicy) deliveryHits++;
      else
        differences.push(
          `Política de cifrado distinta (${cand.encryptionPolicy} vs. ${query.encryptionPolicy})`
        );
    }
    if (query.signatureServiceRef) {
      deliveryChecks++;
      if (
        cand.signatureServiceRef.trim().toLowerCase() ===
        query.signatureServiceRef.trim().toLowerCase()
      ) {
        deliveryHits++;
      } else {
        differences.push(`Firma digital distinta (${cand.signatureServiceRef || 'Ninguna'})`);
      }
    }
    if (deliveryChecks > 0) {
      deliveryScore = Math.round((deliveryHits / deliveryChecks) * 100);
      if (deliveryHits === deliveryChecks) {
        matches.push('Condiciones de entrega compatibles');
      }
    }

    // Reuse analyzeVersionImpact for consumer impact awareness
    const impact = analyzeVersionImpact({
      output: cand,
      associations,
      formats,
      allOutputs: configuredOutputs,
    });
    const consumerImpactCount = impact.affectedAssociations.length;
    if (consumerImpactCount > 0) {
      restrictions.push(
        `Compartida por ${consumerImpactCount} asociación(es) vigente(s); no modificar in-place (use asociación por referencia, variante o nueva revisión)`
      );
    }
    if (cand.status === 'Publicada' || cand.status === 'Aprobada') {
      restrictions.push(`Versión ${cand.version} en estado "${cand.status}" (inmutable)`);
    }
    if (candTypeObj.supportStatus === 'Candidata por certificar') {
      restrictions.push(
        `Familia ${candTypeObj.family} en estado "${candTypeObj.supportStatus}" (no apta para publicación productiva)`
      );
    }

    // Reuse validateAssociationContext when targetFormat is provided
    let associationValidationSummary: string | undefined;
    let assocValid = true;
    let assocCanActivate = true;
    if (targetFormat) {
      const assocVal = validateAssociationContext({
        format: targetFormat,
        transmissionType: defaultTx,
        configuredOutput: cand,
        outputType: candTypeObj,
        country: targetFormat.country || targetFormat.jurisdiction,
        existingAssociations: associations,
        proposedStatus: 'Borrador',
        proposedModality: 'Inicial',
        proposedEnvironment: 'QA',
      });
      assocValid = assocVal.isValid;
      assocCanActivate = assocVal.canActivate;
      associationValidationSummary = assocVal.summary;
      if (!assocVal.isValid) {
        restrictions.push(`Bloqueo de asociación: ${assocVal.blockers[0]}`);
      } else if (assocVal.warnings.length > 0) {
        restrictions.push(`Observación de asociación: ${assocVal.warnings[0]}`);
      }
    }

    // Reuse analyzeSourceStructureUpdateImpact when a source DataContract is provided
    let sourceCompatibilitySummary: string | undefined;
    if (queryContract && cand.fields.length > 0) {
      const srcImpact = analyzeSourceStructureUpdateImpact({
        fields: cand.fields,
        updatedContract: queryContract,
        previousContractId: cand.dataContractId,
      });
      if (srcImpact.impactedCount === 0) {
        sourceCompatibilitySummary = `Fuente "${queryContract.name}" compatible (${srcImpact.preservedCount} mapeo(s) preservables)`;
        matches.push(sourceCompatibilitySummary);
      } else {
        sourceCompatibilitySummary = `Fuente "${queryContract.name}" requiere ajustar ${srcImpact.impactedCount} mapeo(s)`;
        differences.push(sourceCompatibilitySummary);
      }
    }

    // Weighted deterministic similarity score (0-100)
    const similarityScore = queryHasFields
      ? Math.round(
          identityScore * 0.12 +
            familyScore * 0.18 +
            fieldsSemanticsScore * 0.28 +
            typesLengthsScore * 0.16 +
            orderPositionsScore * 0.08 +
            sectionScore * 0.08 +
            validationsScore * 0.05 +
            deliveryScore * 0.05
        )
      : Math.round(
          identityScore * 0.28 +
            familyScore * 0.34 +
            fieldsSemanticsScore * 0.12 +
            sectionScore * 0.1 +
            validationsScore * 0.08 +
            deliveryScore * 0.08
        );

    if (similarityScore < minScore) continue;

    const similarityLevel: SimilarityLevel =
      similarityScore >= 75 ? 'Alta' : similarityScore >= 50 ? 'Media' : 'Baja';

    // Separate Technical Compatibility from Similarity
    const hasIncompatibleFieldType = matchedFields.some((mf) => !mf.typeCompatible);
    let technicalCompatibility: TechnicalCompatibilityStatus = 'Compatible';
    if (
      !assocValid ||
      (queryFamily && candTypeObj.family !== queryFamily && !familyPreferred) ||
      hasIncompatibleFieldType ||
      (queryHasFields && fieldsSemanticsScore < 35)
    ) {
      technicalCompatibility = 'Incompatible';
    } else if (
      differences.length > 0 ||
      candTypeObj.supportStatus === 'Candidata por certificar' ||
      (queryHasFields && (fieldsSemanticsScore < 85 || typesLengthsScore < 85))
    ) {
      technicalCompatibility = 'Compatible con ajustes';
    }

    // Separate Normative Equivalence from Similarity & Technical Compatibility
    let normativeEquivalence: NormativeEquivalenceStatus;
    if (!queryIsRegulatory && !isRegulatoryConfiguredOutput(cand)) {
      normativeEquivalence = 'No aplica (salida personalizada)';
    } else if (
      sameRegulator &&
      sameJurisdiction &&
      ((targetFormat && associations.some((a) => a.formatId === targetFormat.id && a.configuredOutputId === cand.id)) ||
        (query.code && cand.code.toLowerCase() === query.code.toLowerCase()))
    ) {
      normativeEquivalence = 'Equivalente (mismo organismo y formato)';
    } else if (sameJurisdiction && (sameRegulator || isRegulatoryConfiguredOutput(cand))) {
      normativeEquivalence = 'Parcial (misma jurisdicción / distinto formato)';
    } else {
      normativeEquivalence = 'No equivalente (requiere validación normativa)';
    }

    // Recommend the safest operation (NEVER auto-executed — user always decides)
    let recommendedOperation: ReuseOperationKind = 'duplicate_independent';
    if (
      technicalCompatibility === 'Compatible' &&
      normativeEquivalence === 'Equivalente (mismo organismo y formato)' &&
      (cand.status === 'Publicada' || cand.status === 'Aprobada')
    ) {
      recommendedOperation = targetFormat ? 'associate_by_reference' : 'use_existing';
    } else if (
      technicalCompatibility === 'Compatible' &&
      assocValid &&
      targetFormat &&
      (cand.status === 'Publicada' || cand.status === 'Aprobada')
    ) {
      recommendedOperation = 'associate_by_reference';
    } else if (
      technicalCompatibility !== 'Incompatible' &&
      similarityScore >= 55
    ) {
      recommendedOperation = 'derive_variant';
    } else if (
      normativeEquivalence === 'Equivalente (mismo organismo y formato)'
    ) {
      recommendedOperation = 'create_revision';
    }

    const operationAlternatives: ReuseAlternativeSummary[] = [
      {
        operation: 'use_existing',
        label: 'Usar configuración existente',
        recommended: recommendedOperation === 'use_existing',
        consequence:
          'Abre y reutiliza exactamente esta definición sin crear copias ni alterar versiones publicadas.',
      },
      {
        operation: 'associate_by_reference',
        label: 'Asociar por referencia',
        recommended: recommendedOperation === 'associate_by_reference',
        disabledReason: !assocValid
          ? associationValidationSummary || 'Incompatibilidad en contexto de asociación.'
          : undefined,
        consequence:
          'Comparte la estructura por identidad y versión exacta con contexto, canal y perfil DAQUE propios, sin duplicar columnas.',
      },
      {
        operation: 'derive_variant',
        label: 'Crear variante controlada',
        recommended: recommendedOperation === 'derive_variant',
        disabledReason:
          technicalCompatibility === 'Incompatible' && queryFamily && candTypeObj.family !== queryFamily
            ? `Familia ${candTypeObj.family} distinta a ${queryFamily}; use duplicación independiente o nueva definición.`
            : undefined,
        consequence:
          'Conserva referencia a base exacta (ID + versión) y registro de diferencias; protege propiedades normativas y no afecta a la base ni sus consumidores.',
      },
      {
        operation: 'create_revision',
        label: 'Crear revisión normativa',
        recommended: recommendedOperation === 'create_revision',
        consequence:
          'Genera la siguiente versión menor en Borrador dentro de la misma línea de versiones; los consumidores activos conservan su versión vigente hasta adopción explícita.',
      },
      {
        operation: 'duplicate_independent',
        label: 'Duplicar independientemente',
        recommended: recommendedOperation === 'duplicate_independent',
        consequence:
          'Crea una salida separada v1.0 en Borrador sin vínculo de herencia con la base; útil cuando la nueva obligación diverge estructuralmente.',
      },
    ];

    candidates.push({
      output: cand,
      outputTypeFamily: candTypeObj.family,
      similarityScore,
      similarityLevel,
      technicalCompatibility,
      normativeEquivalence,
      dimensionScores: {
        identityPurpose: identityScore,
        familySerialization: familyScore,
        fieldsSemantics: fieldsSemanticsScore,
        typesLengthsPrecision: typesLengthsScore,
        orderPositionsRequired: orderPositionsScore,
        sectionsComposition: sectionScore,
        validationsRestrictions: validationsScore,
        deliveryConditions: deliveryScore,
      },
      matchedFields,
      matches,
      differences,
      restrictions,
      consumerImpactCount,
      associationValidationSummary,
      sourceCompatibilitySummary,
      recommendedOperation,
      operationAlternatives,
      authorizationNotice:
        similarityScore >= 75 && normativeEquivalence !== 'Equivalente (mismo organismo y formato)'
          ? 'Coincidencia estructural alta NO implica equivalencia normativa ni autoriza reutilización automática. Confirme la operación adecuada según la norma.'
          : !assocCanActivate && targetFormat
            ? 'La asociación preparatoria en Borrador es posible, pero la activación productiva requiere validación de vigencia/clasificación.'
            : 'La decisión final corresponde al usuario autorizado; ninguna configuración publicada o asociación activa se modifica automáticamente.',
    });
  }

  candidates.sort((a, b) => {
    const compatRank = (c: TechnicalCompatibilityStatus) =>
      c === 'Compatible' ? 2 : c === 'Compatible con ajustes' ? 1 : 0;
    if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
    return compatRank(b.technicalCompatibility) - compatRank(a.technicalCompatibility);
  });

  const topRecommendation = candidates[0];
  const summary =
    candidates.length === 0
      ? 'No se identificaron salidas existentes con similitud estructural relevante. Puede continuar creando una nueva definición en Borrador.'
      : `Se identificaron ${candidates.length} salida(s) candidata(s) reutilizable(s). Mejor coincidencia: ${topRecommendation.output.code} v${topRecommendation.output.version} (${topRecommendation.similarityScore}% similitud · ${topRecommendation.technicalCompatibility} · ${topRecommendation.normativeEquivalence}).`;

  return {
    evaluatedCount: configuredOutputs.filter((o) => o.id !== query.excludeOutputId).length,
    candidates,
    topRecommendation,
    summary: semanticNoteFromTotalia ? `${summary} ${semanticNoteFromTotalia}` : summary,
    semanticAnalysisMode: semanticNoteFromTotalia
      ? 'Determinista + complemento TOTALiA®'
      : 'Determinista estructural',
  };
}

/**
 * Protected structural properties that CANNOT be directly mutated in a regulatory variant
 * when StructureField.protectionClass === 'Normativa protegida'.
 */
export const NORMATIVE_PROTECTED_FIELD_PROPS: Array<keyof StructureField> = [
  'technicalName',
  'recordSection',
  'dataType',
  'length',
  'lengthUnit',
  'precision',
  'scale',
  'required',
  'nullable',
  'startPosition',
  'formatMask',
  'paddingChar',
  'alignment',
  'overflowRule',
  'protectionClass',
];

const FIELD_PROP_LABELS: Partial<Record<keyof StructureField, string>> = {
  technicalName: 'Nombre técnico',
  label: 'Etiqueta',
  description: 'Descripción',
  recordSection: 'Sección',
  order: 'Orden',
  dataType: 'Tipo de dato',
  length: 'Longitud',
  lengthUnit: 'Unidad de longitud',
  precision: 'Precisión',
  scale: 'Escala',
  required: 'Obligatoriedad',
  nullable: 'Nulabilidad',
  startPosition: 'Posición inicial',
  formatMask: 'Máscara de formato',
  defaultValue: 'Valor predeterminado',
  paddingChar: 'Relleno',
  alignment: 'Alineación',
  overflowRule: 'Regla de desbordamiento',
  protectionClass: 'Clase de protección',
};

/**
 * Computes the explicit VariantInheritanceSpec (inherited components by reference vs.
 * variant overrides & per-field origin/diff) between a base output and a variant.
 */
export function buildVariantInheritanceSpec(
  base: ConfiguredOutput,
  variant: ConfiguredOutput,
  derivedAt?: string
): VariantInheritanceSpec {
  const baseFieldsById = new Map(base.fields.map((f) => [f.id, f]));
  const baseFieldsByTech = new Map(
    base.fields.map((f) => [f.technicalName.toLowerCase(), f])
  );

  const fieldOverrides: VariantFieldOverrideRef[] = variant.fields.map((vf) => {
    const bf =
      baseFieldsById.get(vf.id) || baseFieldsByTech.get(vf.technicalName.toLowerCase());
    if (!bf) {
      return {
        fieldId: vf.id,
        technicalName: vf.technicalName,
        origin: 'Agregado en variante',
        modifiedProperties: ['Campo agregado en variante'],
      };
    }

    const modifiedProperties: string[] = [];
    const comparableKeys: Array<keyof StructureField> = [
      'technicalName',
      'label',
      'description',
      'recordSection',
      'order',
      'dataType',
      'length',
      'lengthUnit',
      'precision',
      'scale',
      'required',
      'nullable',
      'startPosition',
      'formatMask',
      'defaultValue',
      'paddingChar',
      'alignment',
      'overflowRule',
      'protectionClass',
    ];
    for (const key of comparableKeys) {
      if (bf[key] !== vf[key]) {
        modifiedProperties.push(FIELD_PROP_LABELS[key] || String(key));
      }
    }
    if (
      bf.mapping.sourceContractId !== vf.mapping.sourceContractId ||
      bf.mapping.sourceField !== vf.mapping.sourceField ||
      bf.mapping.transformationKind !== vf.mapping.transformationKind ||
      bf.mapping.expression !== vf.mapping.expression ||
      bf.mapping.emptyTreatment !== vf.mapping.emptyTreatment
    ) {
      modifiedProperties.push('Mapeo de origen');
    }

    return {
      fieldId: vf.id,
      technicalName: vf.technicalName,
      origin: modifiedProperties.length === 0 ? 'Heredado' : 'Modificado en variante',
      baseFieldId: bf.id,
      modifiedProperties,
    };
  });

  // Component-level inheritance evaluation
  const identityDiffs: string[] = [];
  if (variant.code !== base.code) identityDiffs.push('code');
  if (variant.name !== base.name) identityDiffs.push('name');
  if (variant.purpose !== base.purpose) identityDiffs.push('purpose');
  if (variant.description !== base.description) identityDiffs.push('description');
  if (variant.jurisdiction !== base.jurisdiction) identityDiffs.push('jurisdiction');
  if (variant.regulator !== base.regulator) identityDiffs.push('regulator');

  const serializationDiffs: string[] = [];
  if (variant.outputTypeId !== base.outputTypeId) serializationDiffs.push('outputTypeId');
  if (variant.composition.fileNamePattern !== base.composition.fileNamePattern)
    serializationDiffs.push('fileNamePattern');
  if (variant.composition.encoding !== base.composition.encoding)
    serializationDiffs.push('encoding');
  if (variant.composition.delimiter !== base.composition.delimiter)
    serializationDiffs.push('delimiter');
  if (variant.composition.decimalSeparator !== base.composition.decimalSeparator)
    serializationDiffs.push('decimalSeparator');
  if (variant.composition.includeHeader !== base.composition.includeHeader)
    serializationDiffs.push('includeHeader');
  if (variant.composition.includeControlTotals !== base.composition.includeControlTotals)
    serializationDiffs.push('includeControlTotals');
  if (variant.composition.includeFooter !== base.composition.includeFooter)
    serializationDiffs.push('includeFooter');

  const structureDiffKeys = fieldOverrides
    .filter(
      (fo) =>
        fo.origin === 'Agregado en variante' ||
        fo.modifiedProperties.some((p) => p !== 'Mapeo de origen')
    )
    .map((fo) => fo.technicalName);
  const removedBaseFields = base.fields
    .filter(
      (bf) =>
        !variant.fields.some(
          (vf) => vf.id === bf.id || vf.technicalName.toLowerCase() === bf.technicalName.toLowerCase()
        )
    )
    .map((bf) => `-${bf.technicalName}`);
  const allStructureDiffs = [...structureDiffKeys, ...removedBaseFields];

  const mappingDiffKeys: string[] = [];
  if (variant.dataContractId !== base.dataContractId) mappingDiffKeys.push('dataContractId');
  fieldOverrides
    .filter((fo) => fo.modifiedProperties.includes('Mapeo de origen'))
    .forEach((fo) => mappingDiffKeys.push(fo.technicalName));

  const validationDiffKeys: string[] = [];
  if (variant.validationRules.length !== base.validationRules.length) {
    validationDiffKeys.push(`reglas(${base.validationRules.length}->${variant.validationRules.length})`);
  } else {
    variant.validationRules.forEach((vr, idx) => {
      const br = base.validationRules[idx];
      if (
        !br ||
        br.conditionExpression !== vr.conditionExpression ||
        br.severity !== vr.severity ||
        br.enabled !== vr.enabled
      ) {
        validationDiffKeys.push(vr.code || vr.name);
      }
    });
  }

  const deliveryDiffKeys: string[] = [];
  if (variant.defaultDeliveryChannelId !== base.defaultDeliveryChannelId)
    deliveryDiffKeys.push('defaultDeliveryChannelId');
  if (variant.signatureServiceRef !== base.signatureServiceRef)
    deliveryDiffKeys.push('signatureServiceRef');
  if (variant.encryptionPolicy !== base.encryptionPolicy)
    deliveryDiffKeys.push('encryptionPolicy');
  if (variant.composition.packaging !== base.composition.packaging)
    deliveryDiffKeys.push('packaging');
  if (variant.composition.maxPackageBytes !== base.composition.maxPackageBytes)
    deliveryDiffKeys.push('maxPackageBytes');
  if ((variant.deliveryConditionsNote || '') !== (base.deliveryConditionsNote || ''))
    deliveryDiffKeys.push('deliveryConditionsNote');

  const inheritedComponents: VariantComponentInheritanceRef[] = [
    {
      component: 'Identidad y propósito',
      mode: identityDiffs.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: identityDiffs,
    },
    {
      component: 'Serialización y archivo',
      mode:
        serializationDiffs.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: serializationDiffs,
    },
    {
      component: 'Estructura de campos',
      mode:
        allStructureDiffs.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: allStructureDiffs,
    },
    {
      component: 'Mapeo y origen de datos',
      mode: mappingDiffKeys.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: mappingDiffKeys,
    },
    {
      component: 'Validaciones',
      mode:
        validationDiffKeys.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: validationDiffKeys,
    },
    {
      component: 'Entrega y empaquetado',
      mode: deliveryDiffKeys.length === 0 ? 'Heredado por referencia' : 'Personalizado en variante',
      sourceOutputId: base.id,
      sourceOutputVersion: base.version,
      overriddenKeys: deliveryDiffKeys,
    },
  ];

  return {
    baseOutputId: base.id,
    baseOutputCode: base.code,
    baseOutputVersion: base.version,
    baseFingerprint: base.fingerprint,
    derivedAt: derivedAt || variant.variantInheritance?.derivedAt || variant.updatedAt,
    lastBaseSyncAt: variant.variantInheritance?.lastBaseSyncAt,
    inheritedComponents,
    fieldOverrides,
    normativeProtectionEnforced: isRegulatoryConfiguredOutput(base) && isRegulatoryConfiguredOutput(variant),
  };
}

/**
 * Enforces normative protection rules on regulatory variants (both domain and UI).
 * - Custom non-regulatory outputs are NEVER blocked by artificial regulatory locks.
 * - Non-variant outputs (Original, Revisión, Copia independiente) follow standard lifecycle governance.
 * - In regulatory variants, modifying or deleting fields with protectionClass === 'Normativa protegida'
 *   or protected validation rules (isNormativeProtected === true) is rejected unless explicitly authorized
 *   via a normative revision procedure.
 */
export function validateVariantNormativeProtection(params: {
  candidateOutput: ConfiguredOutput;
  baseOutput?: ConfiguredOutput;
  previousVariant?: ConfiguredOutput;
  authorizedNormativeProcedure?: boolean;
}): NormativeProtectionCheckResult {
  const {
    candidateOutput,
    baseOutput,
    previousVariant,
    authorizedNormativeProcedure = false,
  } = params;

  const isRegulatory =
    isRegulatoryConfiguredOutput(candidateOutput) &&
    (!baseOutput || isRegulatoryConfiguredOutput(baseOutput));
  const isRegulatoryVariant =
    candidateOutput.derivationType === 'Variante autorizada' && isRegulatory;

  if (!isRegulatoryVariant || authorizedNormativeProcedure) {
    return {
      allowed: true,
      enforced: isRegulatoryVariant,
      isRegulatoryVariant,
      violations: [],
      summary: !isRegulatory
        ? 'Salida personalizada no regulatoria: sin restricciones normativas artificiales.'
        : 'Operación permitida dentro del procedimiento vigente.',
    };
  }

  const reference = baseOutput || previousVariant;
  if (!reference) {
    return {
      allowed: true,
      enforced: true,
      isRegulatoryVariant: true,
      violations: [],
      summary: 'Sin referencia base resuelta para validar propiedades protegidas.',
    };
  }

  const violations: NormativeProtectionViolation[] = [];
  const requiredProcedure = `Cree una nueva revisión normativa sobre la salida base "${reference.code}" (v${reference.version}) en Módulo E (Versiones y publicación) y luego adopte la nueva base en la variante.`;

  // 1. Check protected StructureFields
  const protectedBaseFields = reference.fields.filter(
    (f) => f.protectionClass === 'Normativa protegida'
  );
  for (const bf of protectedBaseFields) {
    const cf =
      candidateOutput.fields.find((f) => f.id === bf.id) ||
      candidateOutput.fields.find(
        (f) => f.technicalName.toLowerCase() === bf.technicalName.toLowerCase()
      );
    if (!cf) {
      violations.push({
        targetKind: 'field',
        targetId: bf.id,
        targetName: bf.technicalName,
        protectionClass: bf.protectionClass,
        attemptedAction: 'Eliminar',
        propertiesAffected: ['Eliminación de campo'],
        message: `El campo "${bf.technicalName}" tiene clase "Normativa protegida" y no puede eliminarse directamente en una variante regulatoria.`,
        requiredProcedure,
      });
      continue;
    }

    const mutatedProtectedProps: string[] = [];
    for (const prop of NORMATIVE_PROTECTED_FIELD_PROPS) {
      if (bf[prop] !== cf[prop]) {
        mutatedProtectedProps.push(FIELD_PROP_LABELS[prop] || String(prop));
      }
    }

    if (mutatedProtectedProps.length > 0) {
      violations.push({
        targetKind: 'field',
        targetId: bf.id,
        targetName: bf.technicalName,
        protectionClass: bf.protectionClass,
        attemptedAction: 'Modificar propiedad protegida',
        propertiesAffected: mutatedProtectedProps,
        message: `El campo "${bf.technicalName}" tiene clase "Normativa protegida". No está permitido alterar [${mutatedProtectedProps.join(', ')}] directamente desde una variante.`,
        requiredProcedure,
      });
    }
  }

  // 2. Check protected OutputValidationRules
  const protectedBaseRules = reference.validationRules.filter((r) => r.isNormativeProtected);
  for (const br of protectedBaseRules) {
    const cr =
      candidateOutput.validationRules.find((r) => r.id === br.id) ||
      candidateOutput.validationRules.find((r) => r.code === br.code);
    if (!cr) {
      violations.push({
        targetKind: 'validation',
        targetId: br.id,
        targetName: br.name,
        protectionClass: 'Regla normativa protegida',
        attemptedAction: 'Eliminar',
        propertiesAffected: ['Eliminación de regla'],
        message: `La regla normativa protegida "${br.name}" (${br.code}) no puede eliminarse desde una variante regulatoria.`,
        requiredProcedure,
      });
      continue;
    }

    if (br.enabled && !cr.enabled) {
      violations.push({
        targetKind: 'validation',
        targetId: br.id,
        targetName: br.name,
        protectionClass: 'Regla normativa protegida',
        attemptedAction: 'Deshabilitar regla',
        propertiesAffected: ['Estado activo'],
        message: `La regla normativa protegida "${br.name}" (${br.code}) no puede deshabilitarse en una variante regulatoria.`,
        requiredProcedure,
      });
      continue;
    }

    const mutatedRuleProps: string[] = [];
    if (br.conditionExpression !== cr.conditionExpression) mutatedRuleProps.push('Condición');
    if (br.severity === 'Bloqueante' && cr.severity !== 'Bloqueante')
      mutatedRuleProps.push('Severidad');
    if (br.isNormativeProtected && !cr.isNormativeProtected)
      mutatedRuleProps.push('Protección normativa');

    if (mutatedRuleProps.length > 0) {
      violations.push({
        targetKind: 'validation',
        targetId: br.id,
        targetName: br.name,
        protectionClass: 'Regla normativa protegida',
        attemptedAction: 'Modificar propiedad protegida',
        propertiesAffected: mutatedRuleProps,
        message: `La regla normativa protegida "${br.name}" (${br.code}) no admite cambios en [${mutatedRuleProps.join(', ')}] desde una variante.`,
        requiredProcedure,
      });
    }
  }

  return {
    allowed: violations.length === 0,
    enforced: true,
    isRegulatoryVariant: true,
    violations,
    summary:
      violations.length === 0
        ? 'Todas las propiedades normativas protegidas se mantienen íntegras en la variante.'
        : `Bloqueo normativo: ${violations.length} infracción(es) detectada(s). ${violations[0].message}`,
  };
}

/**
 * Validates integrity of a variant's base reference:
 * - Detects missing base references
 * - Detects dependency cycles (A -> B -> A or self-reference)
 * - Detects version mismatches and incompatible output families
 * - Checks normative protection compliance
 * - Informs if a newer published base version exists (WITHOUT auto-adopting it)
 */
export function validateVariantIntegrity(
  variant: ConfiguredOutput,
  allOutputs: ConfiguredOutput[],
  outputTypes?: OutputType[]
): VariantIntegrityCheckResult {
  const issues: VariantIntegrityIssue[] = [];
  let hasCycle = false;
  let hasMissingBase = false;

  const baseId = variant.variantInheritance?.baseOutputId || variant.baseOutputId;
  const expectedBaseVersion =
    variant.variantInheritance?.baseOutputVersion || variant.baseOutputVersion;

  // Cycle detection by walking the baseOutputId chain
  const visited = new Set<string>([variant.id]);
  let cursorId = baseId;
  while (cursorId) {
    if (visited.has(cursorId)) {
      hasCycle = true;
      issues.push({
        severity: 'Bloqueante',
        code: 'CYCLE_DETECTED',
        message: `Se detectó un ciclo de dependencia en la cadena de herencia que incluye el ID "${cursorId}".`,
      });
      break;
    }
    visited.add(cursorId);
    const parent = allOutputs.find((o) => o.id === cursorId);
    if (!parent) break;
    cursorId = parent.variantInheritance?.baseOutputId || parent.baseOutputId;
  }

  const resolvedBase = baseId ? allOutputs.find((o) => o.id === baseId) : undefined;
  if (variant.derivationType === 'Variante autorizada' && !resolvedBase) {
    hasMissingBase = true;
    issues.push({
      severity: 'Bloqueante',
      code: 'MISSING_BASE',
      message: `La salida base referenciada (${baseId || 'sin ID'}) no existe en el catálogo actual.`,
    });
  }

  if (resolvedBase && expectedBaseVersion && resolvedBase.version !== expectedBaseVersion) {
    issues.push({
      severity: 'Advertencia',
      code: 'VERSION_MISMATCH',
      message: `La variante referencia la versión base v${expectedBaseVersion}, pero el registro encontrado tiene v${resolvedBase.version}.`,
    });
  }

  if (resolvedBase && outputTypes && outputTypes.length > 0) {
    const baseFamily = outputTypes.find((t) => t.id === resolvedBase.outputTypeId)?.family;
    const varFamily = outputTypes.find((t) => t.id === variant.outputTypeId)?.family;
    if (baseFamily && varFamily && baseFamily !== varFamily) {
      issues.push({
        severity: 'Bloqueante',
        code: 'FAMILY_INCOMPATIBLE',
        message: `Familia técnica incompatible: la variante usa ${varFamily} mientras la base ${resolvedBase.code} usa ${baseFamily}.`,
      });
    }
  }

  if (resolvedBase && variant.derivationType === 'Variante autorizada') {
    const normCheck = validateVariantNormativeProtection({
      candidateOutput: variant,
      baseOutput: resolvedBase,
    });
    if (!normCheck.allowed) {
      normCheck.violations.forEach((v) => {
        issues.push({
          severity: 'Bloqueante',
          code: 'NORMATIVE_VIOLATION',
          message: v.message,
        });
      });
    }
  }

  // Detect newer published revision in base's logical family (informational only, never auto-applied)
  let newerPublishedBase: ConfiguredOutput | undefined;
  if (resolvedBase) {
    const familyPublished = allOutputs
      .filter(
        (o) =>
          o.id !== resolvedBase.id &&
          o.id !== variant.id &&
          o.status === 'Publicada' &&
          areOutputsInSameLogicalFamily(o, resolvedBase)
      )
      .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
    const newest = familyPublished[0];
    if (
      newest &&
      newest.version.localeCompare(resolvedBase.version, undefined, { numeric: true }) > 0
    ) {
      newerPublishedBase = newest;
      issues.push({
        severity: 'Advertencia',
        code: 'NEWER_BASE_AVAILABLE',
        message: `Existe una versión base publicada más reciente (${newest.code} v${newest.version}). La variante conserva v${resolvedBase.version} hasta comparación y adopción explícita.`,
      });
    }
  }

  const computedSpec = resolvedBase
    ? buildVariantInheritanceSpec(resolvedBase, variant)
    : variant.variantInheritance;

  const inheritedComponentCount =
    computedSpec?.inheritedComponents.filter((c) => c.mode === 'Heredado por referencia').length ||
    0;
  const customizedComponentCount =
    computedSpec?.inheritedComponents.filter((c) => c.mode === 'Personalizado en variante')
      .length || 0;
  const inheritedFieldCount =
    computedSpec?.fieldOverrides.filter((f) => f.origin === 'Heredado').length || 0;
  const modifiedFieldCount =
    computedSpec?.fieldOverrides.filter((f) => f.origin === 'Modificado en variante').length || 0;
  const addedFieldCount =
    computedSpec?.fieldOverrides.filter((f) => f.origin === 'Agregado en variante').length || 0;

  return {
    isValid: !issues.some((i) => i.severity === 'Bloqueante'),
    hasCycle,
    hasMissingBase,
    resolvedBase,
    newerPublishedBase,
    issues,
    inheritedComponentCount,
    customizedComponentCount,
    inheritedFieldCount,
    modifiedFieldCount,
    addedFieldCount,
  };
}

/**
 * Compares a variant against a candidate newer base version before explicit adoption.
 */
export function compareVariantWithBaseVersion(params: {
  variant: ConfiguredOutput;
  currentBase: ConfiguredOutput;
  candidateNewBase: ConfiguredOutput;
  outputTypes?: OutputType[];
}): VariantBaseCompatibilityReport {
  const { variant, currentBase, candidateNewBase, outputTypes } = params;
  const spec = buildVariantInheritanceSpec(currentBase, variant);
  const overridesByTech = new Map(
    spec.fieldOverrides.map((fo) => [fo.technicalName.toLowerCase(), fo])
  );
  const changes: VariantBaseChangeItem[] = [];
  const preservedVariantOverrides: string[] = [];

  // Record variant customizations that will be preserved if compatible
  spec.fieldOverrides
    .filter((fo) => fo.origin !== 'Heredado')
    .forEach((fo) => {
      preservedVariantOverrides.push(
        `${fo.technicalName}: ${fo.origin} (${fo.modifiedProperties.join(', ')})`
      );
    });

  // Check family compatibility
  const curFamily = outputTypes?.find((t) => t.id === currentBase.outputTypeId)?.family;
  const newFamily = outputTypes?.find((t) => t.id === candidateNewBase.outputTypeId)?.family;
  const familyIncompatible = Boolean(curFamily && newFamily && curFamily !== newFamily);
  if (familyIncompatible) {
    changes.push({
      id: 'SER-FAMILY',
      category: 'Serialización',
      target: 'Familia técnica',
      basePreviousValue: curFamily!,
      baseNewValue: newFamily!,
      variantCurrentValue: curFamily!,
      hasConflictWithVariantOverride: true,
      detail: `La nueva base cambió de familia técnica (${curFamily} → ${newFamily}).`,
    });
  }

  // Serialization diffs
  if (currentBase.composition.delimiter !== candidateNewBase.composition.delimiter) {
    const varCustom = variant.composition.delimiter !== currentBase.composition.delimiter;
    changes.push({
      id: 'SER-DELIM',
      category: 'Serialización',
      target: 'Delimitador',
      basePreviousValue: currentBase.composition.delimiter,
      baseNewValue: candidateNewBase.composition.delimiter,
      variantCurrentValue: variant.composition.delimiter,
      hasConflictWithVariantOverride: varCustom,
      detail: varCustom
        ? 'Conflicto: tanto la variante como la nueva base modificaron el delimitador.'
        : 'Actualización heredable de delimitador desde la nueva base.',
    });
  }

  // Field-level base changes
  const oldBaseMap = new Map(currentBase.fields.map((f) => [f.technicalName.toLowerCase(), f]));
  const newBaseMap = new Map(candidateNewBase.fields.map((f) => [f.technicalName.toLowerCase(), f]));

  for (const [key, nbField] of newBaseMap.entries()) {
    const obField = oldBaseMap.get(key);
    const varOverride = overridesByTech.get(key);
    const varField = variant.fields.find((f) => f.technicalName.toLowerCase() === key);

    if (!obField) {
      changes.push({
        id: `FLD-ADD-${nbField.technicalName}`,
        category: 'Campo',
        target: nbField.technicalName,
        basePreviousValue: 'No existía en base anterior',
        baseNewValue: `${nbField.dataType}(${nbField.length})`,
        variantCurrentValue: varField ? `${varField.dataType}(${varField.length})` : 'No presente',
        hasConflictWithVariantOverride: Boolean(varField),
        detail: varField
          ? `Conflicto: la variante ya agregó un campo llamado "${nbField.technicalName}".`
          : `Nuevo campo normativo en la base v${candidateNewBase.version}.`,
      });
    } else if (
      obField.dataType !== nbField.dataType ||
      obField.length !== nbField.length ||
      obField.required !== nbField.required ||
      obField.formatMask !== nbField.formatMask
    ) {
      const hasVarConflict = Boolean(
        varOverride &&
          varOverride.origin === 'Modificado en variante' &&
          varOverride.modifiedProperties.some((p) => p !== 'Mapeo de origen')
      );
      changes.push({
        id: `FLD-MOD-${nbField.technicalName}`,
        category: 'Campo',
        target: nbField.technicalName,
        basePreviousValue: `${obField.dataType}(${obField.length}) · ${obField.required ? 'Req' : 'Opc'}`,
        baseNewValue: `${nbField.dataType}(${nbField.length}) · ${nbField.required ? 'Req' : 'Opc'}`,
        variantCurrentValue: varField
          ? `${varField.dataType}(${varField.length}) · ${varField.required ? 'Req' : 'Opc'}`
          : 'Eliminado',
        hasConflictWithVariantOverride: hasVarConflict,
        detail: hasVarConflict
          ? 'Conflicto con personalización previa en la variante; al adoptar prevalecerá la definición normativa base.'
          : 'Actualización estructural de la base compatible con la variante.',
      });
    }
  }

  for (const [key, obField] of oldBaseMap.entries()) {
    if (!newBaseMap.has(key)) {
      const varOverride = overridesByTech.get(key);
      changes.push({
        id: `FLD-REM-${obField.technicalName}`,
        category: 'Campo',
        target: obField.technicalName,
        basePreviousValue: `${obField.dataType}(${obField.length})`,
        baseNewValue: 'Retirado en nueva base',
        variantCurrentValue: varOverride ? varOverride.origin : 'Heredado',
        hasConflictWithVariantOverride: Boolean(varOverride && varOverride.origin !== 'Heredado'),
        detail: `Campo retirado en base v${candidateNewBase.version}.`,
      });
    }
  }

  // Validation rule additions
  const oldRuleCodes = new Set(currentBase.validationRules.map((r) => r.code));
  candidateNewBase.validationRules.forEach((nr) => {
    if (!oldRuleCodes.has(nr.code)) {
      changes.push({
        id: `VAL-ADD-${nr.code}`,
        category: 'Validación',
        target: nr.name,
        basePreviousValue: 'No existía',
        baseNewValue: `${nr.severity} (${nr.layer})`,
        variantCurrentValue: 'Pendiente de heredar',
        hasConflictWithVariantOverride: false,
        detail: `Nueva validación incorporada en la base v${candidateNewBase.version}.`,
      });
    }
  });

  const conflictCount = changes.filter((c) => c.hasConflictWithVariantOverride).length;
  const compatible = !familyIncompatible;

  return {
    currentBaseId: currentBase.id,
    currentBaseVersion: currentBase.version,
    candidateBaseId: candidateNewBase.id,
    candidateBaseVersion: candidateNewBase.version,
    compatible,
    conflictCount,
    changes,
    preservedVariantOverrides,
    summary: !compatible
      ? `Incompatible: la nueva base v${candidateNewBase.version} cambió la familia técnica y no puede adoptarse automáticamente.`
      : conflictCount > 0
        ? `Compatible con ${conflictCount} conflicto(s) frente a personalizaciones de la variante. Revise los cambios antes de confirmar adopción.`
        : `Compatible: ${changes.length} cambio(s) desde base v${candidateNewBase.version} listo(s) para adopción explícita preservando ${preservedVariantOverrides.length} personalización(es) de la variante.`,
  };
}

/**
 * Explicitly adopts a newer base version into a Borrador variant, preserving allowed
 * variant customizations (labels, mappings, added custom fields, parametrizable overrides)
 * while synchronizing inherited base structure and protected normative properties.
 */
export function applyNewBaseToVariant(params: {
  variant: ConfiguredOutput;
  currentBase: ConfiguredOutput;
  newBase: ConfiguredOutput;
  responsibleUser: string;
  nowDate: string;
  nowDateTime: string;
}): ConfiguredOutput {
  const { variant, currentBase, newBase, responsibleUser, nowDate, nowDateTime } = params;
  const prevSpec = buildVariantInheritanceSpec(currentBase, variant);
  const overrideMap = new Map(
    prevSpec.fieldOverrides.map((fo) => [fo.technicalName.toLowerCase(), fo])
  );
  const varFieldsByTech = new Map(
    variant.fields.map((f) => [f.technicalName.toLowerCase(), f])
  );

  // Merge new base fields while preserving variant mapping/label/parametrizable customizations
  const mergedFields: StructureField[] = newBase.fields.map((nbField, idx) => {
    const key = nbField.technicalName.toLowerCase();
    const existingVarField = varFieldsByTech.get(key);
    const prevOverride = overrideMap.get(key);

    if (!existingVarField) {
      return { ...JSON.parse(JSON.stringify(nbField)), order: idx + 1 };
    }

    // Preserve variant mapping & descriptive metadata; for Parametrizable fields also preserve allowed overrides
    if (nbField.protectionClass !== 'Normativa protegida' && prevOverride?.origin === 'Modificado en variante') {
      return {
        ...JSON.parse(JSON.stringify(nbField)),
        id: existingVarField.id,
        order: idx + 1,
        label: existingVarField.label,
        description: existingVarField.description,
        defaultValue: existingVarField.defaultValue,
        length: existingVarField.length,
        required: existingVarField.required,
        mapping: JSON.parse(JSON.stringify(existingVarField.mapping)),
      };
    }

    return {
      ...JSON.parse(JSON.stringify(nbField)),
      id: existingVarField.id,
      order: idx + 1,
      label: existingVarField.label,
      description: existingVarField.description,
      mapping: JSON.parse(JSON.stringify(existingVarField.mapping)),
    };
  });

  // Re-append fields that were explicitly added in the variant
  const mergedKeys = new Set(mergedFields.map((f) => f.technicalName.toLowerCase()));
  prevSpec.fieldOverrides
    .filter((fo) => fo.origin === 'Agregado en variante')
    .forEach((fo) => {
      const vf = varFieldsByTech.get(fo.technicalName.toLowerCase());
      if (vf && !mergedKeys.has(vf.technicalName.toLowerCase())) {
        mergedFields.push({
          ...JSON.parse(JSON.stringify(vf)),
          order: mergedFields.length + 1,
        });
      }
    });

  // Merge validation rules (preserve variant-only custom rules + update base rules)
  const newBaseRuleCodes = new Set(newBase.validationRules.map((r) => r.code));
  const oldBaseRuleCodes = new Set(currentBase.validationRules.map((r) => r.code));
  const variantOnlyRules = variant.validationRules.filter(
    (r) => !oldBaseRuleCodes.has(r.code) && !newBaseRuleCodes.has(r.code)
  );
  const mergedRules = [
    ...JSON.parse(JSON.stringify(newBase.validationRules)),
    ...JSON.parse(JSON.stringify(variantOnlyRules)),
  ];

  // Preserve composition overrides made in variant; adopt inherited base composition changes
  const serializedComponent = prevSpec.inheritedComponents.find(
    (c) => c.component === 'Serialización y archivo'
  );
  const mergedComposition = {
    ...JSON.parse(JSON.stringify(newBase.composition)),
    fileNamePattern: variant.composition.fileNamePattern,
    ...(serializedComponent?.overriddenKeys.includes('delimiter')
      ? { delimiter: variant.composition.delimiter }
      : {}),
    ...(serializedComponent?.overriddenKeys.includes('encoding')
      ? { encoding: variant.composition.encoding }
      : {}),
    ...(serializedComponent?.overriddenKeys.includes('decimalSeparator')
      ? { decimalSeparator: variant.composition.decimalSeparator }
      : {}),
  };

  const mergedSourceDocs = Array.from(
    new Set([...(variant.sourceDocIds || []), ...(newBase.sourceDocIds || [])])
  );

  const updatedVariant: ConfiguredOutput = {
    ...variant,
    baseOutputId: newBase.id,
    baseOutputVersion: newBase.version,
    composition: mergedComposition,
    fields: mergedFields,
    validationRules: mergedRules,
    sourceDocIds: mergedSourceDocs,
    updatedAt: nowDate,
    fingerprint: '',
    versionHistory: [...variant.versionHistory],
  };

  updatedVariant.variantInheritance = {
    ...buildVariantInheritanceSpec(newBase, updatedVariant, variant.variantInheritance?.derivedAt),
    lastBaseSyncAt: nowDateTime,
  };

  const newFingerprint = computeCanonicalOutputFingerprint(updatedVariant);
  updatedVariant.fingerprint = newFingerprint;
  updatedVariant.versionHistory.push({
    version: variant.version,
    status: variant.status,
    createdAt: nowDateTime,
    createdBy: responsibleUser,
    justification: `Adopción explícita de base ${newBase.code} v${newBase.version} (desde v${currentBase.version}).`,
    changesSummary: [
      `Base actualizada de ${currentBase.code} v${currentBase.version} a ${newBase.code} v${newBase.version}.`,
      'Personalizaciones compatibles de la variante preservadas.',
    ],
    fingerprint: newFingerprint,
    baseVersionRef: `${newBase.code} v${newBase.version}`,
    derivationKind: 'Variante autorizada',
  });

  return updatedVariant;
}





