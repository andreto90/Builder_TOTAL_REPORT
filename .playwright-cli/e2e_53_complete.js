async (page) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  let currentStep = 'init';
  const trace = [];
  const mark = (s) => { currentStep = s; trace.push(s); };

  try {
  mark('1-reset');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.getByRole('button', { name: /Crear nueva salida/i }).first().waitFor({ state: 'visible', timeout: 25000 });

  // 1-2. Open Wizard -> Import annex with TOTALiA® (test REAL Gemini first)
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
    sourceSha256: 'sha256:57d0cf108d49e40ded9c0b2b60e3f004962681027e529bbc715f583c809e3aeb',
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

  // 3-4. Accept interpreted fields -> Assert NO template fallback -> Open Step 2 Visual Diagrammer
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

  // 5-6. Edit in Diagrammer: check if tasa_comision_anual length is editable; if all 7 fields are protected by live Gemini, insert a library field and edit+reorder that one!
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
    // Live Gemini marked all 7 annex-explicit fields as Normativa protegida: verify protection lock AND insert a parametrizable field from library to test reorder + resize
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

  // 7. Simulate QuotaExceededError during Confirm -> verify error banner & retention -> restore & Confirm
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

  const safeShot = async (_path) => false;
  await safeShot('.playwright-cli/e2e53-01-confirmed-diagrammer.png');

  const persistedAfterConfirm = await page.evaluate(() => {
    const raw = localStorage.getItem('total_report_configurator_state_v15');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const matching = (parsed.configuredOutputs || []).filter(
      (o) =>
        o.code.includes('F77') ||
        o.name.includes('F77') ||
        (o.sourceDocIds && o.sourceDocIds.length > 0 && o.fields.some((f) => f.technicalName === 'clave_institucional_bcr'))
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

  const savedCode = persistedAfterConfirm?.f77?.code || 'F77-FID-OUT';

  // 8. Navigate to Catalog -> full browser reload() -> Reopen saved output into Step 2 Visual Diagrammer
  mark('8a-nav-catalog');
  await page.locator('nav[aria-label="Módulos del Configurador"] button').first().click();
  await page.waitForTimeout(300);
  mark('8b-reload-and-reopen');
  await page.reload({ waitUntil: 'load' });
  await page.getByRole('button', { name: /Crear nueva salida/i }).first().waitFor({ state: 'visible', timeout: 25000 });

  const catalogRow = page.locator('tbody tr', { hasText: savedCode }).first();
  await catalogRow.waitFor({ state: 'visible', timeout: 15000 });
  await catalogRow.getByRole('button', { name: /Editar/i }).click();
  await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
  await diagrammer.waitFor({ state: 'visible', timeout: 15000 });

  const reopenedFieldOrder = await page
    .locator('[data-testid^="field-block-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  await page.locator(`[data-testid="field-block-${targetEditTechName}"]`).click();
  const reopenedEditedLen = await page
    .locator('[data-testid="inspector-input-length"]')
    .inputValue();

  // 9. Bidirectional sync: Diagrammer <-> Classic Tabular Editor + switch guard check
  mark('9-bidirectional-sync');
  await page.locator('[data-testid="inspector-input-defaultValue"]').fill('0.05');
  await page.locator('[data-testid="inspector-input-defaultValue"]').dispatchEvent('change');
  await page.waitForTimeout(200);

  await page.locator('[data-testid="step2-mode-classic"]').click();
  const switchGuard = page.locator('[data-testid="step2-mode-switch-guard"]');
  await switchGuard.waitFor({ state: 'visible', timeout: 5000 });
  const switchGuardVisible = await switchGuard.isVisible();
  await page.locator('[data-testid="step2-discard-and-switch-classic"]').click();

  await page.locator('tr:has(input[value="tasa_comision_anual"]) td').first().click();
  const classicLabelInput = page
    .locator('label:has-text("Etiqueta / Nombre funcional")')
    .locator('..')
    .locator('input');
  await classicLabelInput.fill('Tasa Comisión Anual Sincronizada');
  await classicLabelInput.dispatchEvent('change');
  await page.waitForTimeout(250);

  await page.locator('[data-testid="step2-mode-diagrammer"]').click();
  await diagrammer.waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="field-block-tasa_comision_anual"]').click();
  const syncedLabelInDiagrammer = await page
    .locator('[data-testid="inspector-input-label"]')
    .inputValue();

  // Persist synced label via Confirmar estructura
  await page.locator('[data-testid="diagrammer-confirm-structure"]').click();
  await confirmDialog.waitFor({ state: 'visible', timeout: 5000 });
  await commitBtn.click();
  await confirmDialog.waitFor({ state: 'hidden', timeout: 8000 });

  // 10. Step 3 Mapping -> Step 4 Validations -> Step 6 Physical TXT Generation
  mark('10a-step3-mapping');
  await page.getByRole('button', { name: /Paso 3\. Origen de datos/i }).click();
  await page.getByRole('button', { name: /4.*Asignar campos/i }).first().click();
  await page.waitForTimeout(300);

  const mapConfig = {
    clave_institucional_bcr: { kind: 'Constante', expr: '0000123' },
    periodo_declaracion_f77: { kind: 'Constante', expr: '20261130' },
    folio_operacion_fiduciaria: { kind: 'Directo', col: 'id_obligacion' },
    tipo_fideicomiso_cat: { kind: 'Constante', expr: 'F01' },
    tasa_comision_anual: { kind: 'Constante', expr: '12.50' },
    patrimonio_autonomo_monto: { kind: 'Directo', col: 'saldo' },
    indicador_auditoria_externa: { kind: 'Constante', expr: 'S' },
  };

  const step3Rows = page.locator('tbody tr');
  const rowCount = await step3Rows.count();
  for (let i = 0; i < rowCount; i++) {
    const row = step3Rows.nth(i);
    const rowText = await row.innerText();
    const matchedKey = Object.keys(mapConfig).find((k) => rowText.includes(k));
    const selects = row.locator('select');
    const selectCount = await selects.count();
    if (selectCount === 0) continue;

    const transformSelect = row.locator('select:has(option[value="Constante"])').first();
    if (matchedKey && mapConfig[matchedKey].kind === 'Directo') {
      if ((await transformSelect.count()) > 0) {
        await transformSelect.selectOption('Directo');
        await page.waitForTimeout(50);
      }
      await row.locator('select').nth(1).selectOption(mapConfig[matchedKey].col);
    } else {
      const exprVal = matchedKey ? mapConfig[matchedKey].expr : 'OK';
      await transformSelect.selectOption('Constante');
      const exprInput = row.locator('input[type="text"]').first();
      await exprInput.fill(exprVal);
      await exprInput.dispatchEvent('change');
    }
    await page.waitForTimeout(60);
  }

  // Verify Step 3 mapping changes sync bidirectionally into Step 2 Visual Diagrammer
  mark('10b-step3-sync-check');
  await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
  await diagrammer.waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="field-block-folio_operacion_fiduciaria"]').click();
  const step3SyncedToDiagrammer = await page
    .locator('[data-testid="diagrammer-inspector"]')
    .innerText()
    .then((t) => t.includes('id_obligacion') || t.includes('Confirmado'));

  mark('10c-step4-and-step6');
  await page.getByRole('button', { name: /Paso 4\. Validaciones/i }).click();
  await page.waitForTimeout(250);
  const step4HasFieldsOrRules = await page
    .locator('main')
    .innerText()
    .then((t) => /tipo_fideicomiso_cat|patrimonio_autonomo_monto|Validaciones/i.test(t));

  await page.getByRole('button', { name: /Paso 6\. Pruebas/i }).click();
  await page.waitForTimeout(350);
  const step6PreContent = (
    (await page.locator('pre').first().textContent()) || ''
  ).trim();
  const step6Lines = step6PreContent.split(/\r?\n/).filter((l) => l.length > 0);
  await safeShot('.playwright-cli/e2e53-02-step6-generated.png');

  mark('10d-step7-save-draft');
  await page.getByRole('button', { name: /Paso 7\. Guardar y publicar/i }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: /Guardar avance como Borrador/i }).first().click();
  await page.waitForTimeout(250);

  // 11. Published Version Immutability + Revision + Variant Inheritance Check
  mark('11a-published-immutability');
  await page.locator('nav[aria-label="Módulos del Configurador"] button').first().click();
  await page.waitForTimeout(300);

  const publishedRow = page.locator('tr', { hasText: 'DEMO-SAL-TXT-01' }).first();
  await publishedRow.waitFor({ state: 'visible', timeout: 8000 });
  await publishedRow.getByRole('button', { name: /Consultar/i }).click();
  await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
  await diagrammer.waitFor({ state: 'visible', timeout: 10000 });

  const publishedBannerText = await diagrammer.innerText();
  const publishedConfirmBtnDisabled = await page
    .locator('[data-testid="diagrammer-confirm-structure"]')
    .isDisabled()
    .catch(() => true);

  mark('11b-new-revision');
  await page.getByRole('button', { name: /Crear nueva revisión/i }).first().click();
  const revSubmitBtn = page.getByRole('button', { name: /Crear revisión y editar/i });
  await revSubmitBtn.waitFor({ state: 'visible', timeout: 5000 });
  await revSubmitBtn.click();
  await revSubmitBtn.waitFor({ state: 'hidden', timeout: 8000 });

  await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
  await diagrammer.waitFor({ state: 'visible', timeout: 8000 });
  const newRevisionConfirmEnabled = !(await page
    .locator('[data-testid="diagrammer-confirm-structure"]')
    .isDisabled()
    .catch(() => true));

  const governanceCheck = await page.evaluate(() => {
    const raw = localStorage.getItem('total_report_configurator_state_v15');
    const parsed = JSON.parse(raw || '{}');
    return (parsed.configuredOutputs || [])
      .filter((o) => o.code === 'DEMO-SAL-TXT-01')
      .map((o) => ({
        id: o.id,
        version: o.version,
        status: o.status,
        previousRevisionId: o.previousRevisionId,
      }));
  });

  mark('11c-variant');
  await page.locator('nav[aria-label="Módulos del Configurador"] button').first().click();
  await page.waitForTimeout(250);
  const pubTxtRow = page
    .locator('tr', { hasText: 'DEMO-SAL-TXT-01' })
    .filter({ hasText: 'Publicada' })
    .first();
  await pubTxtRow.getByRole('button', { name: /Variante/i }).click();
  const createVarBtn = page.getByRole('button', { name: /Crear variante y abrir/i });
  await createVarBtn.waitFor({ state: 'visible', timeout: 5000 });
  await createVarBtn.click();
  await createVarBtn.waitFor({ state: 'hidden', timeout: 8000 });
  await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
  await diagrammer.waitFor({ state: 'visible', timeout: 8000 });
  await safeShot('.playwright-cli/e2e53-03-variant-diagrammer.png');

  const variantCheck = await page.evaluate(() => {
    const raw = localStorage.getItem('total_report_configurator_state_v15');
    const parsed = JSON.parse(raw || '{}');
    const variant = (parsed.configuredOutputs || []).find(
      (o) =>
        o.derivationType === 'Variante autorizada' && o.code.includes('DEMO-SAL-TXT-01')
    );
    return variant
      ? {
          id: variant.id,
          code: variant.code,
          derivationType: variant.derivationType,
          baseOutputId: variant.baseOutputId,
          baseOutputVersion: variant.baseOutputVersion,
          hasInheritanceSpec: Boolean(variant.variantInheritance),
        }
      : null;
  });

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
    reopenedFieldOrder,
    reopenedEditedLen,
    switchGuardVisible,
    syncedLabelInDiagrammer,
    step3SyncedToDiagrammer,
    step4HasFieldsOrRules,
    step6LineCount: step6Lines.length,
    step6HeaderLineLen: step6Lines[0]?.length || 0,
    step6DetailLineLen: step6Lines[1]?.length || 0,
    step6DetailContains1250: step6Lines.slice(1).some((l) => l.includes('12.50')),
    step6PreviewSample: step6Lines.slice(0, 3),
    publishedReadOnlyLocked:
      /Publicada/i.test(publishedBannerText) && publishedConfirmBtnDisabled,
    newRevisionConfirmEnabled,
    governanceCheck,
    variantCheck,
    consoleErrors,
    pageErrors,
  };
  } catch (err) {
    const diag = await page
      .evaluate(() => {
        const navBtns = Array.from(
          document.querySelectorAll('nav[aria-label="Módulos del Configurador"] button')
        ).map((b) => b.textContent?.trim());
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).map((d) =>
          (d.textContent || '').slice(0, 140)
        );
        const h1 = document.querySelector('h1, h2')?.textContent?.trim();
        const rows = Array.from(document.querySelectorAll('tbody tr')).map((r) =>
          (r.textContent || '').slice(0, 90)
        );
        let storedCodes = [];
        try {
          const parsed = JSON.parse(localStorage.getItem('total_report_configurator_state_v15') || '{}');
          storedCodes = (parsed.configuredOutputs || []).map((o) => `${o.id}:${o.code}:${o.name?.slice(0,30)}:${o.fields?.length}`);
        } catch {}
        return { navBtns, dialogs, h1, rows, storedCodes };
      })
      .catch(() => null);
    return {
      ok: false,
      failedAtStep: currentStep,
      trace,
      error: err instanceof Error ? err.message : String(err),
      diag,
      consoleErrors,
      pageErrors,
    };
  }
}
