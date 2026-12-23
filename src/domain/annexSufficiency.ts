import {
  type AnnexFoundItem,
  type AnnexMissingRequirement,
  type AnnexPackageDocumentRole,
  type AnnexSufficiencyAssessment,
  type AnnexSufficiencyStatus,
  type NormativeAnnexInterpretation,
  validateAnnexUploadFile,
} from './annexInterpreterTypes.ts';

export const ANNEX_PACKAGE_DOCUMENT_ROLES: AnnexPackageDocumentRole[] = [
  'Anexo normativo oficial',
  'Documento técnico / especificación',
  'Análisis regulatorio interno',
  'Circular / instructivo',
  'Plantilla / archivo de ejemplo',
];

export const MAX_PACKAGE_DOCUMENTS = 20;
export const MAX_PACKAGE_TOTAL_BYTES = 150 * 1024 * 1024; // 150 MB cumulative across up to 20 staged binary files
export const MIN_WRITTEN_ONLY_CHARS = 25;

export interface ImportPackageDocumentInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  role: AnnexPackageDocumentRole;
}

export interface ImportPackageValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  totalBytes: number;
  hasOfficialAnnex: boolean;
  hasInternalAnalysis: boolean;
  hasWrittenContext: boolean;
  canRunScenarioABComparison: boolean;
}

/**
 * Infers the most likely regulatory/technical document role from its filename so
 * multi-file imports start organized without forcing extra clicks.
 */
export function inferDocumentRoleFromFileName(
  fileName: string,
  alreadyHasOfficialAnnex = false
): AnnexPackageDocumentRole {
  const lower = (fileName || '').toLowerCase();

  if (/(analisis|análisis|interno|revision|revisión|mary|concepto|brecha|gap)/i.test(lower)) {
    return 'Análisis regulatorio interno';
  }
  if (/(tecnico|técnico|diccionario|especificaci|spec|layout|estructura|esquema|xsd|xml)/i.test(lower) || /\.xsd$/i.test(lower)) {
    return 'Documento técnico / especificación';
  }
  if (/(ejemplo|muestra|sample|plantilla|template|mock)/i.test(lower) || /\.(csv|json)$/i.test(lower)) {
    return 'Plantilla / archivo de ejemplo';
  }
  if (/(circular|instructivo|resolucion|resolución|decreto|norma|oficio)/i.test(lower)) {
    return 'Circular / instructivo';
  }
  if (!alreadyHasOfficialAnnex) {
    return 'Anexo normativo oficial';
  }
  return 'Documento técnico / especificación';
}

/**
 * Validates a multi-document + written context package before sending it to TOTALiA®.
 */
export function validateImportPackage(params: {
  documents: ImportPackageDocumentInput[];
  writtenContext: string;
}): ImportPackageValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const docs = params.documents || [];
  const cleanNotes = (params.writtenContext || '').trim();
  const hasWrittenContext = cleanNotes.length > 0;

  if (docs.length === 0 && cleanNotes.length < MIN_WRITTEN_ONLY_CHARS) {
    errors.push(
      `Adjunte al menos un documento (anexo normativo, documento técnico o análisis) o escriba una especificación detallada de al menos ${MIN_WRITTEN_ONLY_CHARS} caracteres.`
    );
  }

  if (docs.length > MAX_PACKAGE_DOCUMENTS) {
    errors.push(
      `Puede cargar hasta ${MAX_PACKAGE_DOCUMENTS} documentos por análisis. Combine o priorice los insumos principales.`
    );
  }

  let totalBytes = 0;
  for (const doc of docs) {
    totalBytes += Math.max(0, doc.sizeBytes || 0);
    const check = validateAnnexUploadFile(doc.fileName, doc.mimeType, doc.sizeBytes);
    if (!check.ok) {
      errors.push(`"${doc.fileName}": ${check.error || 'Archivo inválido.'}`);
    }
  }

  if (totalBytes > MAX_PACKAGE_TOTAL_BYTES) {
    errors.push(
      `El tamaño acumulado de los documentos (${(totalBytes / (1024 * 1024)).toFixed(
        1
      )} MB) excede el límite de ${Math.round(
        MAX_PACKAGE_TOTAL_BYTES / (1024 * 1024)
      )} MB por solicitud.`
    );
  }

  const hasOfficialAnnex = docs.some(
    (d) =>
      d.role === 'Anexo normativo oficial' || d.role === 'Circular / instructivo'
  );
  const hasInternalAnalysis = docs.some(
    (d) => d.role === 'Análisis regulatorio interno'
  );

  if (docs.length > 0 && !hasOfficialAnnex) {
    warnings.push(
      'Ningún archivo está etiquetado como "Anexo normativo oficial" o "Circular / instructivo". TOTALiA® usará los documentos técnicos/análisis aportados y señalará los puntos que requieran respaldo oficial.'
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    totalBytes,
    hasOfficialAnnex,
    hasInternalAnalysis,
    hasWrittenContext,
    canRunScenarioABComparison: hasOfficialAnnex && hasInternalAnalysis,
  };
}

function normalizeKey(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractSignificantTokens(value: string): Set<string> {
  const stopWords = new Set([
    'para', 'como', 'sobre', 'entre', 'desde', 'hasta', 'solo', 'unos', 'unas',
    'este', 'esta', 'estos', 'estas', 'archivo', 'documento', 'anexo', 'datos',
    'campo', 'campos', 'formato', 'reporte', 'oficial', 'tecnico', 'normativo',
    'falta', 'faltan', 'especifica', 'especifican', 'definicion', 'pendiente',
  ]);
  const tokens = normalizeKey(value)
    .split(' ')
    .filter((w) => w.length >= 4 && !stopWords.has(w));
  return new Set(tokens);
}

function hasHighSemanticOverlap(a: string, b: string): boolean {
  const tokensA = extractSignificantTokens(a);
  const tokensB = extractSignificantTokens(b);
  if (tokensA.size === 0 || tokensB.size === 0) return false;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  const minSize = Math.min(tokensA.size, tokensB.size);
  return shared >= 2 && shared / minSize >= 0.45;
}

function pushUniqueFound(list: AnnexFoundItem[], item: AnnexFoundItem): void {
  const key = `${normalizeKey(item.area)}|${normalizeKey(item.detail)}`;
  const areaKey = normalizeKey(item.area);
  const combinedCandidate = `${item.area} ${item.detail}`;
  if (
    list.some((existing) => {
      const existingCombined = `${existing.area} ${existing.detail}`;
      return (
        `${normalizeKey(existing.area)}|${normalizeKey(existing.detail)}` === key ||
        (areaKey.length > 4 && normalizeKey(existing.area) === areaKey) ||
        hasHighSemanticOverlap(existingCombined, combinedCandidate)
      );
    })
  ) {
    return;
  }
  list.push(item);
}

function pushUniqueMissing(
  list: AnnexMissingRequirement[],
  item: AnnexMissingRequirement
): void {
  const key = normalizeKey(item.area);
  const detailKey = normalizeKey(item.detail);
  const combinedCandidate = `${item.area} ${item.detail}`;
  const existing = list.find((m) => {
    const existingCombined = `${m.area} ${m.detail}`;
    return (
      normalizeKey(m.area) === key ||
      (detailKey.length > 12 && normalizeKey(m.detail).includes(detailKey.slice(0, 24))) ||
      hasHighSemanticOverlap(existingCombined, combinedCandidate)
    );
  });
  if (existing) {
    // Escalate impact if deterministic check says Bloqueante
    if (item.impact === 'Bloqueante' && existing.impact !== 'Bloqueante') {
      existing.impact = 'Bloqueante';
    }
    return;
  }
  list.push(item);
}

function buildFallbackFormatRationale(
  interpretation: NormativeAnnexInterpretation
): string {
  const cfg = interpretation.suggestedOutputConfig;
  const fields = interpretation.suggestedFields || [];
  const family = cfg.recommendedFamily;

  if (fields.length === 0) {
    return `Se propone preliminarmente ${family} como familia de referencia, pero los insumos aportados no contienen aún la definición estructural de campos para confirmar el formato definitivo.`;
  }

  if (family === 'CSV') {
    const delimLabel =
      cfg.delimiter === '\t'
        ? 'tabulador (TAB)'
        : cfg.delimiter === 'Ancho fijo' || cfg.delimiter === 'N/A'
        ? 'separador por definir'
        : `"${cfg.delimiter}"`;
    return `Se recomienda CSV delimitado por ${delimLabel} en codificación ${cfg.encoding} (${
      cfg.includeHeader ? 'con encabezado de columnas' : 'sin encabezado'
    }), coherente con los ${fields.length} campo(s) tabulares identificados.`;
  }
  if (family === 'TXT') {
    const modeDesc =
      cfg.delimiter === 'Ancho fijo'
        ? 'posicional de ancho fijo'
        : `texto plano delimitado por "${cfg.delimiter}"`;
    return `Se recomienda TXT (${modeDesc}, ${cfg.encoding}) acorde con la estructura de registros y ${fields.length} campo(s) documentados.`;
  }
  if (family === 'XML' || family === 'XBRL') {
    return `Se recomienda ${family} (${cfg.encoding}${
      cfg.xmlRootElement ? `, elemento raíz <${cfg.xmlRootElement}>` : ''
    }) por la naturaleza jerárquica/taxonómica de los ${fields.length} elemento(s) detectados.`;
  }
  return `Se recomienda ${family} (${cfg.encoding}) conforme a la especificación técnica encontrada para los ${fields.length} campo(s) propuestos.`;
}

/**
 * Deterministically evaluates sufficiency ("qué encontró" vs "qué falta") and
 * technical coherence of a TOTALiA® NormativeAnnexInterpretation, combining any
 * model-reported assessment with objective structural rules so gaps are never hidden.
 */
export function evaluateAnnexSufficiency(
  interpretation: NormativeAnnexInterpretation
): AnnexSufficiencyAssessment {
  const modelAssessment = interpretation.sufficiencyAssessment;
  const meta = interpretation.detectedDocumentMeta;
  const cfg = interpretation.suggestedOutputConfig;
  const fields = interpretation.suggestedFields || [];
  const sections = interpretation.suggestedSections || [];
  const validations = interpretation.suggestedValidations || [];
  const contradictions = interpretation.documentaryContradictions || [];
  const uninterpreted = interpretation.uninterpretedItems || [];
  const delivery = interpretation.deliveryRequirements;

  const foundItems: AnnexFoundItem[] = [];
  const missingRequirements: AnnexMissingRequirement[] = [];
  const coherenceIssues: string[] = [];

  // 1. Seed with model-reported found items & missing requirements first (grounded in sources)
  if (modelAssessment?.foundItems) {
    for (const item of modelAssessment.foundItems) {
      if (item && item.area?.trim() && item.detail?.trim()) {
        pushUniqueFound(foundItems, {
          area: item.area.trim(),
          detail: item.detail.trim(),
          sourceRef: item.sourceRef?.trim() || undefined,
        });
      }
    }
  }
  if (modelAssessment?.missingRequirements) {
    for (const req of modelAssessment.missingRequirements) {
      if (req && req.area?.trim() && req.detail?.trim()) {
        pushUniqueMissing(missingRequirements, {
          area: req.area.trim(),
          detail: req.detail.trim(),
          impact: req.impact === 'Bloqueante' ? 'Bloqueante' : 'Recomendado',
          suggestedInput:
            req.suggestedInput?.trim() ||
            'Adjunte el documento técnico o agregue una aclaración escrita con este detalle.',
        });
      }
    }
  }

  // 2. Objective "Qué encontró" synthesis
  const allSourcesCount =
    (interpretation.additionalSources?.length || 0) > 0
      ? interpretation.additionalSources!.length
      : interpretation.complementarySourceFileName
      ? 2
      : interpretation.sourceKind === 'written_notes'
      ? 0
      : 1;

  if (allSourcesCount > 0 || interpretation.writtenContextProvided) {
    const sourceLabels: string[] = [];
    if (interpretation.additionalSources && interpretation.additionalSources.length > 0) {
      sourceLabels.push(
        ...interpretation.additionalSources.map((s) => `${s.fileName} (${s.role})`)
      );
    } else if (interpretation.sourceKind !== 'written_notes' && interpretation.sourceFileName) {
      sourceLabels.push(interpretation.sourceFileName);
      if (interpretation.complementarySourceFileName) {
        sourceLabels.push(
          `${interpretation.complementarySourceFileName} (Análisis regulatorio interno)`
        );
      }
    }
    if (interpretation.writtenContextProvided) {
      sourceLabels.push('Datos escritos / contexto técnico del usuario');
    }
    if (sourceLabels.length > 0) {
      pushUniqueFound(foundItems, {
        area: 'Fuentes analizadas',
        detail: `${sourceLabels.length} insumo(s) procesado(s): ${sourceLabels.join(' · ')}.`,
      });
    }
  }

  if (meta.regulatorShortOrName?.trim() || meta.country?.trim()) {
    pushUniqueFound(foundItems, {
      area: 'Jurisdicción y organismo receptor',
      detail: [
        meta.regulatorShortOrName?.trim() || 'Organismo por confirmar',
        meta.country?.trim() || 'País por confirmar',
      ].join(' · '),
      sourceRef: meta.normativeReference?.trim() || undefined,
    });
  }

  if (meta.formatCode?.trim() || meta.formatName?.trim() || meta.normativeReference?.trim()) {
    const labelParts = [
      meta.formatCode?.trim(),
      meta.formatName?.trim(),
      meta.periodicity && meta.periodicity !== 'No especificado'
        ? `Periodicidad: ${meta.periodicity}`
        : '',
    ].filter(Boolean);
    if (labelParts.length > 0) {
      pushUniqueFound(foundItems, {
        area: 'Identificación del reporte',
        detail: labelParts.join(' — '),
        sourceRef: meta.normativeReference?.trim() || undefined,
      });
    }
  }

  if (fields.length > 0) {
    const explicitCount = fields.filter((f) => f.evidenceLevel === 'Explícito').length;
    const inferredCount = fields.filter((f) => f.evidenceLevel === 'Inferido').length;
    const pendingCount = fields.filter(
      (f) =>
        f.evidenceLevel === 'Pendiente' ||
        (f.pendingAttributes && f.pendingAttributes.length > 0)
    ).length;

    pushUniqueFound(foundItems, {
      area: 'Estructura de campos y secciones',
      detail: `${fields.length} campo(s) identificado(s)${
        sections.length > 0 ? ` en ${sections.length} sección(es)` : ''
      } (${explicitCount} explícito(s), ${inferredCount} inferido(s), ${pendingCount} con atributos pendientes).`,
    });
  }

  if (cfg.recommendedFamily) {
    const delimText =
      cfg.delimiter && cfg.delimiter !== 'N/A'
        ? ` · Separador: ${cfg.delimiter === '\t' ? 'Tabulador' : cfg.delimiter}`
        : '';
    pushUniqueFound(foundItems, {
      area: 'Formato técnico sugerido',
      detail: `${cfg.recommendedFamily} (${cfg.encoding}${delimText}${
        cfg.fileNamePattern ? ` · Patrón: ${cfg.fileNamePattern}` : ''
      }).`,
    });
  }

  if (validations.length > 0) {
    const blockingRules = validations.filter((v) => v.severity === 'Bloqueante').length;
    pushUniqueFound(foundItems, {
      area: 'Reglas de validación',
      detail: `${validations.length} validación(es) detectada(s) (${blockingRules} bloqueante(s), ${
        validations.length - blockingRules
      } advertencia(s)).`,
    });
  }

  if (
    delivery &&
    (delivery.transmissionChannel?.trim() ||
      delivery.packaging !== 'Sin empaquetar' ||
      delivery.digitalSignatureRequired ||
      delivery.encryptionRequired ||
      delivery.isMultiFile)
  ) {
    const delivParts: string[] = [];
    if (delivery.transmissionChannel?.trim()) {
      delivParts.push(`Canal: ${delivery.transmissionChannel.trim()}`);
    }
    if (delivery.packaging && delivery.packaging !== 'Sin empaquetar') {
      delivParts.push(`Empaquetado: ${delivery.packaging}`);
    }
    if (delivery.isMultiFile) {
      delivParts.push(`Multiarchivo (${delivery.packageFiles.length} archivo(s))`);
    }
    if (delivery.digitalSignatureRequired) {
      delivParts.push(`Firma: ${delivery.digitalSignatureStandard || 'Requerida'}`);
    }
    if (delivery.encryptionRequired) {
      delivParts.push(`Cifrado: ${delivery.encryptionDetail || delivery.encryptionPolicy || 'Requerido'}`);
    }
    pushUniqueFound(foundItems, {
      area: 'Condiciones de entrega',
      detail: delivParts.join(' · '),
      sourceRef: delivery.documentLocation?.trim() || undefined,
    });
  }

  // 3. Objective "Qué falta" + Technical Coherence checks
  if (fields.length === 0) {
    pushUniqueMissing(missingRequirements, {
      area: 'Diccionario o listado de campos del reporte',
      detail:
        'Los insumos aportados no contienen columnas, posiciones o elementos de datos suficientes para construir la estructura del archivo de salida.',
      impact: 'Bloqueante',
      suggestedInput:
        'Adjunte el anexo técnico / diccionario de datos (PDF, Excel o Word) o liste los campos esperados (nombre, tipo, longitud y obligatoriedad) en los datos escritos.',
    });
  }

  const isFixedWidth = cfg.delimiter === 'Ancho fijo';
  const fieldsMissingLength = fields.filter(
    (f) => !Number.isFinite(f.length) || Number(f.length) <= 0
  );
  const fieldsWithPendingAttrs = fields.filter(
    (f) => f.pendingAttributes && f.pendingAttributes.length > 0
  );

  if (cfg.recommendedFamily === 'CSV' && (cfg.delimiter === 'Ancho fijo' || cfg.delimiter === 'N/A')) {
    coherenceIssues.push(
      `Inconsistencia de formato: se recomendó CSV pero el separador figura como "${cfg.delimiter}". Debe definirse un delimitador explícito (;, ,, | o tabulador) o cambiar a TXT de ancho fijo.`
    );
    pushUniqueMissing(missingRequirements, {
      area: 'Separador de columnas para formato CSV',
      detail:
        'Se identificó una estructura tabular CSV pero no se confirmó el carácter delimitador de columnas.',
      impact: 'Bloqueante',
      suggestedInput:
        'Indique en los datos escritos el separador oficial (punto y coma ";", coma ",", pipe "|" o tabulador) o adjunte un archivo de ejemplo.',
    });
  }

  if (isFixedWidth && fields.length > 0 && fieldsMissingLength.length > 0) {
    coherenceIssues.push(
      `Formato de ancho fijo con longitudes incompletas: ${fieldsMissingLength.length} de ${fields.length} campo(s) no especifican longitud exacta.`
    );
    pushUniqueMissing(missingRequirements, {
      area: 'Longitudes y posiciones de ancho fijo',
      detail: `${fieldsMissingLength.length} campo(s) (${fieldsMissingLength
        .slice(0, 4)
        .map((f) => f.technicalName)
        .join(', ')}${fieldsMissingLength.length > 4 ? '…' : ''}) no tienen longitud definida para serialización posicional.`,
      impact: 'Bloqueante',
      suggestedInput:
        'Adjunte la tabla técnica de posiciones inicio/fin o indique la longitud de cada campo en las aclaraciones escritas.',
    });
  }

  if (
    (cfg.recommendedFamily === 'XML' || cfg.recommendedFamily === 'XBRL') &&
    fields.length > 0 &&
    !(cfg.xmlRootElement || '').trim()
  ) {
    coherenceIssues.push(
      `Formato ${cfg.recommendedFamily} sin nodo raíz explícito: no se identificó el nombre del elemento raíz (xmlRootElement) ni el esquema XSD.`
    );
    pushUniqueMissing(missingRequirements, {
      area: `Elemento raíz y esquema ${cfg.recommendedFamily}`,
      detail: `No se especificó el nodo raíz ni el namespace oficial para el archivo ${cfg.recommendedFamily}.`,
      impact: 'Recomendado',
      suggestedInput:
        'Adjunte el archivo XSD / ejemplo XML o escriba el nombre del nodo raíz y namespace esperado.',
    });
  }

  if (fieldsWithPendingAttrs.length > 0) {
    const samplePending = fieldsWithPendingAttrs
      .slice(0, 4)
      .map((f) => `${f.technicalName} (${(f.pendingAttributes || []).join(', ')})`)
      .join('; ');
    pushUniqueMissing(missingRequirements, {
      area: 'Atributos técnicos pendientes en campos',
      detail: `${fieldsWithPendingAttrs.length} campo(s) tienen atributos sin confirmar en los documentos: ${samplePending}${
        fieldsWithPendingAttrs.length > 4 ? '…' : ''
      }.`,
      impact: isFixedWidth && fieldsMissingLength.length > 0 ? 'Bloqueante' : 'Recomendado',
      suggestedInput:
        'Complete estos atributos en el paso de estructura o adjunte el diccionario técnico / ejemplos de valores.',
    });
  }

  if (!meta.regulatorShortOrName?.trim() || !meta.country?.trim()) {
    pushUniqueMissing(missingRequirements, {
      area: 'País y organismo receptor',
      detail: `Falta confirmar ${[
        !meta.country?.trim() ? 'país/jurisdicción' : '',
        !meta.regulatorShortOrName?.trim() ? 'organismo receptor' : '',
      ]
        .filter(Boolean)
        .join(' y ')} en los insumos proporcionados.`,
      impact: 'Recomendado',
      suggestedInput:
        'Indique el país y el regulador destinatario en los datos escritos o seleccione los valores en la ficha de revisión.',
    });
  }

  if (!meta.formatCode?.trim() && !meta.formatName?.trim()) {
    pushUniqueMissing(missingRequirements, {
      area: 'Código y nombre oficial del formato',
      detail:
        'No se identificó un código oficial ni nombre formal del formato regulatorio en los insumos cargados.',
      impact: 'Recomendado',
      suggestedInput:
        'Adjunte la carátula de la circular/anexo o escriba el código y nombre del reporte.',
    });
  }

  if (contradictions.length > 0) {
    coherenceIssues.push(
      `Se detectaron ${contradictions.length} contradicción(es) entre las fuentes analizadas que deben resolverse antes de confirmar el borrador.`
    );
    pushUniqueMissing(missingRequirements, {
      area: 'Contradicciones entre documentos',
      detail: `Existen ${contradictions.length} divergencia(s) entre las fuentes (ej. ${contradictions
        .slice(0, 2)
        .map((c) => `${c.elementKey}: ${c.attribute}`)
        .join('; ')}).`,
      impact: 'Bloqueante',
      suggestedInput:
        'Revise las contradicciones en la pestaña correspondiente o aclare por escrito cuál fuente prevalece.',
    });
  }

  // Surface any model uninterpreted items not already covered
  for (const u of uninterpreted) {
    if (!u.aspect?.trim()) continue;
    pushUniqueMissing(missingRequirements, {
      area: u.aspect.trim(),
      detail: u.reason?.trim() || 'Aspecto no determinado con certeza en los insumos cargados.',
      impact:
        u.category === 'Campos y longitudes' && fields.length === 0
          ? 'Bloqueante'
          : 'Recomendado',
      suggestedInput:
        u.recommendedAction?.trim() ||
        'Adjunte un documento complementario o aclare este punto en los datos escritos.',
    });
  }

  // 4. Determine final sufficiency status
  const blockingCount = missingRequirements.filter((m) => m.impact === 'Bloqueante').length;

  let status: AnnexSufficiencyStatus;
  if (
    fields.length === 0 ||
    (modelAssessment?.status === 'Insuficiente' && fields.length < 2) ||
    (interpretation.confidenceLevel === 'Baja' && blockingCount >= 2)
  ) {
    status = 'Insuficiente';
  } else if (
    blockingCount > 0 ||
    coherenceIssues.length > 0 ||
    fieldsWithPendingAttrs.length > 0 ||
    uninterpreted.length > 0 ||
    modelAssessment?.status === 'Parcial' ||
    interpretation.confidenceLevel === 'Baja'
  ) {
    status = 'Parcial';
  } else {
    status = 'Suficiente';
  }

  const summaryHeadline =
    status === 'Insuficiente'
      ? 'Información insuficiente para construir la estructura completa del reporte'
      : status === 'Parcial'
      ? `Estructura preliminar generada (${fields.length} campo(s)), pero faltan definiciones para cerrarla`
      : `Insumos suficientes y coherentes: ${fields.length} campo(s) listos en formato ${cfg.recommendedFamily}`;

  const formatRationale =
    modelAssessment?.formatRationale?.trim() || buildFallbackFormatRationale(interpretation);

  const coherenceSummary =
    modelAssessment?.coherenceSummary?.trim() ||
    (coherenceIssues.length > 0
      ? `Se identificaron ${coherenceIssues.length} punto(s) de coherencia que requieren revisión antes de confirmar la estructura definitiva.`
      : allSourcesCount > 1 || (allSourcesCount >= 1 && interpretation.writtenContextProvided)
      ? `Los ${
          allSourcesCount + (interpretation.writtenContextProvided ? 1 : 0)
        } insumos fueron cruzados de forma coherente hacia la estructura ${cfg.recommendedFamily} propuesta.`
      : `La estructura propuesta es técnicamente consistente con la familia ${cfg.recommendedFamily} y los datos extraídos.`);

  // Put blocking requirements first so the user sees critical gaps immediately
  missingRequirements.sort((a, b) => {
    if (a.impact === b.impact) return 0;
    return a.impact === 'Bloqueante' ? -1 : 1;
  });

  return {
    status,
    summaryHeadline,
    formatRationale,
    coherenceSummary,
    coherenceIssues,
    foundItems,
    missingRequirements,
  };
}
