import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  interpretNormativeAnnex,
  TotaliaAnnexError,
} from './interpretAnnex.ts';

function makeValidGeminiPayload() {
  return JSON.stringify({
    summary: 'Anexo técnico de reporte financiero en formato CSV.',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Externa Test 001',
      normativeReference: 'CE-001-2026',
      documentVersion: 'v1.0',
      publicationDate: '2026-10-01',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F999',
      formatName: 'Reporte de Prueba',
      periodicity: 'Mensual',
      reportingModality: 'Inicial',
      applicableEntityTypes: ['Bancos'],
    },
    suggestedOutputConfig: {
      recommendedFamily: 'CSV',
      extension: 'csv',
      encoding: 'UTF-8',
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      includeControlTotals: false,
      includeFooter: false,
      fileNamePattern: '{entidad}_F999_{periodo}_v{version}.csv',
      evidenceLevel: 'Explícito',
      documentLocation: 'Sección 2',
      evidenceNote: 'Especificado en tabla de formato.',
    },
    suggestedFields: [
      {
        order: 1,
        technicalName: 'codigo_entidad',
        label: 'Código Entidad',
        description: 'Identificador de la entidad supervisada',
        recordSection: 'Detalle',
        dataType: 'Texto',
        length: 10,
        precision: 0,
        scale: 0,
        required: true,
        nullable: false,
        startPosition: 0,
        formatMask: '',
        allowedDomain: '',
        evidenceLevel: 'Explícito',
        documentLocation: 'Tabla 1, fila 1',
        evidenceNote: 'Campo obligatorio',
      },
    ],
    suggestedValidations: [],
    uninterpretedItems: [],
  });
}

const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');
const SAMPLE_PDF_BASE64 = SAMPLE_PDF_BYTES.toString('base64');
const EXPECTED_FULL_SHA256 = `sha256:${createHash('sha256').update(SAMPLE_PDF_BYTES).digest('hex')}`;

test('interpretNormativeAnnex computes full 64-hex cryptographic SHA-256 over exact uploaded bytes', async () => {
  const result = await interpretNormativeAnnex(
    {
      fileName: 'anexo_normativo_test.pdf',
      mimeType: 'application/pdf',
      base64Data: SAMPLE_PDF_BASE64,
    },
    {
      generateContentFn: async () => ({ text: makeValidGeminiPayload() }),
    }
  );

  assert.equal(result.sourceSha256, EXPECTED_FULL_SHA256);
  assert.match(result.sourceSha256 || '', /^sha256:[0-9a-f]{64}$/);
  assert.equal(result.suggestedFields.length, 1);
});

test('interpretNormativeAnnex retries transient HTTP 429 with exponential backoff + jitter and succeeds', async () => {
  let calls = 0;
  const delays: number[] = [];

  const result = await interpretNormativeAnnex(
    {
      fileName: 'anexo_retry_429.pdf',
      mimeType: 'application/pdf',
      base64Data: SAMPLE_PDF_BASE64,
    },
    {
      maxRetries: 2,
      baseBackoffMs: 100,
      maxBackoffMs: 5000,
      randomFn: () => 0.5,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
      generateContentFn: async () => {
        calls += 1;
        if (calls < 3) {
          const err = new Error('RESOURCE_EXHAUSTED: 429 Too Many Requests') as Error & {
            status: number;
          };
          err.status = 429;
          throw err;
        }
        return { text: makeValidGeminiPayload() };
      },
    }
  );

  assert.equal(calls, 3);
  assert.equal(delays.length, 2);
  assert.ok(delays[0] >= 100, `First backoff should be >= 100ms, got ${delays[0]}`);
  assert.ok(delays[1] >= 200, `Second backoff should be >= 200ms, got ${delays[1]}`);
  assert.equal(result.sourceSha256, EXPECTED_FULL_SHA256);
});

test('interpretNormativeAnnex honors Retry-After header on HTTP 503 before retrying', async () => {
  let calls = 0;
  const delays: number[] = [];

  await interpretNormativeAnnex(
    {
      fileName: 'anexo_retry_after_503.pdf',
      mimeType: 'application/pdf',
      base64Data: SAMPLE_PDF_BASE64,
    },
    {
      maxRetries: 2,
      baseBackoffMs: 100,
      maxBackoffMs: 10_000,
      randomFn: () => 0,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
      generateContentFn: async () => {
        calls += 1;
        if (calls === 1) {
          const err = new Error('503 Service Unavailable') as Error & {
            status: number;
            headers: Record<string, string>;
          };
          err.status = 503;
          err.headers = { 'retry-after': '4' };
          throw err;
        }
        return { text: makeValidGeminiPayload() };
      },
    }
  );

  assert.equal(calls, 2);
  assert.equal(delays.length, 1);
  assert.ok(delays[0] >= 4000, `Expected delay >= 4000ms honoring Retry-After=4, got ${delays[0]}`);
});

test('interpretNormativeAnnex returns safe structured TotaliaAnnexError after exhausting 429 retries without leaking raw stack', async () => {
  let calls = 0;

  await assert.rejects(
    async () => {
      await interpretNormativeAnnex(
        {
          fileName: 'anexo_exhausted.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
        },
        {
          maxRetries: 2,
          baseBackoffMs: 10,
          sleepFn: async () => {},
          generateContentFn: async () => {
            calls += 1;
            const err = new Error(
              '{"error":{"code":429,"message":"INTERNAL_SECRET_PROJECT_ID_XYZ quota exceeded"}}'
            ) as Error & { status: number };
            err.status = 429;
            throw err;
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 429);
      assert.equal(err.code, 'RATE_LIMITED');
      assert.equal(err.retryable, true);
      assert.equal(err.attempts, 3);
      assert.ok(!err.message.includes('INTERNAL_SECRET_PROJECT_ID_XYZ'));
      return true;
    }
  );

  assert.equal(calls, 3);
});

test('interpretNormativeAnnex does NOT retry non-retryable 403/400 errors', async () => {
  let calls = 0;

  await assert.rejects(
    async () => {
      await interpretNormativeAnnex(
        {
          fileName: 'anexo_auth_fail.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
        },
        {
          maxRetries: 2,
          sleepFn: async () => {
            throw new Error('Should not sleep on non-retryable 403');
          },
          generateContentFn: async () => {
            calls += 1;
            const err = new Error('PERMISSION_DENIED') as Error & { status: number };
            err.status = 403;
            throw err;
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 502);
      assert.equal(err.code, 'UPSTREAM_AUTH_ERROR');
      assert.equal(err.retryable, false);
      assert.equal(err.attempts, 1);
      return true;
    }
  );

  assert.equal(calls, 1);
});

test('interpretNormativeAnnex enforces per-attempt timeout and raises UPSTREAM_TIMEOUT', async () => {
  let calls = 0;

  await assert.rejects(
    async () => {
      await interpretNormativeAnnex(
        {
          fileName: 'anexo_timeout.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
        },
        {
          timeoutMs: 30,
          maxRetries: 1,
          baseBackoffMs: 5,
          sleepFn: async () => {},
          generateContentFn: async () => {
            calls += 1;
            return await new Promise(() => {
              // Never resolves
            });
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 504);
      assert.equal(err.code, 'UPSTREAM_TIMEOUT');
      assert.equal(err.retryable, true);
      assert.equal(err.attempts, 2);
      return true;
    }
  );

  assert.equal(calls, 2);
});

test('interpretNormativeAnnex supports immediate cancellation via AbortSignal', async () => {
  const controller = new AbortController();
  let calls = 0;

  const promise = interpretNormativeAnnex(
    {
      fileName: 'anexo_cancel.pdf',
      mimeType: 'application/pdf',
      base64Data: SAMPLE_PDF_BASE64,
    },
    {
      signal: controller.signal,
      timeoutMs: 5000,
      generateContentFn: async () => {
        calls += 1;
        setTimeout(() => controller.abort(), 15);
        return await new Promise(() => {
          // Wait for abort
        });
      },
    }
  );

  await assert.rejects(
    async () => {
      await promise;
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 499);
      assert.equal(err.code, 'REQUEST_CANCELLED');
      assert.equal(err.retryable, false);
      return true;
    }
  );

  assert.equal(calls, 1);
});

test('interpretNormativeAnnex rejects malformed or schema-violating Gemini payloads with 502 SCHEMA_VALIDATION_FAILED', async () => {
  await assert.rejects(
    async () => {
      await interpretNormativeAnnex(
        {
          fileName: 'anexo_bad_schema.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
        },
        {
          generateContentFn: async () => ({
            text: JSON.stringify({
              summary: 'Incomplete response',
              detectedDocumentMeta: { documentTitle: 'X', country: 'CO' },
              suggestedOutputConfig: { recommendedFamily: 'UNSUPPORTED_FAMILY_XYZ' },
              suggestedFields: 'not-an-array',
            }),
          }),
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 502);
      assert.equal(err.code, 'SCHEMA_VALIDATION_FAILED');
      assert.equal(err.retryable, false);
      assert.ok(Array.isArray(err.details) && err.details.length > 0);
      return true;
    }
  );
});

test('interpretNormativeAnnex Scenario B computes independent 64-hex SHA-256 for official annex and complementary internal analysis document', async () => {
  const compBytes = Buffer.from('%PDF-1.4\n% Complementary internal regulatory analysis\n%%EOF\n', 'utf8');
  const compBase64 = compBytes.toString('base64');
  const expectedCompSha = `sha256:${createHash('sha256').update(compBytes).digest('hex')}`;
  let capturedPromptText = '';

  const result = await interpretNormativeAnnex(
    {
      fileName: 'anexo_oficial_sfc.pdf',
      mimeType: 'application/pdf',
      base64Data: SAMPLE_PDF_BASE64,
      complementaryDocument: {
        fileName: 'analisis_interno_mary.pdf',
        mimeType: 'application/pdf',
        base64Data: compBase64,
        label: 'Análisis regulatorio interno',
      },
    },
    {
      generateContentFn: async (req) => {
        const parts = (req as { parts?: Array<{ text?: string }> }).parts || [];
        capturedPromptText = parts
          .map((p) => (typeof p === 'string' ? p : p?.text || ''))
          .join('\n');
        return { text: makeValidGeminiPayload() };
      },
    }
  );

  assert.equal(result.interpretationScenario, 'B_ANEXO_Y_ANALISIS_INTERNO');
  assert.equal(result.sourceSha256, EXPECTED_FULL_SHA256);
  assert.equal(result.complementarySourceSha256, expectedCompSha);
  assert.notEqual(result.sourceSha256, result.complementarySourceSha256);
  assert.equal(result.complementarySourceFileName, 'analisis_interno_mary.pdf');
  assert.match(capturedPromptText, /DOCUMENTO 1 \[FUENTE OFICIAL — ANEXO NORMATIVO\]/);
  assert.match(capturedPromptText, /DOCUMENTO 2 \[ANÁLISIS REGULATORIO INTERNO COMPLEMENTARIO/);
});

test('interpretNormativeAnnex rejects unsupported complementary document extension with 400 INVALID_INPUT', async () => {
  await assert.rejects(
    async () => {
      await interpretNormativeAnnex(
        {
          fileName: 'anexo_oficial_sfc.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
          complementaryDocument: {
            fileName: 'script_malicioso.exe',
            mimeType: 'application/octet-stream',
            base64Data: Buffer.from('MZ').toString('base64'),
          },
        },
        {
          generateContentFn: async () => ({ text: makeValidGeminiPayload() }),
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof TotaliaAnnexError);
      assert.equal(err.statusCode, 400);
      assert.equal(err.code, 'INVALID_INPUT');
      return true;
    }
  );
});

test('interpretNormativeAnnex processes multi-document packages (official annex + technical doc + internal analysis + written notes) coherently', async () => {
  const techTextBytes = Buffer.from(
    'campo,tipo,longitud\ncodigo_entidad,Texto,10\nvalor_saldo,Decimal,18\n',
    'utf8'
  );
  const internalBytes = Buffer.from('%PDF-1.4\n% Internal regulatory analysis\n%%EOF\n', 'utf8');
  let capturedPartsText = '';

  const result = await interpretNormativeAnnex(
    {
      documents: [
        {
          fileName: 'anexo_oficial_sfc.pdf',
          mimeType: 'application/pdf',
          base64Data: SAMPLE_PDF_BASE64,
          role: 'Anexo normativo oficial',
        },
        {
          fileName: 'diccionario_tecnico.csv',
          mimeType: 'text/csv',
          base64Data: techTextBytes.toString('base64'),
          role: 'Documento técnico / especificación',
        },
        {
          fileName: 'analisis_regulatorio_interno.pdf',
          mimeType: 'application/pdf',
          base64Data: internalBytes.toString('base64'),
          role: 'Análisis regulatorio interno',
        },
      ],
      userNotes: 'Entrega mensual SFC Colombia con separador punto y coma y encabezado en fila 1.',
    },
    {
      generateContentFn: async (req) => {
        capturedPartsText = req.parts
          .map((p) => ('text' in p ? p.text : '[binary]'))
          .join('\n');
        return { text: makeValidGeminiPayload() };
      },
    }
  );

  assert.equal(result.additionalSources?.length, 3);
  assert.equal(result.writtenContextProvided, true);
  assert.equal(result.sourceFileName, 'anexo_oficial_sfc.pdf');
  assert.equal(result.complementarySourceFileName, 'analisis_regulatorio_interno.pdf');
  assert.equal(result.interpretationScenario, 'B_ANEXO_Y_ANALISIS_INTERNO');
  assert.ok(result.sufficiencyAssessment);
  assert.equal(result.sufficiencyAssessment?.status, 'Suficiente');
  assert.match(capturedPartsText, /SÍNTESIS MULTI-DOCUMENTO COHERENTE/);
  assert.match(capturedPartsText, /diccionario_tecnico\.csv/);
  assert.match(capturedPartsText, /DATOS ESCRITOS Y ACLARACIONES TÉCNICAS DEL USUARIO/);
});

test('interpretNormativeAnnex supports written-only specifications and flags Insuficiente when 0 fields are found', async () => {
  const result = await interpretNormativeAnnex(
    {
      userNotes:
        'Necesitamos configurar el nuevo reporte regulatorio de liquidez de Colombia, pero aún solo tenemos el borrador de la circular sin tabla de columnas.',
    },
    {
      generateContentFn: async () => ({
        text: JSON.stringify({
          summary: 'Se identificó contexto general de liquidez pero no hay tabla de campos.',
          confidenceLevel: 'Baja',
          detectedDocumentMeta: {
            documentTitle: 'Borrador circular liquidez',
            normativeReference: '',
            documentVersion: '',
            publicationDate: '',
            country: 'Colombia',
            regulatorShortOrName: 'SFC',
            formatCode: '',
            formatName: 'Reporte de liquidez',
            periodicity: 'No especificado',
            reportingModality: 'No especificado',
            applicableEntityTypes: [],
          },
          suggestedOutputConfig: {
            outputName: 'Reporte de liquidez',
            outputCode: 'LIQ_BORRADOR',
            description: 'Pendiente de especificación técnica',
            recommendedFamily: 'CSV',
            encoding: 'UTF-8',
            fileNamePattern: '{entidad}_LIQ_{periodo}.csv',
            delimiter: ';',
            decimalSeparator: '.',
            includeHeader: true,
            includeFooter: false,
            includeControlTotals: false,
            emptyDatasetPolicy: 'Producir vacío válido',
            xmlRootElement: '',
            xmlNamespace: '',
            hasHeaderRecord: false,
            hasFooterControlRecord: false,
          },
          suggestedSections: [],
          suggestedFields: [],
          suggestedValidations: [],
          uninterpretedItems: [],
        }),
      }),
    }
  );

  assert.equal(result.sourceKind, 'written_notes');
  assert.equal(result.writtenContextProvided, true);
  assert.equal(result.sufficiencyAssessment?.status, 'Insuficiente');
  assert.ok(
    result.sufficiencyAssessment?.foundItems.some((f) => /Jurisdicción/i.test(f.area))
  );
  assert.ok(
    result.sufficiencyAssessment?.missingRequirements.some(
      (m) => m.impact === 'Bloqueante' && /campos/i.test(m.area)
    )
  );
});

test('interpretNormativeAnnex emits ordered progress phases and fails over to fallback model on HTTP 503', async () => {
  const progressEvents: Array<{ phase: string; percent: number; label: string }> = [];
  const modelsUsed: string[] = [];

  const result = await interpretNormativeAnnex(
    {
      documents: [
        {
          fileName: 'anexo_buffer_test.pdf',
          mimeType: 'application/pdf',
          buffer: SAMPLE_PDF_BYTES,
          role: 'Anexo normativo oficial',
        },
      ],
    },
    {
      maxRetries: 2,
      baseBackoffMs: 10,
      sleepFn: async () => {},
      onProgress: (ev) => {
        progressEvents.push({
          phase: ev.phase,
          percent: ev.percent,
          label: ev.label,
        });
      },
      generateContentFn: async ({ model }) => {
        modelsUsed.push(model || 'unknown');
        if (modelsUsed.length === 1) {
          const err = new Error('503 UNAVAILABLE high demand') as Error & { status: number };
          err.status = 503;
          throw err;
        }
        return { text: makeValidGeminiPayload() };
      },
    }
  );

  assert.equal(result.sourceSha256, EXPECTED_FULL_SHA256);
  assert.deepEqual(modelsUsed, ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  assert.ok(progressEvents.some((e) => e.phase === 'extracting'));
  assert.ok(progressEvents.some((e) => e.phase === 'preparing'));
  assert.ok(progressEvents.some((e) => e.phase === 'analyzing'));
  assert.ok(progressEvents.some((e) => e.phase === 'retrying'));
  assert.ok(progressEvents.some((e) => e.phase === 'validating'));
  assert.equal(progressEvents[progressEvents.length - 1]?.percent, 100);
});



