import type { StructureField, TechnicalFamily } from './types.ts';
import type { WizardOutputFormatSettings } from './wizardStructurePreview.ts';

export type WizardGuidanceSeverity = 'warning' | 'tip';

export type WizardGuidanceActionKey =
  | 'focus-name'
  | 'focus-custom-regulator'
  | 'open-annex-importer'
  | 'fix-comma-conflict'
  | 'focus-first-missing-date-mask'
  | 'load-standard-template'
  | 'go-step-1'
  | 'go-step-2'
  | 'go-step-3';

export interface WizardGuidanceItem {
  id: string;
  step: 1 | 2 | 3 | 4;
  severity: WizardGuidanceSeverity;
  title: string;
  detail: string;
  actionLabel?: string;
  actionKey?: WizardGuidanceActionKey;
  targetFieldId?: string;
}

export interface WizardReadinessCheck {
  id: string;
  label: string;
  status: 'complete' | 'pending' | 'optional';
  detail: string;
  targetStep: 1 | 2 | 3;
}

export interface WizardGuidanceInput {
  step: 1 | 2 | 3 | 4;
  name: string;
  defaultPlaceholderName?: string;
  family: TechnicalFamily;
  isCustomRegulatorMode: boolean;
  customRegulatorName: string;
  isCustomNoRegulator: boolean;
  hasAppliedAnnex: boolean;
  structureOrigin: 'annex' | 'template' | 'empty';
  fields: StructureField[];
  formatSettings: WizardOutputFormatSettings;
  selectedFormatCount: number;
  uninterpretedAnnexCount: number;
}

export interface WizardGuidanceResult {
  items: WizardGuidanceItem[];
  stepBadges: Record<1 | 2 | 3 | 4, number>;
  readinessChecklist: WizardReadinessCheck[];
}

export function computeWizardGuidance(
  input: WizardGuidanceInput
): WizardGuidanceResult {
  const defaultName = (input.defaultPlaceholderName || 'Reporte Regulatorio de Cartera')
    .trim()
    .toLowerCase();
  const trimmedName = input.name.trim();
  const isNameEmpty = trimmedName.length === 0;
  const isDefaultName = trimmedName.toLowerCase() === defaultName;
  const isCustomRegMissing =
    input.isCustomRegulatorMode && input.customRegulatorName.trim().length === 0;

  const hasDecimalCommaConflict =
    (input.family === 'CSV' || input.family === 'TXT') &&
    input.formatSettings.delimiter === ',' &&
    input.formatSettings.decimalSeparator === ',' &&
    input.fields.some((f) => f.dataType === 'Decimal');

  const dateWithoutMask = input.fields.find(
    (f) => f.dataType === 'Fecha' && (!f.formatMask || f.formatMask.trim().length === 0)
  );

  const duplicateTechNames = (() => {
    const seen = new Set<string>();
    const dups = new Set<string>();
    for (const f of input.fields) {
      const k = (f.technicalName || '').trim().toLowerCase();
      if (!k) continue;
      if (seen.has(k)) dups.add(k);
      seen.add(k);
    }
    return Array.from(dups);
  })();

  const allItems: WizardGuidanceItem[] = [];

  // Step 1 guidance
  if (isNameEmpty) {
    allItems.push({
      id: 'step1-name-empty',
      step: 1,
      severity: 'warning',
      title: 'Falta definir el nombre funcional de la salida',
      detail:
        'Asigne el nombre oficial del reporte o anexo técnico para generar su código único.',
      actionLabel: 'Completar nombre',
      actionKey: 'focus-name',
    });
  } else if (isDefaultName && !input.hasAppliedAnnex) {
    allItems.push({
      id: 'step1-name-default',
      step: 1,
      severity: 'tip',
      title: 'Nombre de ejemplo sin personalizar',
      detail:
        'Reemplace el nombre sugerido por el título exacto del reporte o importe un anexo técnico con TOTALiA®.',
      actionLabel: 'Personalizar nombre',
      actionKey: 'focus-name',
    });
  }

  if (isCustomRegMissing) {
    allItems.push({
      id: 'step1-custom-regulator-empty',
      step: 1,
      severity: 'warning',
      title: 'Especifique el nombre de la entidad supervisora',
      detail:
        'Seleccionó "Otra entidad supervisora" pero el campo de nombre aún está vacío.',
      actionLabel: 'Escribir entidad',
      actionKey: 'focus-custom-regulator',
    });
  }

  if (!input.hasAppliedAnnex && !isNameEmpty) {
    allItems.push({
      id: 'step1-annex-tip',
      step: 1,
      severity: 'tip',
      title: '¿Cuenta con el anexo técnico en PDF, Word o Excel?',
      detail:
        'Puede importarlo con TOTALiA® para detectar automáticamente columnas, longitudes, separador y validaciones.',
      actionLabel: 'Abrir importador TOTALiA®',
      actionKey: 'open-annex-importer',
    });
  }

  // Step 2 guidance
  if (input.fields.length === 0) {
    allItems.push({
      id: 'step2-zero-fields',
      step: 2,
      severity: 'warning',
      title: 'Aún no hay columnas configuradas en la salida',
      detail:
        'Agregue al menos una columna manualmente o cargue la plantilla estándar para visualizar el formato resultante.',
      actionLabel: 'Cargar plantilla estándar (5)',
      actionKey: 'load-standard-template',
    });
  }

  if (hasDecimalCommaConflict) {
    allItems.push({
      id: 'step2-comma-conflict',
      step: 2,
      severity: 'warning',
      title: 'Conflicto potencial entre separador de columnas (",") y decimal (",")',
      detail:
        'Sus campos decimales usan coma mientras el separador de columnas también es coma. Se recomienda cambiar el separador de columnas a punto y coma (;).',
      actionLabel: 'Cambiar separador a ";"',
      actionKey: 'fix-comma-conflict',
    });
  }

  if (duplicateTechNames.length > 0) {
    allItems.push({
      id: 'step2-duplicate-tech-names',
      step: 2,
      severity: 'warning',
      title: `Nombres técnicos repetidos detectados (${duplicateTechNames.join(', ')})`,
      detail:
        'Abra "Formato" en las columnas repetidas para asignar un nombre técnico único por columna.',
    });
  }

  if (dateWithoutMask) {
    allItems.push({
      id: 'step2-date-mask-tip',
      step: 2,
      severity: 'tip',
      title: `Verifique la máscara de fecha en "${dateWithoutMask.label}"`,
      detail:
        'Defina la máscara exigida por el anexo (ej. YYYY-MM-DD o YYYYMMDD) desde el ajuste de formato de la columna.',
      actionLabel: 'Ajustar formato',
      actionKey: 'focus-first-missing-date-mask',
      targetFieldId: dateWithoutMask.id,
    });
  } else if (
    input.fields.length > 0 &&
    input.formatSettings.delimiter === 'Ancho fijo' &&
    (input.family === 'TXT' || input.family === 'CSV')
  ) {
    allItems.push({
      id: 'step2-fixed-width-tip',
      step: 2,
      severity: 'tip',
      title: 'Modo ancho fijo posicional activo',
      detail:
        'Revise la longitud, alineación y carácter de relleno (0 o espacio) en cada columna y valide el ancho total en la regla superior.',
    });
  } else if (input.fields.length > 0 && input.structureOrigin === 'template') {
    allItems.push({
      id: 'step2-template-tip',
      step: 2,
      severity: 'tip',
      title: 'Estructura base lista para adaptar al anexo',
      detail:
        'Puede arrastrar columnas, ajustar tipo/longitud/máscara por campo, ampliar la vista previa o exportar una muestra referenciada.',
    });
  }

  // Step 3 guidance
  if (input.selectedFormatCount === 0 && !input.isCustomNoRegulator) {
    allItems.push({
      id: 'step3-no-format-linked',
      step: 3,
      severity: 'tip',
      title: 'Sin formato regulatorio vinculado todavía',
      detail:
        'Vincular formatos aquí es opcional, pero seleccionarlos ahora deja configurados transmisión, modalidad y estado inicial automáticamente.',
    });
  }

  // Step 4 guidance
  if (input.fields.length === 0) {
    allItems.push({
      id: 'step4-missing-fields',
      step: 4,
      severity: 'warning',
      title: 'Creará una salida sin columnas definidas',
      detail:
        'Regrese al Paso 2 para definir al menos una columna o complete la estructura después en el diagramador.',
      actionLabel: 'Ir al Paso 2',
      actionKey: 'go-step-2',
    });
  }
  if (isDefaultName && !input.hasAppliedAnnex) {
    allItems.push({
      id: 'step4-default-name',
      step: 4,
      severity: 'tip',
      title: 'Confirme el nombre funcional antes de crear',
      detail:
        'Actualmente conserva el nombre de ejemplo inicial. Puede ajustarlo en el Paso 1 si desea un código específico.',
      actionLabel: 'Ir al Paso 1',
      actionKey: 'go-step-1',
    });
  }
  if (input.uninterpretedAnnexCount > 0) {
    allItems.push({
      id: 'step4-uninterpreted-annex',
      step: 4,
      severity: 'warning',
      title: `${input.uninterpretedAnnexCount} aspecto(s) del anexo requieren revisión posterior`,
      detail:
        'Revise la sección de aspectos pendientes abajo y complete estos parámetros en Opciones avanzadas tras crear el borrador.',
    });
  }

  const stepBadges: Record<1 | 2 | 3 | 4, number> = {
    1: allItems.filter((i) => i.step === 1 && i.severity === 'warning').length,
    2: allItems.filter((i) => i.step === 2 && i.severity === 'warning').length,
    3: 0,
    4: allItems.filter((i) => i.step === 4 && i.severity === 'warning').length,
  };

  const readinessChecklist: WizardReadinessCheck[] = [
    {
      id: 'check-identity',
      label: 'Identidad y archivo',
      status: isNameEmpty || isCustomRegMissing ? 'pending' : isDefaultName && !input.hasAppliedAnnex ? 'optional' : 'complete',
      detail: isNameEmpty
        ? 'Falta asignar nombre a la salida'
        : isCustomRegMissing
        ? 'Falta escribir la entidad supervisora'
        : isDefaultName && !input.hasAppliedAnnex
        ? 'Nombre de ejemplo (recomendado personalizar)'
        : `${trimmedName} · ${input.family}`,
      targetStep: 1,
    },
    {
      id: 'check-structure',
      label: 'Columnas y formato de salida',
      status:
        input.fields.length === 0 || hasDecimalCommaConflict || duplicateTechNames.length > 0
          ? 'pending'
          : 'complete',
      detail:
        input.fields.length === 0
          ? 'Sin columnas definidas'
          : hasDecimalCommaConflict
          ? 'Revisar conflicto separador (",") vs decimal (",")'
          : duplicateTechNames.length > 0
          ? 'Nombres técnicos duplicados'
          : `${input.fields.length} columna(s) · ${input.formatSettings.encoding}`,
      targetStep: 2,
    },
    {
      id: 'check-formats',
      label: 'Formatos de destino',
      status: input.selectedFormatCount > 0 ? 'complete' : 'optional',
      detail:
        input.selectedFormatCount > 0
          ? `${input.selectedFormatCount} formato(s) asociado(s)`
          : input.isCustomNoRegulator
          ? 'Opcional (salida personalizada)'
          : 'Sin vincular (opcional, configurable después)',
      targetStep: 3,
    },
  ];

  return {
    items: allItems.filter((i) => i.step === input.step),
    stepBadges,
    readinessChecklist,
  };
}
