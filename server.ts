import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  interpretNormativeAnnex,
  TotaliaAnnexError,
} from './server/interpretAnnex.ts';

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

  app.post('/api/totalia/interpret-annex', async (req, res) => {
    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    try {
      const { fileName, mimeType, base64Data, userNotes, complementaryDocument } =
        req.body || {};
      if (typeof fileName !== 'string' || typeof base64Data !== 'string') {
        res.status(400).json({
          error:
            'Solicitud inválida: se requieren los campos fileName y base64Data del documento normativo.',
          code: 'INVALID_INPUT',
          retryable: false,
          attempts: 0,
        });
        return;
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
          res.status(400).json({
            error:
              'Solicitud inválida: complementaryDocument debe incluir fileName y base64Data válidos.',
            code: 'INVALID_INPUT',
            retryable: false,
            attempts: 0,
          });
          return;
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

      const interpretation = await interpretNormativeAnnex(
        {
          fileName,
          mimeType: typeof mimeType === 'string' ? mimeType : '',
          base64Data,
          userNotes: typeof userNotes === 'string' ? userNotes : undefined,
          complementaryDocument: validatedComplementary,
        },
        {
          signal: abortController.signal,
        }
      );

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
