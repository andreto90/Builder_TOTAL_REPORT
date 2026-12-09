import type { ExecutionRun } from './types.ts';

export const PRIMARY_STORAGE_KEY = 'total_report_configurator_state_v15';
export const LEGACY_STORAGE_KEY = 'total_report_configurator_state_v14';
export const ARTIFACTS_STORAGE_KEY = 'total_report_configurator_run_artifacts_v15';
export const CORRUPT_BACKUP_KEY = 'total_report_configurator_corrupt_backup_v15';

export const MAX_PERSISTED_RUN_ARTIFACTS = 15;
export const MAX_PERSISTED_ARTIFACTS_CHARS = 1_500_000; // ~1.5M UTF-16 chars (~3 MB)

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type PersistenceIssueKind =
  | 'CORRUPT_JSON'
  | 'QUOTA_EXCEEDED'
  | 'WRITE_ERROR'
  | 'ARTIFACTS_TRIMMED';

export interface PersistenceIssue {
  kind: PersistenceIssueKind;
  severity: 'error' | 'warning';
  title: string;
  message: string;
  occurredAt: string;
  blocksAutoOverwrite: boolean;
  corruptBackupAvailable?: boolean;
  legacyBackupAvailable?: boolean;
}

export interface RunArtifactStore {
  version: number;
  artifacts: Record<string, string>;
}

export interface LoadPersistenceResult {
  status: 'ok' | 'empty' | 'corrupt';
  state: Record<string, unknown> | null;
  hydratedFromLegacy: boolean;
  corruptRawPayload?: string;
  corruptSourceKey?: string;
  issue: PersistenceIssue | null;
}

export interface SavePersistenceResult {
  ok: boolean;
  skippedDueToGuard?: boolean;
  trimmedArtifactsCount?: number;
  issue: PersistenceIssue | null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  if (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  ) {
    return true;
  }
  const msg = String(e.message || '').toLowerCase();
  return msg.includes('quota') || msg.includes('storage full') || msg.includes('exceeded');
}

function readArtifactMap(storage: StorageLike): Record<string, string> {
  try {
    const raw = storage.getItem(ARTIFACTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RunArtifactStore | Record<string, string>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'artifacts' in parsed &&
      parsed.artifacts &&
      typeof parsed.artifacts === 'object'
    ) {
      return parsed.artifacts as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Loads persisted configurator state safely:
 * - Never silently overwrites corrupt JSON with demo seed data.
 * - Preserves raw corrupt string in CORRUPT_BACKUP_KEY and returns `blocksAutoOverwrite: true`.
 * - Hydrates externalized ExecutionRun artifacts from ARTIFACTS_STORAGE_KEY while remaining
 *   backwards-compatible with inline `generatedFileContent` in existing v14/v15 records.
 */
export function loadPersistedConfiguratorState(storage: StorageLike): LoadPersistenceResult {
  let primaryRaw: string | null = null;
  let legacyRaw: string | null = null;

  try {
    primaryRaw = storage.getItem(PRIMARY_STORAGE_KEY);
  } catch (err) {
    return {
      status: 'corrupt',
      state: null,
      hydratedFromLegacy: false,
      issue: {
        kind: 'CORRUPT_JSON',
        severity: 'error',
        title: 'No se pudo leer el almacenamiento local',
        message: `Error de lectura en localStorage (${PRIMARY_STORAGE_KEY}): ${err instanceof Error ? err.message : 'acceso denegado'}. Se bloqueó la sobrescritura automática para proteger sus datos.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: true,
      },
    };
  }

  try {
    legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    legacyRaw = null;
  }

  const rawToParse = primaryRaw !== null ? primaryRaw : legacyRaw;
  const sourceKey = primaryRaw !== null ? PRIMARY_STORAGE_KEY : LEGACY_STORAGE_KEY;
  const hydratedFromLegacy = primaryRaw === null && legacyRaw !== null;

  if (rawToParse === null) {
    return {
      status: 'empty',
      state: null,
      hydratedFromLegacy: false,
      issue: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawToParse);
  } catch (err) {
    // Preserve raw corrupt payload before reporting — NEVER overwrite PRIMARY_STORAGE_KEY!
    let backupSaved = false;
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, rawToParse);
      backupSaved = true;
    } catch {
      backupSaved = false;
    }

    return {
      status: 'corrupt',
      state: null,
      hydratedFromLegacy: false,
      corruptRawPayload: rawToParse,
      corruptSourceKey: sourceKey,
      issue: {
        kind: 'CORRUPT_JSON',
        severity: 'error',
        title: 'Se detectaron datos corruptos en el almacenamiento local',
        message: `No se pudo interpretar el estado guardado en "${sourceKey}" (${err instanceof Error ? err.message : 'JSON inválido'}). Sus datos originales fueron preservados sin sobrescribirse${backupSaved ? ' (copia de respaldo guardada)' : ''}. Exporte el respaldo crudo o elija una acción de recuperación.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: true,
        corruptBackupAvailable: backupSaved || rawToParse.length > 0,
        legacyBackupAvailable: primaryRaw !== null && legacyRaw !== null,
      },
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    let backupSaved = false;
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, rawToParse);
      backupSaved = true;
    } catch {
      backupSaved = false;
    }
    return {
      status: 'corrupt',
      state: null,
      hydratedFromLegacy: false,
      corruptRawPayload: rawToParse,
      corruptSourceKey: sourceKey,
      issue: {
        kind: 'CORRUPT_JSON',
        severity: 'error',
        title: 'Estructura inválida en el almacenamiento local',
        message: `El contenido almacenado en "${sourceKey}" no corresponde a un objeto de configuración válido. Se bloqueó la sobrescritura automática para evitar pérdida silenciosa.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: true,
        corruptBackupAvailable: backupSaved || rawToParse.length > 0,
        legacyBackupAvailable: primaryRaw !== null && legacyRaw !== null,
      },
    };
  }

  const state = parsed as Record<string, unknown>;

  // Hydrate externalized ExecutionRun artifacts (backwards compatible with inline content)
  if (Array.isArray(state.executionRuns)) {
    const artifactMap = readArtifactMap(storage);
    state.executionRuns = (state.executionRuns as ExecutionRun[]).map((run) => {
      if (!run || typeof run !== 'object') return run;
      if ((!run.generatedFileContent || run.generatedFileContent.length === 0) && artifactMap[run.id]) {
        return {
          ...run,
          generatedFileContent: artifactMap[run.id],
        };
      }
      return run;
    });
  }

  return {
    status: 'ok',
    state,
    hydratedFromLegacy,
    issue: null,
  };
}

/**
 * Splits bulky `ExecutionRun.generatedFileContent` out of the primary config payload into
 * `ARTIFACTS_STORAGE_KEY` with bounded retention (LRU count & total character budget).
 */
export function buildCompactStateAndArtifacts(
  payload: Record<string, unknown>,
  maxArtifacts = MAX_PERSISTED_RUN_ARTIFACTS,
  maxChars = MAX_PERSISTED_ARTIFACTS_CHARS
): {
  compactState: Record<string, unknown>;
  artifactStore: RunArtifactStore;
  trimmedCount: number;
} {
  const runs = Array.isArray(payload.executionRuns)
    ? (payload.executionRuns as ExecutionRun[])
    : [];

  const artifacts: Record<string, string> = {};
  let usedChars = 0;
  let storedCount = 0;
  let trimmedCount = 0;

  const compactRuns = runs.map((run) => {
    const content = typeof run.generatedFileContent === 'string' ? run.generatedFileContent : '';
    if (content.length > 0) {
      if (storedCount < maxArtifacts && usedChars + content.length <= maxChars) {
        artifacts[run.id] = content;
        usedChars += content.length;
        storedCount += 1;
      } else {
        trimmedCount += 1;
      }
    }
    return {
      ...run,
      generatedFileContent: '',
    };
  });

  return {
    compactState: {
      ...payload,
      executionRuns: compactRuns,
    },
    artifactStore: {
      version: 1,
      artifacts,
    },
    trimmedCount,
  };
}

/**
 * Persists configurator state and run artifacts safely without silent catch blocks.
 * - Honors `blockOverwrite` when corrupt storage has not yet been resolved by user.
 * - Explicitly detects `QuotaExceededError` and attempts safe artifact trimming before failing.
 */
export function savePersistedConfiguratorState(
  storage: StorageLike,
  payload: Record<string, unknown>,
  options?: {
    blockOverwrite?: boolean;
    maxArtifacts?: number;
    maxArtifactChars?: number;
  }
): SavePersistenceResult {
  if (options?.blockOverwrite) {
    return {
      ok: false,
      skippedDueToGuard: true,
      issue: null,
    };
  }

  const maxArtifacts = options?.maxArtifacts ?? MAX_PERSISTED_RUN_ARTIFACTS;
  const maxChars = options?.maxArtifactChars ?? MAX_PERSISTED_ARTIFACTS_CHARS;

  const { compactState, artifactStore, trimmedCount } = buildCompactStateAndArtifacts(
    payload,
    maxArtifacts,
    maxChars
  );

  // 1. Write primary lean configuration state first (highest priority!)
  let serializedPrimary: string;
  try {
    serializedPrimary = JSON.stringify(compactState);
  } catch (err) {
    return {
      ok: false,
      issue: {
        kind: 'WRITE_ERROR',
        severity: 'error',
        title: 'Error al serializar el estado de configuración',
        message: `No se pudo serializar la configuración para almacenamiento local: ${err instanceof Error ? err.message : 'error desconocido'}.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: false,
      },
    };
  }

  try {
    storage.setItem(PRIMARY_STORAGE_KEY, serializedPrimary);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      // Try freeing secondary artifact space first so primary configuration is saved safely
      try {
        storage.removeItem(ARTIFACTS_STORAGE_KEY);
        storage.setItem(PRIMARY_STORAGE_KEY, serializedPrimary);
        return {
          ok: true,
          trimmedArtifactsCount: Object.keys(artifactStore.artifacts).length + trimmedCount,
          issue: {
            kind: 'QUOTA_EXCEEDED',
            severity: 'warning',
            title: 'Espacio local casi lleno: se depuraron contenidos de corridas previas',
            message:
              'El almacenamiento del navegador alcanzó su límite de cuota (QuotaExceededError). Se liberó el caché secundario de archivos generados para preservar su configuración principal. Exporte un respaldo JSON de seguridad.',
            occurredAt: new Date().toISOString(),
            blocksAutoOverwrite: false,
          },
        };
      } catch {
        return {
          ok: false,
          issue: {
            kind: 'QUOTA_EXCEEDED',
            severity: 'error',
            title: 'No se pudo guardar: cuota de almacenamiento local agotada',
            message:
              'El navegador reportó QuotaExceededError al guardar los cambios. Sus modificaciones permanecen solo en memoria hasta que libere espacio o exporte un respaldo JSON.',
            occurredAt: new Date().toISOString(),
            blocksAutoOverwrite: false,
          },
        };
      }
    }

    return {
      ok: false,
      issue: {
        kind: 'WRITE_ERROR',
        severity: 'error',
        title: 'Error al guardar en almacenamiento local',
        message: `No se pudo escribir el estado en localStorage: ${err instanceof Error ? err.message : 'error de almacenamiento'}.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: false,
      },
    };
  }

  // 2. Write secondary run artifacts store (with graceful trim on quota pressure)
  try {
    storage.setItem(ARTIFACTS_STORAGE_KEY, JSON.stringify(artifactStore));
  } catch (err) {
    if (isQuotaExceededError(err)) {
      // Retry keeping only the 3 most recent run artifacts
      const smaller = buildCompactStateAndArtifacts(payload, 3, 250_000);
      try {
        storage.setItem(ARTIFACTS_STORAGE_KEY, JSON.stringify(smaller.artifactStore));
        return {
          ok: true,
          trimmedArtifactsCount: smaller.trimmedCount,
          issue: {
            kind: 'QUOTA_EXCEEDED',
            severity: 'warning',
            title: 'Cuota de almacenamiento reducida: historial de archivos acotado',
            message:
              'La configuración principal se guardó correctamente, pero se alcanzó la cuota local al almacenar archivos generados; solo se conservó el contenido físico de las 3 corridas más recientes.',
            occurredAt: new Date().toISOString(),
            blocksAutoOverwrite: false,
          },
        };
      } catch {
        try {
          storage.removeItem(ARTIFACTS_STORAGE_KEY);
        } catch {
          // ignore secondary cleanup error
        }
        return {
          ok: true,
          trimmedArtifactsCount: Object.keys(artifactStore.artifacts).length,
          issue: {
            kind: 'QUOTA_EXCEEDED',
            severity: 'warning',
            title: 'Cuota local agotada para archivos generados',
            message:
              'La configuración principal se guardó correctamente, pero no hubo espacio para persistir el contenido físico de las corridas simuladas (QuotaExceededError).',
            occurredAt: new Date().toISOString(),
            blocksAutoOverwrite: false,
          },
        };
      }
    }

    return {
      ok: true,
      issue: {
        kind: 'WRITE_ERROR',
        severity: 'warning',
        title: 'Advertencia al guardar caché de archivos generados',
        message: `La configuración principal se guardó, pero falló la escritura del caché secundario de corridas: ${err instanceof Error ? err.message : 'error'}.`,
        occurredAt: new Date().toISOString(),
        blocksAutoOverwrite: false,
      },
    };
  }

  return {
    ok: true,
    trimmedArtifactsCount: trimmedCount,
    issue: null,
  };
}

export function clearSecondaryRunArtifacts(storage: StorageLike): void {
  storage.removeItem(ARTIFACTS_STORAGE_KEY);
}

export function readCorruptBackupPayload(storage: StorageLike): string | null {
  try {
    return storage.getItem(CORRUPT_BACKUP_KEY) || storage.getItem(PRIMARY_STORAGE_KEY);
  } catch {
    return null;
  }
}
