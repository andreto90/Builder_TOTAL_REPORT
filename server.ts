import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  interpretNormativeAnnex,
  TotaliaAnnexError,
  type ImportAnnexDocumentPayload,
} from './server/interpretAnnex.ts';
import { documentUploadStore } from './server/documentUploadStore.ts';
import {
  validateAnnexUploadFile,
  type AnnexPackageDocumentRole,
} from './src/domain/annexInterpreterTypes.ts';
import type { TotaliaStreamEvent } from './src/domain/totaliaProgress.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(isProd: boolean): number {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  if (isProd) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0) return envPort;
  }
  return 3000;
}

function decodeHeaderParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

interface ParsedInterpretRequest {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  userNotes?: string;
  complementaryDocument?: {
    fileName: string;
    mimeType: string;
    base64Data: string;
    label?: string;
  };
  documents?: ImportAnnexDocumentPayload[];
}

function parseInterpretRequestBody(
  body: Record<string, any> | undefined
):
  | { ok: true; payload: ParsedInterpretRequest }
  | { ok: false; statusCode: number; code: string; error: string } {
  const {
    fileName,
    mimeType,
    base64Data,
    userNotes,
    complementaryDocument,
    documents,
    documentRefs,
  } = body || {};

  const hasLegacyPrimary =
    typeof fileName === 'string' &&
    fileName.trim().length > 0 &&
    typeof base64Data === 'string' &&
    base64Data.trim().length > 0;
  const hasDocumentsArray = Array.isArray(documents) && documents.length > 0;
  const hasDocumentRefs = Array.isArray(documentRefs) && documentRefs.length > 0;
  const cleanNotes = typeof userNotes === 'string' ? userNotes.trim() : '';

  if (!hasLegacyPrimary && !hasDocumentsArray && !hasDocumentRefs && cleanNotes.length < 25) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_INPUT',
      error:
        'Solicitud inválida: adjunte al menos un documento o proporcione especificaciones escritas de al menos 25 caracteres.',
    };
  }

  let validatedDocuments: ImportAnnexDocumentPayload[] | undefined;

  if (hasDocumentRefs) {
    validatedDocuments = [];
    for (let i = 0; i < documentRefs.length; i++) {
      const ref = documentRefs[i];
      if (!ref || typeof ref !== 'object' || typeof ref.uploadId !== 'string') {
        return {
          ok: false,
          statusCode: 400,
          code: 'INVALID_INPUT',
          error: `Solicitud inválida: documentRefs[${i}] debe incluir un uploadId válido.`,
        };
      }
      const stored = documentUploadStore.get(ref.uploadId);
      if (!stored) {
        return {
          ok: false,
          statusCode: 410,
          code: 'UPLOAD_EXPIRED',
          error:
            'Uno de los archivos precargados expiró en el servidor. Recargando automáticamente...',
        };
      }
      validatedDocuments.push({
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        buffer: stored.buffer,
        role:
          (typeof ref.role === 'string'
            ? (ref.role as AnnexPackageDocumentRole)
            : stored.role) || undefined,
      });
    }
  } else if (documents !== undefined && documents !== null) {
    if (!Array.isArray(documents)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_INPUT',
        error: 'Solicitud inválida: documents debe ser un arreglo de documentos.',
      };
    }
    validatedDocuments = [];
    for (let i = 0; i < documents.length; i++) {
      const item = documents[i];
      if (
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        typeof item.fileName !== 'string' ||
        typeof item.base64Data !== 'string'
      ) {
        return {
          ok: false,
          statusCode: 400,
          code: 'INVALID_INPUT',
          error: `Solicitud inválida: documents[${i}] debe incluir fileName y base64Data válidos.`,
        };
      }
      validatedDocuments.push({
        fileName: item.fileName,
        mimeType: typeof item.mimeType === 'string' ? item.mimeType : '',
        base64Data: item.base64Data,
        role:
          typeof item.role === 'string'
            ? (item.role as AnnexPackageDocumentRole)
            : undefined,
        label: typeof item.label === 'string' ? item.label : undefined,
      });
    }
  }

  let validatedComplementary:
    | { fileName: string; mimeType: string; base64Data: string; label?: string }
    | undefined;
  if (complementaryDocument !== undefined && complementaryDocument !== null) {
    if (
      typeof complementaryDocument !== 'object' ||
      Array.isArray(complementaryDocument) ||
      typeof complementaryDocument.fileName !== 'string' ||
      typeof complementaryDocument.base64Data !== 'string'
    ) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_INPUT',
        error:
          'Solicitud inválida: complementaryDocument debe incluir fileName y base64Data válidos.',
      };
    }
    validatedComplementary = {
      fileName: complementaryDocument.fileName,
      mimeType:
        typeof complementaryDocument.mimeType === 'string'
          ? complementaryDocument.mimeType
          : '',
      base64Data: complementaryDocument.base64Data,
      label:
        typeof complementaryDocument.label === 'string'
          ? complementaryDocument.label
          : undefined,
    };
  }

  return {
    ok: true,
    payload: {
      fileName: typeof fileName === 'string' ? fileName : undefined,
      mimeType: typeof mimeType === 'string' ? mimeType : '',
      base64Data: typeof base64Data === 'string' ? base64Data : undefined,
      userNotes: cleanNotes || undefined,
      complementaryDocument: validatedComplementary,
      documents: validatedDocuments,
    },
  };
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const port = resolveServerPort(isProd);

  app.use(express.json({ limit: '45mb' }));

  app.get('/api/health', (_req, res) => {
    const key = (process.env.GEMINI_API_KEY || '').trim();
    res.json({
      ok: true,
      service: 'total-report-configurator',
      geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
    });
  });

  // Staged individual binary upload (enables real XHR upload progress bar & avoids 32 MB single-request limits)
  app.post(
    '/api/totalia/upload-document',
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    (req, res) => {
      try {
        let fileName = '';
        let mimeType = '';
        let role: AnnexPackageDocumentRole | undefined;
        let buffer: Buffer | null = null;

        if (Buffer.isBuffer(req.body)) {
          fileName = decodeHeaderParam(req.headers['x-file-name']).trim();
          mimeType = decodeHeaderParam(req.headers['x-file-mime']).trim();
          const rawRole = decodeHeaderParam(req.headers['x-doc-role']).trim();
          role = (rawRole || undefined) as AnnexPackageDocumentRole | undefined;
          buffer = req.body;
        } else if (req.body && typeof req.body === 'object') {
          fileName = typeof req.body.fileName === 'string' ? req.body.fileName.trim() : '';
          mimeType = typeof req.body.mimeType === 'string' ? req.body.mimeType.trim() : '';
          role =
            typeof req.body.role === 'string'
              ? (req.body.role as AnnexPackageDocumentRole)
              : undefined;
          const b64 =
            typeof req.body.base64Data === 'string'
              ? req.body.base64Data.replace(/^data:[^;]+;base64,/, '').trim()
              : '';
          if (b64) {
            buffer = Buffer.from(b64, 'base64');
          }
        }

        if (!fileName || !buffer || buffer.length === 0) {
          res.status(400).json({
            error: 'No se recibió un archivo válido para cargar.',
            code: 'INVALID_INPUT',
          });
          return;
        }

        const fileCheck = validateAnnexUploadFile(fileName, mimeType, buffer.length);
        if (!fileCheck.ok) {
          res.status(400).json({
            error: fileCheck.error || 'Formato o tamaño de archivo no admitido.',
            code: 'INVALID_INPUT',
          });
          return;
        }

        const stored = documentUploadStore.put({
          fileName,
          mimeType: mimeType || 'application/octet-stream',
          role,
          buffer,
        });

        res.json({
          uploadId: stored.id,
          fileName: stored.fileName,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'No fue posible almacenar temporalmente el documento.',
          code: 'UPLOAD_FAILED',
        });
      }
    }
  );

  app.delete('/api/totalia/upload-document/:id', (req, res) => {
    const removed = documentUploadStore.delete(req.params.id);
    res.json({ ok: true, removed });
  });

  // Streaming NDJSON endpoint: flushes live stage progress + 2.5s heartbeats to prevent proxy timeouts & Failed to fetch
  app.post('/api/totalia/interpret-annex-stream', async (req, res) => {
    const parsedReq = parseInterpretRequestBody(req.body);
    if (!parsedReq.ok) {
      res.status(parsedReq.statusCode).json({
        error: parsedReq.error,
        code: parsedReq.code,
        retryable: parsedReq.code === 'UPLOAD_EXPIRED',
        attempts: 0,
      });
      return;
    }

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const writeEvent = (event: TotaliaStreamEvent) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`${JSON.stringify(event)}\n`);
      } catch {
        // Ignore broken pipe writes during client abort
      }
    };

    const startedAt = Date.now();
    let lastPercent = 12;
    let lastPhase: TotaliaStreamEvent extends { phase: infer P } ? P : string = 'uploading';

    writeEvent({
      type: 'progress',
      phase: 'uploading',
      percent: 12,
      label: 'Paquete recibido en el servidor TOTALiA®',
      detail: 'Iniciando lectura e integración de fuentes...',
    });

    const heartbeatTimer = setInterval(() => {
      if (res.writableEnded || abortController.signal.aborted) return;
      const elapsedMs = Date.now() - startedAt;
      // Gently advance progress while waiting on AI inference so the bar visibly reflects active progress
      if (lastPercent >= 44 && lastPercent < 85) {
        lastPercent = Math.min(85, lastPercent + 2);
      }
      writeEvent({
        type: 'heartbeat',
        elapsedMs,
        percent: lastPercent,
        label:
          lastPhase === 'retrying'
            ? 'Procesando en motor de alta disponibilidad TOTALiA®...'
            : 'Analizando estructura normativa y validaciones con TOTALiA®...',
        detail: `Conexión activa · ${Math.max(1, Math.round(elapsedMs / 1000))} s transcurridos`,
      });
    }, 2500);

    try {
      const interpretation = await interpretNormativeAnnex(parsedReq.payload, {
        signal: abortController.signal,
        onProgress: (ev) => {
          lastPercent = Math.max(lastPercent, ev.percent);
          lastPhase = ev.phase;
          writeEvent({
            type: 'progress',
            ...ev,
            percent: lastPercent,
          });
        },
      });

      writeEvent({
        type: 'result',
        percent: 100,
        data: interpretation,
      });
    } catch (error) {
      if (!res.writableEnded) {
        if (error instanceof TotaliaAnnexError) {
          writeEvent({
            type: 'error',
            statusCode: error.statusCode,
            code: error.code,
            error: error.message,
            retryable: error.retryable,
            retryAfterSeconds: error.retryAfterSeconds,
            attempts: error.attempts,
          });
        } else {
          writeEvent({
            type: 'error',
            statusCode: 500,
            code: 'UPSTREAM_ERROR',
            error:
              'No fue posible completar la interpretación documental con TOTALiA®. Intente nuevamente.',
            retryable: true,
            attempts: 1,
          });
        }
      }
    } finally {
      clearInterval(heartbeatTimer);
      res.off('close', onClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Backward-compatible blocking JSON endpoint
  app.post('/api/totalia/interpret-annex', async (req, res) => {
    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    try {
      const parsedReq = parseInterpretRequestBody(req.body);
      if (!parsedReq.ok) {
        res.status(parsedReq.statusCode).json({
          error: parsedReq.error,
          code: parsedReq.code,
          retryable: parsedReq.code === 'UPLOAD_EXPIRED',
          attempts: 0,
        });
        return;
      }

      const interpretation = await interpretNormativeAnnex(parsedReq.payload, {
        signal: abortController.signal,
      });

      if (!res.writableEnded) {
        res.json(interpretation);
      }
    } catch (error) {
      if (res.writableEnded) return;

      if (error instanceof TotaliaAnnexError) {
        if (error.retryAfterSeconds) {
          res.setHeader('Retry-After', String(error.retryAfterSeconds));
        }
        res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
          retryable: error.retryable,
          retryAfterSeconds: error.retryAfterSeconds,
          attempts: error.attempts,
          ...(error.details ? { details: error.details } : {}),
        });
        return;
      }

      res.status(500).json({
        error:
          'No fue posible completar la interpretación documental con TOTALiA®. Intente nuevamente.',
        code: 'UPSTREAM_ERROR',
        retryable: false,
        attempts: 1,
      });
    } finally {
      res.off('close', onClose);
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TÓTAL REPORT® server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
