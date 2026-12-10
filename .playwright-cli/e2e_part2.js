async (page) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  let currentStep = 'init-part2';
  const trace = [];
  const mark = (s) => {
    currentStep = s;
    trace.push(s);
  };

  const cdp = await page.context().newCDPSession(page);
  const shots = {};
  const capturePng = async (key) => {
    try {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      shots[key] = data;
      return true;
    } catch {
      return false;
    }
  };

  try {
    mark('8b-reload-and-reopen');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: 'load' });
    await page
      .getByRole('button', { name: /Crear nueva salida/i })
      .first()
      .waitFor({ state: 'visible', timeout: 25000 });

    const meta = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem('__e2e53_meta') || '{}');
      } catch {
        return {};
      }
    });
    const savedCode = meta.savedCode || 'F77-FID-OUT';
    const targetEditTechName = meta.targetEditTechName || 'tasa_comision_anual';

    const catalogRow = page.locator('tbody tr', { hasText: savedCode }).first();
    await catalogRow.waitFor({ state: 'visible', timeout: 15000 });
    await catalogRow.getByRole('button', { name: /Editar/i }).click();
    await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();

    const diagrammer = page.locator('[data-testid="visual-output-diagrammer"]');
    await diagrammer.waitFor({ state: 'visible', timeout: 15000 });

    const reopenedFieldOrder = await page
      .locator('[data-testid^="field-block-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    await page.locator(`[data-testid="field-block-${targetEditTechName}"]`).click();
    const reopenedEditedLen = await page
      .locator('[data-testid="inspector-input-length"]')
      .inputValue();
    await page.waitForTimeout(200);
    await capturePng('reopened');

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
    const confirmDialog = page.locator('[data-testid="diagrammer-confirm-dialog"]');
    const commitBtn = page.locator('[data-testid="diagrammer-confirm-commit"]');
    await page.locator('[data-testid="diagrammer-confirm-structure"]').click();
    await confirmDialog.waitFor({ state: 'visible', timeout: 5000 });
    await commitBtn.click();
    await confirmDialog.waitFor({ state: 'hidden', timeout: 8000 });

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
    const preEl = page.locator('pre').first();
    await preEl.scrollIntoViewIfNeeded().catch(() => {});
    const step6MainText = await page.locator('main').innerText();
    const step6HasOverlapError = /Solapamiento de posiciones/i.test(step6MainText);
    const step6BlockedNotice = /Generación bloqueada por errores de configuración/i.test(
      step6MainText
    );
    const step6ValidBadge = /Configuración y generación válidas/i.test(step6MainText);
    const step6PreContent = ((await preEl.textContent()) || '').trim();
    const step6Lines = step6PreContent.split(/\r?\n/).filter((l) => l.length > 0);
    await capturePng('step6');

    mark('10d-step7-save-draft');
    await page.getByRole('button', { name: /Paso 7\. Guardar y publicar/i }).click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: /Guardar borrador/i }).first().click();
    await page.waitForTimeout(250);

    mark('11a-published-immutability');
    await page.locator('nav[aria-label="Módulos del Configurador"] button').first().click();
    await page.waitForTimeout(300);

    const publishedRow = page.locator('tbody tr', { hasText: 'DEMO-SAL-TXT-01' }).first();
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
      .locator('tbody tr', { hasText: 'DEMO-SAL-TXT-01' })
      .filter({ hasText: 'Publicada' })
      .first();
    await pubTxtRow.getByRole('button', { name: /Variante/i }).click();
    const createVarBtn = page.getByRole('button', { name: /Crear variante y abrir/i });
    await createVarBtn.waitFor({ state: 'visible', timeout: 5000 });
    await createVarBtn.click();
    await createVarBtn.waitFor({ state: 'hidden', timeout: 8000 });
    await page.getByRole('button', { name: /Paso 2\. Estructura del archivo/i }).click();
    await diagrammer.waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(200);
    await capturePng('variant');

    const variantCheck = await page.evaluate(() => {
      const raw = localStorage.getItem('total_report_configurator_state_v15');
      const parsed = JSON.parse(raw || '{}');
      const variant = (parsed.configuredOutputs || []).find(
        (o) =>
          o.derivationType === 'Variante autorizada' && o.code.includes('DEMO-SAL-TXT-01')
      );
      localStorage.removeItem('__e2e53_meta');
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
      savedCode,
      targetEditTechName,
      reopenedFieldOrder,
      reopenedEditedLen,
      switchGuardVisible,
      syncedLabelInDiagrammer,
      step3SyncedToDiagrammer,
      step4HasFieldsOrRules,
      step6HasOverlapError,
      step6BlockedNotice,
      step6ValidBadge,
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
      shots,
      consoleErrors,
      pageErrors,
    };
  } catch (err) {
    const diag = await page
      .evaluate(() => ({
        h1: document.querySelector('h1, h2')?.textContent?.trim(),
        dialogs: Array.from(document.querySelectorAll('[role="dialog"]')).map((d) =>
          (d.textContent || '').slice(0, 140)
        ),
        rows: Array.from(document.querySelectorAll('tbody tr')).map((r) =>
          (r.textContent || '').slice(0, 90)
        ),
      }))
      .catch(() => null);
    return {
      ok: false,
      failedAtStep: currentStep,
      trace,
      error: err instanceof Error ? err.message : String(err),
      diag,
      shots,
      consoleErrors,
      pageErrors,
    };
  }
}
