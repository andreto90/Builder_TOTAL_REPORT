import type { NormativeAnnexInterpretation } from './annexInterpreterTypes.ts';

export type TotaliaAnalysisPhase =
  | 'uploading'
  | 'extracting'
  | 'preparing'
  | 'analyzing'
  | 'retrying'
  | 'validating'
  | 'completed';

export type TotaliaStreamEvent =
  | {
      type: 'progress';
      phase: TotaliaAnalysisPhase;
      percent: number;
      label: string;
      detail?: string;
      attempt?: number;
      maxAttempts?: number;
      modelLabel?: string;
    }
  | {
      type: 'heartbeat';
      elapsedMs: number;
      percent?: number;
      label?: string;
      detail?: string;
    }
  | {
      type: 'result';
      percent: 100;
      data: NormativeAnnexInterpretation;
    }
  | {
      type: 'error';
      statusCode: number;
      code: string;
      error: string;
      retryable: boolean;
      retryAfterSeconds?: number;
      attempts: number;
    };

export interface UploadProgressItem {
  sizeBytes: number;
  loadedBytes: number;
  status: 'uploading' | 'ready' | 'error';
}

export interface ModelAttemptPlanItem {
  attempt: number;
  model: string;
  thinkingLevel?: 'low' | 'medium';
  label: string;
}

/**
 * Ensures the displayed analysis progress bar moves smoothly forward without
 * regressive jumps during a single run (clamped to [0, 100]).
 */
export function computeMonotonicProgress(
  currentPercent: number,
  incomingPercent: number
): number {
  const safeCurrent = Number.isFinite(currentPercent)
    ? Math.max(0, Math.min(100, currentPercent))
    : 0;
  const safeIncoming = Number.isFinite(incomingPercent)
    ? Math.max(0, Math.min(100, Math.round(incomingPercent)))
    : safeCurrent;
  return Math.max(safeCurrent, safeIncoming);
}

/**
 * Computes byte-weighted overall upload percentage (0..100) across a batch of
 * files being uploaded concurrently or sequentially.
 */
export function computeOverallUploadPercent(items: UploadProgressItem[]): number {
  if (!items || items.length === 0) return 0;
  let totalBytes = 0;
  let loadedBytes = 0;

  for (const item of items) {
    const size = Math.max(1, item.sizeBytes || 1);
    totalBytes += size;
    if (item.status === 'ready') {
      loadedBytes += size;
    } else if (item.status === 'uploading') {
      loadedBytes += Math.max(0, Math.min(size, item.loadedBytes || 0));
    }
  }

  if (totalBytes <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((loadedBytes / totalBytes) * 100)));
}

/**
 * Incrementally parses newline-delimited JSON (NDJSON) stream chunks without
 * breaking when events are split across TCP packets.
 */
export function parseNdjsonChunk(
  carryBuffer: string,
  incomingChunk: string
): { events: TotaliaStreamEvent[]; remainder: string } {
  const combined = `${carryBuffer}${incomingChunk}`;
  const lines = combined.split('\n');
  const remainder = lines.pop() ?? '';
  const events: TotaliaStreamEvent[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as TotaliaStreamEvent;
      if (parsed && typeof parsed === 'object' && typeof parsed.type === 'string') {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed/keepalive comment lines safely
    }
  }

  return { events, remainder };
}

/**
 * Builds the resilient multi-model attempt sequence used by TOTALiA® so that
 * high-demand 503 spikes on the primary model automatically fail over to a
 * fast, high-availability Gemini model on the very next attempt.
 */
export function buildModelFallbackChain(params?: {
  primaryModel?: string;
  fallbackModel?: string;
  maxRetries?: number;
}): ModelAttemptPlanItem[] {
  const primaryModel = params?.primaryModel || 'gemini-4-hydrogen';
  const fallbackModel = params?.fallbackModel || 'gemini-3.5-flash-lite';
  const totalAttempts = Math.max(1, Math.min(5, (params?.maxRetries ?? 3) + 1));

  const plan: ModelAttemptPlanItem[] = [];
  for (let i = 1; i <= totalAttempts; i++) {
    if (i === 1) {
      plan.push({
        attempt: i,
        model: primaryModel,
        thinkingLevel: 'medium',
        label: 'Motor principal TOTALiA®',
      });
    } else if (i === 2) {
      plan.push({
        attempt: i,
        model: fallbackModel,
        label: 'Motor de alta disponibilidad TOTALiA®',
      });
    } else if (i === 3) {
      plan.push({
        attempt: i,
        model: primaryModel,
        thinkingLevel: 'low',
        label: 'Motor principal TOTALiA® (modo ágil)',
      });
    } else {
      plan.push({
        attempt: i,
        model: fallbackModel,
        label: 'Motor de alta disponibilidad TOTALiA® (respaldo)',
      });
    }
  }
  return plan;
}

/**
 * Translates raw browser fetch/network failures ("Failed to fetch", "Load failed",
 * socket disconnects) into a clear retryable classification & Spanish message.
 */
export function classifyClientFetchError(err: unknown): {
  isAborted: boolean;
  isTransientNetwork: boolean;
  friendlyMessage: string;
} {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return {
      isAborted: true,
      isTransientNetwork: false,
      friendlyMessage: 'Interpretación cancelada por el usuario.',
    };
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      isAborted: true,
      isTransientNetwork: false,
      friendlyMessage: 'Interpretación cancelada por el usuario.',
    };
  }

  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const isNetworkFailure =
    err instanceof TypeError ||
    /failed to fetch|load failed|networkerror|network request failed|err_network|socket|stream.*interrupted|connection.*closed/i.test(
      rawMsg
    );

  if (isNetworkFailure) {
    return {
      isAborted: false,
      isTransientNetwork: true,
      friendlyMessage:
        'Se interrumpió temporalmente la conexión con el servidor de TOTALiA® durante la transferencia o el análisis. Verifique su conexión e intente nuevamente.',
    };
  }

  return {
    isAborted: false,
    isTransientNetwork: false,
    friendlyMessage:
      rawMsg.trim() ||
      'No fue posible completar la interpretación de insumos con TOTALiA®. Intente nuevamente.',
  };
}
