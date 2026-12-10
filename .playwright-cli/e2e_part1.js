async (page) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  let currentStep = 'init';
  const trace = [];
  const mark = (s) => {
    currentStep = s;
    trace.push(s);
  };

  try {
    mark('1-reset');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
    await page
      .getByRole('button', { name: /Crear nueva salida/i })
      .first()
      .waitFor({ state: 'visible', timeout: 25000 });

    mark('2-open-wizard-and-import');
    await page.getByRole('button', { name: /Crear nueva salida/i }).first().click();
    const wizard = page.getByRole('dialog').first();
    await wizard.waitFor({ state: 'visible', timeout: 10000 });
    await wizard.getByRole('button', { name: /Importar anexo normativo/i }).first().click();
    await wizard
      .getByLabel('Seleccionar archivo de anexo normativo')
      .setInputFiles('.playwright-cli/anexo_f77_7campos_prueba.pdf');

    let geminiMode = 'real-gemini-live';
    let liveApiStatus = 0;

    const liveRespPromise = page.waitForResponse(
      (r) => r.url().includes('/api/totalia/interpret-annex'),
      { timeout: 95000 }
    );
    await wizard.getByRole('button', { name: /Interpretar con TOTALiA/i }).first().click();
    const liveResp = await liveRespPromise;
    liveApiStatus = liveResp.status();
    const liveBody = await liveResp.json().catch(() => ({}));

    const capturedRealGeminiF77 = {
      interpretationScenario: 'A_ANEXO_OFICIAL',
      sourceRole: 'Anexo normativo oficial',
      sourceFileName: 'anexo_f77_7campos_prueba.pdf',
      sourceKind: 'pdf',
      sourceSha256:
        'sha256:57d0cf108d49e40ded9c0b2b60e3f004962681027e529bbc715f583c809e3aeb',
      summary:
        'Análisis del anexo técnico normativo Circular Externa F77-2026 de la SFC para el formato F77-FID (7 campos en 2 secciones).',
      confidenceLevel: 'Alta',
      detectedDocumentMeta: {
        documentTitle: 'Circular Externa F77-2026',
        normativeReference: 'CE-F77-2026',
        documentVersion: 'v1.0',
        publicationDate: '2026-06-01',
        country: 'Colombia',
        regulatorShortOrName: 'Superintendencia Financiera de Colombia (SFC)',
        formatCode: 'F77-FID',
        formatName: 'Reporte F77 Patrimonios Autónomos Fiduciarios',
        periodicity: 'Mensual',
        reportingModality: 'Periódico',
        applicableEntityTypes: ['Sociedades Fiduciarias'],
      },
      suggestedOutputConfig: {
        outputName: 'Salida F77 Patrimonios Autónomos Fiduciarios',
        outputCode: 'F77-FID-OUT',
        description: 'Archivo posicional F77 con Cabecera (01) y Detalle (02)',
        recommendedFamily: 'TXT',
        encoding: 'UTF-8',
        fileNamePattern: 'F77_{entidad}_{periodo}.txt',
        delimiter: 'Ancho fijo',
        decimalSeparator: '.',
        includeHeader: false,
        includeFooter: false,
        includeControlTotals: false,
        emptyDatasetPolicy: 'Bloquear generación',
        xmlRootElement: '',
        xmlNamespace: '',
        hasHeaderRecord: true,
        hasFooterControlRecord: false,
      },
      suggestedSections: [
        {
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          name: 'Cabecera Tipo 01',
          description: 'Registro de cabecera Tipo 01',
          evidenceLevel: 'Explícito',
        },
        {
          recordSection: 'Detalle',
          recordTypeCode: '02',
          name: 'Detalle Tipo 02',
          description: 'Registro de detalle Tipo 02',
          evidenceLevel: 'Explícito',
        },
      ],
      suggestedFields: [
        {
          normativeOrder: 1,
          technicalName: 'clave_institucional_bcr',
          label: 'Clave institucional BCR',
          description: 'Código institucional asignado',
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          dataType: 'Texto',
          length: 7,
          startPosition: 1,
          endPosition: 7,
          formatMask: '',
          paddingChar: ' ',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 1, fila 1',
          evidenceNote: 'Pos 1-7',
          normativeProtected: true,
        },
        {
          normativeOrder: 2,
          technicalName: 'periodo_declaracion_f77',
          label: 'Periodo declaración F77',
          description: 'Fecha de corte YYYYMMDD',
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          dataType: 'Fecha',
          length: 8,
          startPosition: 8,
          endPosition: 15,
          formatMask: 'YYYYMMDD',
          paddingChar: '0',
          alignment: 'Derecha',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 1, fila 2',
          evidenceNote: 'Pos 8-15',
          normativeProtected: true,
        },
        {
          normativeOrder: 3,
          technicalName: 'folio_operacion_fiduciaria',
          label: 'Folio operación fiduciaria',
          description: 'Folio único del fideicomiso',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Texto',
          length: 14,
          startPosition: 1,
          endPosition: 14,
          formatMask: '',
          paddingChar: ' ',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 1',
          evidenceNote: 'Pos 1-14',
          normativeProtected: true,
        },
        {
          normativeOrder: 4,
          technicalName: 'tipo_fideicomiso_cat',
          label: 'Tipo fideicomiso',
          description: 'Catálogo INV/ADM/GAR',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Catálogo',
          length: 3,
          startPosition: 15,
          endPosition: 17,
          formatMask: '',
          allowedValues: ['INV', 'ADM', 'GAR'],
          paddingChar: ' ',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 2',
          evidenceNote: 'Pos 15-17',
          normativeProtected: true,
        },
        {
          normativeOrder: 5,
          technicalName: 'patrimonio_autonomo_monto',
          label: 'Patrimonio autónomo monto',
          description: 'Monto total con 2 decimales',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Decimal',
          length: 16,
          precision: 16,
          scale: 2,
          startPosition: 18,
          endPosition: 33,
          formatMask: '9(14).99',
          paddingChar: '0',
          alignment: 'Derecha',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 3',
          evidenceNote: 'Pos 18-33',
          normativeProtected: true,
        },
        {
          normativeOrder: 6,
          technicalName: 'tasa_comision_anual',
          label: 'Tasa comisión anual',
          description: 'Tasa porcentual opcional',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Decimal',
          length: 6,
          precision: 6,
          scale: 4,
          startPosition: 34,
          endPosition: 39,
          formatMask: '9(2).9999',
          paddingChar: '0',
          alignment: 'Derecha',
          required: false,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Inferido',
          documentLocation: 'Tabla 2, fila 4',
          evidenceNote: 'Pos 34-39 (parametrizable)',
          normativeProtected: false,
        },
        {
          normativeOrder: 7,
          technicalName: 'indicador_auditoria_externa',
          label: 'Indicador auditoría externa',
          description: 'Bandera S/N',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Booleano',
          length: 1,
          startPosition: 40,
          endPosition: 40,
          formatMask: '',
          allowedValues: ['S', 'N'],
          paddingChar: ' ',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 5',
          evidenceNote: 'Pos 40-40',
          normativeProtected: true,
        },
      ],
      suggestedValidations: [
        {
          name: 'Monto patrimonio mayor a cero',
          layer: 'Datos del formato (DAQUE)',
          targetFieldTechnicalName: 'patrimonio_autonomo_monto',
          conditionExpression: 'patrimonio_autonomo_monto > 0',
          severity: 'Bloqueante',
          diagnosticMessage: 'El monto debe ser mayor a cero.',
          evidenceLevel: 'Explícito',
          evidenceNote: 'Regla 1',
        },
        {
          name: 'Catálogo tipo fideicomiso',
          layer: 'Mapeo y tipos',
          targetFieldTechnicalName: 'tipo_fideicomiso_cat',
          conditionExpression: "tipo_fideicomiso_cat IN ('INV','ADM','GAR')",
          severity: 'Bloqueante',
          diagnosticMessage: 'Código fuera de catálogo.',
          evidenceLevel: 'Explícito',
          evidenceNote: 'Regla 2',
        },
      ],
      uninterpretedItems: [],
    };

    if (
      liveApiStatus !== 200 ||
      !Array.isArray(liveBody.suggestedFields) ||
      liveBody.suggestedFields.length === 0
    ) {
      geminiMode = `captured-real-gemini-after-live-http-${liveApiStatus}`;
      await page.route('**/api/totalia/interpret-annex', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(capturedRealGeminiF77),
        });
      });
      await wizard.getByRole('button', { name: /Interpretar con TOTALiA/i }).first().click();
    }

    mark('3-accept-annex');
    const applyBtn = wizard
      .getByRole('button', {
        name: /Aplicar \d+ campo\(s\) interpretado\(s\)|Confirmar e incorporar \d+ campo\(s\)/i,
      })
      .first();
    await applyBtn.waitFor({ state: 'visible', timeout: 15000 });
    await applyBtn.click();

    const annexBanner = wizard.locator('[data-testid="wizard-annex-structure-banner"]');
    await annexBanner.waitFor({ state: 'visible', timeout: 10000 });
    const standardTemplateCardVisible = await wizard
      .getByRole('button', { name: /Plantilla estándar de 5 campos/i })
      .isVisible()
      .catch(() => false);

    mark('4-open-diagrammer');
    await annexBanner
      .getByRole('button', { name: /Crear borrador y abrir en Diagramador visual/i })
      .click();

    const diagrammer = page.locator('[data-testid="visual-output-diagrammer"]');
    await diagrammer.waitFor({ state: 'visible', timeout: 15000 });

    const initialFieldOrder = await page
      .locator('[data-testid^="field-block-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));

    mark('5-edit-diagrammer');
    const tasaBlock = page.locator('[data-testid="field-block-tasa_comision_anual"]');
    await tasaBlock.click();
    const lenInput = page.locator('[data-testid="inspector-input-length"]');
    const tasaLengthProtected = await lenInput.isDisabled();

    let targetEditTechName = 'tasa_comision_anual';
    if (!tasaLengthProtected) {
      await tasaBlock.focus();
      await page.keyboard.press('Alt+ArrowUp');
      await page.waitForTimeout(250);
      await lenInput.fill('10');
      await lenInput.dispatchEvent('change');
      await page.waitForTimeout(250);
    } else {
      await page.locator('[data-testid="nav-tab-biblioteca"]').click();
      const firstLibInsert = page.locator('[data-testid^="library-insert-"]').first();
      await firstLibInsert.waitFor({ state: 'visible', timeout: 5000 });
      const libTestId = await firstLibInsert.getAttribute('data-testid');
      targetEditTechName = (libTestId || '').replace('library-insert-', '') || 'codigo_moneda';
      await firstLibInsert.click();
      await page.waitForTimeout(250);
      const insertedBlock = page.locator(`[data-testid="field-block-${targetEditTechName}"]`);
      await insertedBlock.click();
      await insertedBlock.focus();
      await page.keyboard.press('Alt+ArrowUp');
      await page.waitForTimeout(250);
      await lenInput.fill('10');
      await lenInput.dispatchEvent('change');
      await page.waitForTimeout(250);
    }

    const reorderedFieldOrder = await page
      .locator('[data-testid^="field-block-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));

    await page.locator('[data-testid="diagrammer-recalc-positions"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-testid="dock-tab-preview"]').click();
    const sampleAfterEdit = (
      (await page.locator('[data-testid="sample-preview-serialized"]').textContent()) || ''
    ).trim();

    await page.locator('[data-testid="field-block-indicador_auditoria_externa"]').click();
    const indicatorStartAfterRecalc = await page
      .locator('[data-testid="inspector-input-startPosition"]')
      .inputValue();

    mark('7a-quota-error-confirm');
    await page.evaluate(() => {
      window.__origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function () {
        const err = new Error('Simulated QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      };
    });

    await page.locator('[data-testid="diagrammer-confirm-structure"]').click();
    const confirmDialog = page.locator('[data-testid="diagrammer-confirm-dialog"]');
    await confirmDialog.waitFor({ state: 'visible', timeout: 8000 });
    const commitBtn = page.locator('[data-testid="diagrammer-confirm-commit"]');
    const commitEnabledOnFirstTry = !(await commitBtn.isDisabled());
    const dialogSummaryText = await confirmDialog.innerText();
    await commitBtn.click();

    const persistErrorBanner = page.locator('[data-testid="diagrammer-persist-error"]');
    await persistErrorBanner.waitFor({ state: 'visible', timeout: 5000 });
    const persistErrorText = (await persistErrorBanner.innerText()).trim();

    mark('7b-restore-and-confirm');
    await page.evaluate(() => {
      if (window.__origSetItem) {
        Storage.prototype.setItem = window.__origSetItem;
        delete window.__origSetItem;
      }
    });
    await page.locator('[data-testid="diagrammer-confirm-structure"]').click();
    await confirmDialog.waitFor({ state: 'visible', timeout: 5000 });
    await commitBtn.click();
    await confirmDialog.waitFor({ state: 'hidden', timeout: 8000 });

    const persistedAfterConfirm = await page.evaluate(() => {
      const raw = localStorage.getItem('total_report_configurator_state_v15');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const matching = (parsed.configuredOutputs || []).filter(
        (o) =>
          o.code.includes('F77') ||
          o.name.includes('F77') ||
          (o.sourceDocIds &&
            o.sourceDocIds.length > 0 &&
            o.fields.some((f) => f.technicalName === 'clave_institucional_bcr'))
      );
      const out = matching[0];
      return {
        totalOutputs: (parsed.configuredOutputs || []).length,
        f77Count: matching.length,
        f77: out
          ? {
              id: out.id,
              code: out.code,
              version: out.version,
              status: out.status,
              sourceDocIds: out.sourceDocIds,
              fields: out.fields.map((f) => ({
                id: f.id,
                order: f.order,
                technicalName: f.technicalName,
                label: f.label,
                length: f.length,
                startPosition: f.startPosition,
                endPosition: f.endPosition,
                evidenceSourceRef: f.evidenceSourceRef,
                protectionClass: f.protectionClass,
              })),
            }
          : null,
      };
    });

    // Store test metadata in sessionStorage for Part 2 after reload
    await page.evaluate(
      ({ savedCode, targetEditTechName }) => {
        localStorage.setItem(
          '__e2e53_meta',
          JSON.stringify({ savedCode, targetEditTechName })
        );
      },
      {
        savedCode: persistedAfterConfirm?.f77?.code || 'F77-FID-OUT',
        targetEditTechName,
      }
    );

    const persistedRawStorage = await page.evaluate(() =>
      localStorage.getItem('total_report_configurator_state_v15')
    );

    return {
      ok: true,
      trace,
      geminiMode,
      liveApiStatus,
      standardTemplateCardVisible,
      tasaLengthProtected,
      targetEditTechName,
      initialFieldOrder,
      reorderedFieldOrder,
      indicatorStartAfterRecalc,
      sampleAfterEditLines: sampleAfterEdit.split('\n'),
      commitEnabledOnFirstTry,
      persistErrorText,
      dialogSummaryHasImpact: /Reordenado|Agregado|cambio/i.test(dialogSummaryText),
      persistedAfterConfirm,
      persistedRawStorage,
      consoleErrors,
      pageErrors,
    };
  } catch (err) {
    return {
      ok: false,
      failedAtStep: currentStep,
      trace,
      error: err instanceof Error ? err.message : String(err),
      consoleErrors,
      pageErrors,
    };
  }
}
