import type { NormativeSourceDoc } from './types.ts';
import type {
  DocumentaryContradictionItem,
  EvidenceClassificationLevel,
  InterpretedFieldProposal,
  InterpretedValidationProposal,
  NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import {
  createComplementarySourceDocFromInterpretation,
  createNormativeSourceDocFromInterpretation,
  inferEvidenceLevel,
} from './annexInterpreterTypes.ts';
import { normalizeSearchText } from './jurisdictionsCatalog.ts';

export interface FieldComparisonPair {
  technicalName: string;
  labelA: string;
  labelB: string;
  orderA: number;
  orderB: number;
  fieldA: InterpretedFieldProposal;
  fieldB: InterpretedFieldProposal;
  evidenceLevelA: EvidenceClassificationLevel;
  evidenceLevelB: EvidenceClassificationLevel;
  sourceOriginB: string;
}

export interface FieldPropertyDifference {
  technicalName: string;
  label: string;
  attribute:
    | 'order'
    | 'dataType'
    | 'length'
    | 'precision_scale'
    | 'positions'
    | 'required'
    | 'description'
    | 'formatMask'
    | 'allowedValues';
  valueInOfficialA: string;
  valueInComplementedB: string;
  evidenceLevelA: EvidenceClassificationLevel;
  evidenceLevelB: EvidenceClassificationLevel;
  isContradiction: boolean;
  detail: string;
}

export interface ValidationRuleComparisonItem {
  key: string;
  status: 'En ambos (igual)' | 'Solo en Escenario A (Oficial)' | 'Solo en Escenario B (Complementado)' | 'Modificada entre A y B';
  targetField: string;
  name: string;
  ruleA?: InterpretedValidationProposal;
  ruleB?: InterpretedValidationProposal;
  differenceSummary: string;
  isContradiction: boolean;
}

export interface AdditionalInterpretationItem {
  elementType: 'Campo' | 'Propiedad' | 'Validación' | 'Entrega';
  elementKey: string;
  origin: 'Análisis interno complementario' | 'Inferencia TOTALiA®';
  evidenceLevel: EvidenceClassificationLevel;
  description: string;
  requiresExplicitAcceptance: true;
}

export interface ComparisonMergeProposal {
  id: string;
  kind:
    | 'add_field_from_b'
    | 'enrich_pending_from_b'
    | 'update_property_from_b'
    | 'add_validation_from_b'
    | 'resolve_contradiction_keep_official'
    | 'resolve_contradiction_adopt_b';
  elementKey: string;
  title: string;
  officialValue: string;
  proposedValue: string;
  sourceOrigin: string;
  evidenceLevel: EvidenceClassificationLevel;
  isContradiction: boolean;
  recommendedDefault: boolean;
  fieldIndexInB?: number;
  validationIndexInB?: number;
}

export interface DocumentInterpretationComparisonReport {
  officialSourceDoc: NormativeSourceDoc;
  complementarySourceDoc?: NormativeSourceDoc;
  scenarioAFileName: string;
  scenarioBFileName: string;
  complementaryFileName: string;
  fieldsInBoth: FieldComparisonPair[];
  fieldsOnlyInOfficial: InterpretedFieldProposal[];
  fieldsOnlyInComplemented: InterpretedFieldProposal[];
  orderChanges: FieldPropertyDifference[];
  typeDifferences: FieldPropertyDifference[];
  lengthDifferences: FieldPropertyDifference[];
  requirednessDifferences: FieldPropertyDifference[];
  descriptionDifferences: FieldPropertyDifference[];
  ruleDifferences: ValidationRuleComparisonItem[];
  additionalInterpretations: AdditionalInterpretationItem[];
  contradictions: DocumentaryContradictionItem[];
  selectableProposals: ComparisonMergeProposal[];
  summaryCounts: {
    fieldsInBoth: number;
    fieldsOnlyInOfficial: number;
    fieldsOnlyInComplemented: number;
    orderChanges: number;
    typeDifferences: number;
    lengthDifferences: number;
    requirednessDifferences: number;
    descriptionDifferences: number;
    ruleDifferences: number;
    additionalInterpretations: number;
    contradictions: number;
    explicitInOfficial: number;
    inferredInComplemented: number;
  };
  governanceNotice: string;
}

function normalizeFieldKey(f: InterpretedFieldProposal): string {
  return normalizeSearchText(f.technicalName || f.label).replace(/\s+/g, '_');
}

function getFieldOrder(f: InterpretedFieldProposal, idx: number): number {
  return typeof f.normativeOrder === 'number' && f.normativeOrder > 0
    ? f.normativeOrder
    : idx + 1;
}

/**
 * Compares Scenario A (official normative annex alone) against Scenario B (same official
 * annex complemented with an internal regulatory analysis document).
 * Preserves independent provenance per source, separates explicit normative properties from
 * AI/internal inferences, detects documentary contradictions, and NEVER auto-merges into a
 * configuration without explicit user acceptance.
 */
export function compareDocumentInterpretations(params: {
  scenarioA: NormativeAnnexInterpretation;
  scenarioB: NormativeAnnexInterpretation;
  officialSourceDoc?: NormativeSourceDoc;
  complementarySourceDoc?: NormativeSourceDoc;
}): DocumentInterpretationComparisonReport {
  const { scenarioA, scenarioB } = params;

  const officialSourceDoc =
    params.officialSourceDoc ||
    createNormativeSourceDocFromInterpretation(scenarioA, {
      sourceRole: 'Anexo normativo oficial',
    });

  const complementarySourceDoc =
    params.complementarySourceDoc ||
    createComplementarySourceDocFromInterpretation(scenarioB, officialSourceDoc.id);

  const fieldsInBoth: FieldComparisonPair[] = [];
  const fieldsOnlyInOfficial: InterpretedFieldProposal[] = [];
  const fieldsOnlyInComplemented: InterpretedFieldProposal[] = [];
  const orderChanges: FieldPropertyDifference[] = [];
  const typeDifferences: FieldPropertyDifference[] = [];
  const lengthDifferences: FieldPropertyDifference[] = [];
  const requirednessDifferences: FieldPropertyDifference[] = [];
  const descriptionDifferences: FieldPropertyDifference[] = [];
  const additionalInterpretations: AdditionalInterpretationItem[] = [];
  const contradictions: DocumentaryContradictionItem[] = [
    ...(scenarioB.documentaryContradictions || []),
  ];
  const selectableProposals: ComparisonMergeProposal[] = [];

  const contradictionKeys = new Set(
    contradictions.map(
      (c) => `${c.elementKey.toLowerCase()}|${c.attribute.toLowerCase()}`
    )
  );

  const addContradiction = (item: DocumentaryContradictionItem) => {
    const key = `${item.elementKey.toLowerCase()}|${item.attribute.toLowerCase()}`;
    if (!contradictionKeys.has(key)) {
      contradictionKeys.add(key);
      contradictions.push(item);
    }
  };

  const mapB = new Map<string, { field: InterpretedFieldProposal; index: number }>();
  scenarioB.suggestedFields.forEach((f, idx) => {
    mapB.set(normalizeFieldKey(f), { field: f, index: idx });
  });

  const matchedKeysB = new Set<string>();

  scenarioA.suggestedFields.forEach((fA, idxA) => {
    const key = normalizeFieldKey(fA);
    const matchB = mapB.get(key);
    const orderA = getFieldOrder(fA, idxA);
    const evA = inferEvidenceLevel(fA.evidenceLevel, fA.evidenceNote);

    if (!matchB) {
      fieldsOnlyInOfficial.push(fA);
      if (evA === 'Explícito') {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'presencia_campo',
          officialAnnexValue: `Presente explícitamente en el anexo oficial (orden ${orderA})`,
          internalAnalysisValue: 'Omitido en la interpretación complementada (Escenario B)',
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: scenarioB.complementarySourceFileName || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance:
            'Conservar el campo del anexo normativo oficial; el análisis interno no puede suprimir campos obligatorios de la norma.',
        });
      }
      return;
    }

    matchedKeysB.add(key);
    const { field: fB, index: idxB } = matchB;
    const orderB = getFieldOrder(fB, idxB);
    const evB = inferEvidenceLevel(fB.evidenceLevel, fB.evidenceNote);

    fieldsInBoth.push({
      technicalName: fA.technicalName,
      labelA: fA.label,
      labelB: fB.label,
      orderA,
      orderB,
      fieldA: fA,
      fieldB: fB,
      evidenceLevelA: evA,
      evidenceLevelB: evB,
      sourceOriginB: fB.sourceOrigin || 'Ambos (coincidente)',
    });

    // 1. Order differences
    if (orderA !== orderB) {
      const isConflict = evA === 'Explícito';
      orderChanges.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'order',
        valueInOfficialA: `Orden #${orderA}`,
        valueInComplementedB: `Orden #${orderB}`,
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `El orden normativo cambió de #${orderA} (anexo oficial) a #${orderB} (Escenario B).`,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'orden_normativo',
          officialAnnexValue: `Orden #${orderA}`,
          internalAnalysisValue: `Orden #${orderB}`,
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance:
            'Respetar el orden posicional/secuencial declarado en el anexo normativo oficial.',
        });
      }
    }

    // 2. Data type differences
    if (fA.dataType !== fB.dataType) {
      const isConflict = evA === 'Explícito';
      typeDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'dataType',
        valueInOfficialA: fA.dataType,
        valueInComplementedB: fB.dataType,
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `Tipo de dato difiere: "${fA.dataType}" en anexo oficial vs. "${fB.dataType}" en Escenario B.`,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'tipo_dato',
          officialAnnexValue: fA.dataType,
          internalAnalysisValue: fB.dataType,
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance:
            'Validar el tipo de dato directamente contra la tabla oficial del regulador antes de aceptar cambios.',
        });
      }
      selectableProposals.push({
        id: `PROP-TYPE-${fA.technicalName}`,
        kind: isConflict ? 'resolve_contradiction_adopt_b' : 'update_property_from_b',
        elementKey: fA.technicalName,
        title: `Tipo de dato de "${fA.technicalName}": ${fA.dataType} -> ${fB.dataType}`,
        officialValue: fA.dataType,
        proposedValue: fB.dataType,
        sourceOrigin: fB.sourceOrigin || 'Análisis interno complementario',
        evidenceLevel: evB,
        isContradiction: isConflict,
        recommendedDefault: false,
        fieldIndexInB: idxB,
      });
    }

    // 3. Length / precision / scale / positions differences
    if (fA.length !== fB.length) {
      const wasPendingInA = !fA.length || fA.length <= 0;
      const isConflict = !wasPendingInA && evA === 'Explícito' && fB.length > 0;
      lengthDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'length',
        valueInOfficialA: wasPendingInA ? 'Pendiente (no definida)' : String(fA.length),
        valueInComplementedB: fB.length > 0 ? String(fB.length) : 'Pendiente',
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: wasPendingInA
          ? `Longitud faltante en Escenario A fue complementada con ${fB.length} en Escenario B.`
          : `Longitud difiere: ${fA.length} en anexo oficial vs. ${fB.length} en Escenario B.`,
      });

      if (wasPendingInA && fB.length > 0) {
        additionalInterpretations.push({
          elementType: 'Propiedad',
          elementKey: `${fA.technicalName}.length`,
          origin:
            fB.sourceOrigin === 'Análisis interno complementario'
              ? 'Análisis interno complementario'
              : 'Inferencia TOTALiA®',
          evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
          description: `El análisis complementario aporta longitud ${fB.length} para un campo cuya longitud estaba pendiente en el anexo aislado.`,
          requiresExplicitAcceptance: true,
        });
        selectableProposals.push({
          id: `PROP-LEN-FILL-${fA.technicalName}`,
          kind: 'enrich_pending_from_b',
          elementKey: fA.technicalName,
          title: `Completar longitud pendiente de "${fA.technicalName}" con ${fB.length}`,
          officialValue: 'Pendiente',
          proposedValue: String(fB.length),
          sourceOrigin: fB.sourceOrigin || 'Análisis interno complementario',
          evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
          isContradiction: false,
          recommendedDefault: false,
          fieldIndexInB: idxB,
        });
      } else if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'longitud',
          officialAnnexValue: String(fA.length),
          internalAnalysisValue: String(fB.length),
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance:
            'Prevalece la longitud oficial del anexo normativo; confirme si el análisis interno se refiere a una versión distinta.',
        });
        selectableProposals.push({
          id: `PROP-LEN-CONF-${fA.technicalName}`,
          kind: 'resolve_contradiction_adopt_b',
          elementKey: fA.technicalName,
          title: `Conflicto de longitud en "${fA.technicalName}": Oficial ${fA.length} vs. Complementado ${fB.length}`,
          officialValue: String(fA.length),
          proposedValue: String(fB.length),
          sourceOrigin: fB.sourceOrigin || 'En conflicto (Oficial vs. Interno)',
          evidenceLevel: 'Contradictorio',
          isContradiction: true,
          recommendedDefault: false,
          fieldIndexInB: idxB,
        });
      }
    }

    if (
      (fA.dataType === 'Decimal' || fB.dataType === 'Decimal') &&
      ((fA.precision || 0) !== (fB.precision || 0) || (fA.scale ?? -1) !== (fB.scale ?? -1))
    ) {
      const aPrecScale = `${fA.precision || 0},${fA.scale ?? 0}`;
      const bPrecScale = `${fB.precision || 0},${fB.scale ?? 0}`;
      const isConflict = evA === 'Explícito' && Boolean(fA.precision && fA.precision > 0);
      lengthDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'precision_scale',
        valueInOfficialA: aPrecScale,
        valueInComplementedB: bPrecScale,
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `Precisión/escala difiere: (${aPrecScale}) en A vs. (${bPrecScale}) en B.`,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'precision_escala',
          officialAnnexValue: aPrecScale,
          internalAnalysisValue: bPrecScale,
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance: 'Verificar decimales exigidos por el regulador en el anexo oficial.',
        });
      }
    }

    if (
      (fA.startPosition || 0) !== (fB.startPosition || 0) ||
      (fA.endPosition || 0) !== (fB.endPosition || 0)
    ) {
      const aPos = `${fA.startPosition || 0}..${fA.endPosition || 0}`;
      const bPos = `${fB.startPosition || 0}..${fB.endPosition || 0}`;
      const isConflict = evA === 'Explícito' && Boolean(fA.startPosition && fA.startPosition > 0);
      lengthDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'positions',
        valueInOfficialA: aPos,
        valueInComplementedB: bPos,
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `Posiciones difieren: ${aPos} (A) vs. ${bPos} (B).`,
      });
    }

    // 4. Requiredness differences
    if (Boolean(fA.required) !== Boolean(fB.required)) {
      const wasPendingReq = fA.requiredSpecified === false;
      const isConflict = !wasPendingReq && evA === 'Explícito';
      requirednessDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'required',
        valueInOfficialA: wasPendingReq
          ? 'Pendiente'
          : fA.required
          ? 'Obligatorio'
          : 'Opcional',
        valueInComplementedB: fB.required ? 'Obligatorio' : 'Opcional',
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `Obligatoriedad difiere entre anexo oficial (${
          fA.required ? 'Obligatorio' : 'Opcional'
        }) y Escenario B (${fB.required ? 'Obligatorio' : 'Opcional'}).`,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'obligatoriedad',
          officialAnnexValue: fA.required ? 'Obligatorio' : 'Opcional',
          internalAnalysisValue: fB.required ? 'Obligatorio' : 'Opcional',
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance:
            'Confirmar con el anexo oficial si el campo es obligatorio u opcional.',
        });
      }
      selectableProposals.push({
        id: `PROP-REQ-${fA.technicalName}`,
        kind: wasPendingReq
          ? 'enrich_pending_from_b'
          : isConflict
          ? 'resolve_contradiction_adopt_b'
          : 'update_property_from_b',
        elementKey: fA.technicalName,
        title: `Obligatoriedad de "${fA.technicalName}": ${
          fB.required ? 'Obligatorio' : 'Opcional'
        }`,
        officialValue: wasPendingReq
          ? 'Pendiente'
          : fA.required
          ? 'Obligatorio'
          : 'Opcional',
        proposedValue: fB.required ? 'Obligatorio' : 'Opcional',
        sourceOrigin: fB.sourceOrigin || 'Análisis interno complementario',
        evidenceLevel: isConflict ? 'Contradictorio' : evB,
        isContradiction: isConflict,
        recommendedDefault: false,
        fieldIndexInB: idxB,
      });
    }

    // 5. Description, mask, and allowed values differences
    if (
      normalizeSearchText(fA.description || '') !==
      normalizeSearchText(fB.description || '')
    ) {
      descriptionDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'description',
        valueInOfficialA: fA.description || '(sin descripción)',
        valueInComplementedB: fB.description || '(sin descripción)',
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: false,
        detail: 'Descripción funcional ampliada o matizada en el Escenario B.',
      });
      if ((fB.description || '').length > (fA.description || '').length + 15) {
        additionalInterpretations.push({
          elementType: 'Propiedad',
          elementKey: `${fA.technicalName}.description`,
          origin: 'Análisis interno complementario',
          evidenceLevel: 'Inferido',
          description: `Aclaración funcional adicional para "${fA.technicalName}": ${fB.description}`,
          requiresExplicitAcceptance: true,
        });
      }
    }

    if (
      normalizeSearchText(fA.formatMask || '') !==
      normalizeSearchText(fB.formatMask || '')
    ) {
      const wasEmpty = !(fA.formatMask || '').trim();
      const isConflict = !wasEmpty && evA === 'Explícito' && Boolean((fB.formatMask || '').trim());
      descriptionDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'formatMask',
        valueInOfficialA: fA.formatMask || 'Sin máscara',
        valueInComplementedB: fB.formatMask || 'Sin máscara',
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: `Máscara de formato difiere: "${fA.formatMask || 'N/A'}" vs. "${fB.formatMask || 'N/A'}".`,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'mascara_formato',
          officialAnnexValue: fA.formatMask,
          internalAnalysisValue: fB.formatMask,
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Media',
          resolutionGuidance: 'Verificar máscara exacta en los ejemplos oficiales del anexo.',
        });
      }
    }

    const allowedA = (fA.allowedValues || []).map((v) => v.trim()).filter(Boolean).sort();
    const allowedB = (fB.allowedValues || []).map((v) => v.trim()).filter(Boolean).sort();
    if (allowedA.join('|') !== allowedB.join('|')) {
      const wasEmpty = allowedA.length === 0;
      const isConflict = !wasEmpty && allowedB.length > 0 && evA === 'Explícito';
      descriptionDifferences.push({
        technicalName: fA.technicalName,
        label: fA.label,
        attribute: 'allowedValues',
        valueInOfficialA: allowedA.length > 0 ? allowedA.join(', ') : 'No enumerados',
        valueInComplementedB: allowedB.length > 0 ? allowedB.join(', ') : 'No enumerados',
        evidenceLevelA: evA,
        evidenceLevelB: evB,
        isContradiction: isConflict,
        detail: wasEmpty
          ? `El Escenario B complementa valores permitidos: [${allowedB.join(', ')}].`
          : `Dominio de valores permitidos difiere entre Escenario A y Escenario B.`,
      });
      if (wasEmpty && allowedB.length > 0) {
        additionalInterpretations.push({
          elementType: 'Propiedad',
          elementKey: `${fA.technicalName}.allowedValues`,
          origin: 'Análisis interno complementario',
          evidenceLevel: 'Inferido',
          description: `Valores permitidos aportados por el análisis interno: ${allowedB.join(', ')}.`,
          requiresExplicitAcceptance: true,
        });
        selectableProposals.push({
          id: `PROP-DOMAIN-${fA.technicalName}`,
          kind: 'enrich_pending_from_b',
          elementKey: fA.technicalName,
          title: `Incorporar catálogo de valores permitidos para "${fA.technicalName}"`,
          officialValue: 'Sin valores enumerados en anexo aislado',
          proposedValue: allowedB.join(', '),
          sourceOrigin: fB.sourceOrigin || 'Análisis interno complementario',
          evidenceLevel: 'Inferido',
          isContradiction: false,
          recommendedDefault: false,
          fieldIndexInB: idxB,
        });
      } else if (isConflict) {
        addContradiction({
          elementType: 'Campo',
          elementKey: fA.technicalName,
          attribute: 'valores_permitidos',
          officialAnnexValue: allowedA.join(', '),
          internalAnalysisValue: allowedB.join(', '),
          officialLocation: fA.documentLocation || 'Anexo oficial',
          internalLocation: fB.documentLocation || 'Análisis interno',
          severity: 'Alta',
          resolutionGuidance: 'Contrastar los códigos de catálogo vigentes en la circular oficial.',
        });
      }
    }
  });

  // Fields present ONLY in Scenario B (complemented with internal analysis)
  scenarioB.suggestedFields.forEach((fB, idxB) => {
    const key = normalizeFieldKey(fB);
    if (!matchedKeysB.has(key)) {
      const evB = inferEvidenceLevel(fB.evidenceLevel, fB.evidenceNote);
      fieldsOnlyInComplemented.push(fB);
      additionalInterpretations.push({
        elementType: 'Campo',
        elementKey: fB.technicalName,
        origin:
          fB.sourceOrigin === 'Análisis interno complementario'
            ? 'Análisis interno complementario'
            : 'Inferencia TOTALiA®',
        evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
        description: `Campo "${fB.label}" (${fB.technicalName}) detectado únicamente en Escenario B. No reemplazar la norma oficial sin validación.`,
        requiresExplicitAcceptance: true,
      });
      selectableProposals.push({
        id: `PROP-ADD-FLD-${fB.technicalName}`,
        kind: 'add_field_from_b',
        elementKey: fB.technicalName,
        title: `Incorporar campo adicional "${fB.label}" (${fB.technicalName}) desde Escenario B`,
        officialValue: 'No detectado en anexo aislado (Escenario A)',
        proposedValue: `${fB.dataType} · long. ${fB.length || 'Pendiente'} · ${
          fB.required ? 'Obligatorio' : 'Opcional'
        }`,
        sourceOrigin: fB.sourceOrigin || 'Análisis interno complementario',
        evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
        isContradiction: false,
        recommendedDefault: false,
        fieldIndexInB: idxB,
      });
    }
  });

  // 6. Compare validation rules
  const ruleDifferences: ValidationRuleComparisonItem[] = [];
  const makeRuleKey = (r: InterpretedValidationProposal) =>
    `${normalizeSearchText(r.targetFieldTechnicalName || '*')}|${normalizeSearchText(r.name)}`;

  const rulesMapB = new Map<string, { rule: InterpretedValidationProposal; index: number }>();
  scenarioB.suggestedValidations.forEach((r, idx) => {
    rulesMapB.set(makeRuleKey(r), { rule: r, index: idx });
  });
  const matchedRuleKeysB = new Set<string>();

  scenarioA.suggestedValidations.forEach((rA) => {
    const key = makeRuleKey(rA);
    const match = rulesMapB.get(key);
    if (!match) {
      ruleDifferences.push({
        key,
        status: 'Solo en Escenario A (Oficial)',
        targetField: rA.targetFieldTechnicalName || '*',
        name: rA.name,
        ruleA: rA,
        differenceSummary: 'Regla presente en el anexo oficial aislado pero ausente en Escenario B.',
        isContradiction: inferEvidenceLevel(rA.evidenceLevel, rA.evidenceNote) === 'Explícito',
      });
      return;
    }

    matchedRuleKeysB.add(key);
    const rB = match.rule;
    const sameExpr =
      normalizeSearchText(rA.conditionExpression) ===
      normalizeSearchText(rB.conditionExpression);
    const sameSev = rA.severity === rB.severity;
    if (!sameExpr || !sameSev) {
      const isConflict =
        inferEvidenceLevel(rA.evidenceLevel, rA.evidenceNote) === 'Explícito';
      ruleDifferences.push({
        key,
        status: 'Modificada entre A y B',
        targetField: rA.targetFieldTechnicalName || '*',
        name: rA.name,
        ruleA: rA,
        ruleB: rB,
        differenceSummary: `Severidad: ${rA.severity} -> ${rB.severity} · Condición: ${rA.conditionExpression} -> ${rB.conditionExpression}`,
        isContradiction: isConflict,
      });
      if (isConflict) {
        addContradiction({
          elementType: 'Validación',
          elementKey: rA.name,
          attribute: 'regla_validacion',
          officialAnnexValue: `${rA.severity}: ${rA.conditionExpression}`,
          internalAnalysisValue: `${rB.severity}: ${rB.conditionExpression}`,
          officialLocation: rA.documentLocation || 'Anexo oficial',
          internalLocation: rB.documentLocation || 'Análisis interno',
          severity: 'Media',
          resolutionGuidance:
            'Conservar la severidad y condición del anexo normativo oficial salvo aclaración oficial posterior.',
        });
      }
    }
  });

  scenarioB.suggestedValidations.forEach((rB, idxB) => {
    const key = makeRuleKey(rB);
    if (!matchedRuleKeysB.has(key)) {
      const evB = inferEvidenceLevel(rB.evidenceLevel, rB.evidenceNote);
      ruleDifferences.push({
        key,
        status: 'Solo en Escenario B (Complementado)',
        targetField: rB.targetFieldTechnicalName || '*',
        name: rB.name,
        ruleB: rB,
        differenceSummary: `Regla complementaria (${rB.severity}): ${rB.conditionExpression}`,
        isContradiction: false,
      });
      additionalInterpretations.push({
        elementType: 'Validación',
        elementKey: rB.name,
        origin:
          rB.sourceOrigin === 'Análisis interno complementario'
            ? 'Análisis interno complementario'
            : 'Inferencia TOTALiA®',
        evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
        description: `Validación adicional "${rB.name}" (${rB.conditionExpression}) sugerida en Escenario B.`,
        requiresExplicitAcceptance: true,
      });
      selectableProposals.push({
        id: `PROP-ADD-VAL-${idxB}`,
        kind: 'add_validation_from_b',
        elementKey: rB.targetFieldTechnicalName || '*',
        title: `Agregar validación complementaria "${rB.name}" (${rB.severity})`,
        officialValue: 'No figuraba en Escenario A',
        proposedValue: `${rB.severity} · ${rB.conditionExpression}`,
        sourceOrigin: rB.sourceOrigin || 'Análisis interno complementario',
        evidenceLevel: evB === 'Explícito' ? 'Inferido' : evB,
        isContradiction: false,
        recommendedDefault: false,
        validationIndexInB: idxB,
      });
    }
  });

  const explicitInOfficial = scenarioA.suggestedFields.filter(
    (f) => inferEvidenceLevel(f.evidenceLevel, f.evidenceNote) === 'Explícito'
  ).length;
  const inferredInComplemented = scenarioB.suggestedFields.filter((f) => {
    const lvl = inferEvidenceLevel(f.evidenceLevel, f.evidenceNote);
    return lvl === 'Inferido' || f.sourceOrigin === 'Análisis interno complementario';
  }).length;

  return {
    officialSourceDoc,
    complementarySourceDoc,
    scenarioAFileName: scenarioA.sourceFileName,
    scenarioBFileName: scenarioB.sourceFileName,
    complementaryFileName:
      scenarioB.complementarySourceFileName || 'Análisis regulatorio interno',
    fieldsInBoth,
    fieldsOnlyInOfficial,
    fieldsOnlyInComplemented,
    orderChanges,
    typeDifferences,
    lengthDifferences,
    requirednessDifferences,
    descriptionDifferences,
    ruleDifferences,
    additionalInterpretations,
    contradictions,
    selectableProposals,
    summaryCounts: {
      fieldsInBoth: fieldsInBoth.length,
      fieldsOnlyInOfficial: fieldsOnlyInOfficial.length,
      fieldsOnlyInComplemented: fieldsOnlyInComplemented.length,
      orderChanges: orderChanges.length,
      typeDifferences: typeDifferences.length,
      lengthDifferences: lengthDifferences.length,
      requirednessDifferences: requirednessDifferences.length,
      descriptionDifferences: descriptionDifferences.length,
      ruleDifferences: ruleDifferences.length,
      additionalInterpretations: additionalInterpretations.length,
      contradictions: contradictions.length,
      explicitInOfficial,
      inferredInComplemented,
    },
    governanceNotice:
      'El anexo normativo oficial (Escenario A) es la autoridad primaria. El análisis regulatorio interno (Escenario B) es estrictamente complementario y ninguna diferencia o propuesta adicional se fusiona en la configuración sin aceptación explícita del usuario.',
  };
}

/**
 * Produces a user-accepted merged NormativeAnnexInterpretation starting from Scenario A
 * (official annex) and applying ONLY the proposal IDs explicitly accepted by the user.
 * Never mutates Scenario A or Scenario B and preserves independent provenance metadata.
 */
export function applyAcceptedComparisonProposals(params: {
  scenarioA: NormativeAnnexInterpretation;
  scenarioB: NormativeAnnexInterpretation;
  comparison: DocumentInterpretationComparisonReport;
  acceptedProposalIds: string[];
}): {
  mergedInterpretation: NormativeAnnexInterpretation;
  appliedProposalCount: number;
} {
  const { scenarioA, scenarioB, comparison, acceptedProposalIds } = params;
  const acceptedSet = new Set(acceptedProposalIds);
  const selected = comparison.selectableProposals.filter((p) => acceptedSet.has(p.id));

  const nextFields = scenarioA.suggestedFields.map((f) => ({ ...f }));
  const nextValidations = scenarioA.suggestedValidations.map((v) => ({ ...v }));

  for (const prop of selected) {
    if (prop.kind === 'add_field_from_b' && prop.fieldIndexInB !== undefined) {
      const fB = scenarioB.suggestedFields[prop.fieldIndexInB];
      if (fB) {
        nextFields.push({
          ...fB,
          normativeOrder: nextFields.length + 1,
          evidenceLevel: fB.evidenceLevel === 'Explícito' ? 'Inferido' : fB.evidenceLevel,
          sourceOrigin: 'Análisis interno complementario',
          normativeProtected: false,
        });
      }
    } else if (
      (prop.kind === 'enrich_pending_from_b' ||
        prop.kind === 'update_property_from_b' ||
        prop.kind === 'resolve_contradiction_adopt_b') &&
      prop.fieldIndexInB !== undefined
    ) {
      const fB = scenarioB.suggestedFields[prop.fieldIndexInB];
      if (!fB) continue;
      const idxA = nextFields.findIndex(
        (f) => normalizeFieldKey(f) === normalizeFieldKey(fB)
      );
      if (idxA >= 0) {
        const cur = nextFields[idxA];
        if (prop.id.startsWith('PROP-LEN-')) {
          cur.length = fB.length;
          cur.pendingAttributes = (cur.pendingAttributes || []).filter(
            (a) => a !== 'length'
          );
        } else if (prop.id.startsWith('PROP-TYPE-')) {
          cur.dataType = fB.dataType;
        } else if (prop.id.startsWith('PROP-REQ-')) {
          cur.required = fB.required;
          cur.requiredSpecified = true;
          cur.pendingAttributes = (cur.pendingAttributes || []).filter(
            (a) => a !== 'required'
          );
        } else if (prop.id.startsWith('PROP-DOMAIN-')) {
          cur.allowedValues = fB.allowedValues ? [...fB.allowedValues] : cur.allowedValues;
          cur.pendingAttributes = (cur.pendingAttributes || []).filter(
            (a) => a !== 'allowedValues'
          );
        }
        cur.evidenceNote = `${cur.evidenceNote} | Complemento aceptado manualmente desde "${
          scenarioB.complementarySourceFileName || 'análisis interno'
        }".`;
      }
    } else if (
      prop.kind === 'add_validation_from_b' &&
      prop.validationIndexInB !== undefined
    ) {
      const vB = scenarioB.suggestedValidations[prop.validationIndexInB];
      if (vB) {
        nextValidations.push({
          ...vB,
          evidenceLevel: vB.evidenceLevel === 'Explícito' ? 'Inferido' : vB.evidenceLevel,
          sourceOrigin: 'Análisis interno complementario',
          normativeProtected: false,
        });
      }
    }
  }

  const mergedInterpretation: NormativeAnnexInterpretation = {
    ...scenarioA,
    interpretationScenario:
      selected.length > 0 ? 'B_ANEXO_Y_ANALISIS_INTERNO' : 'A_ANEXO_OFICIAL',
    complementarySourceFileName:
      selected.length > 0 ? scenarioB.complementarySourceFileName : undefined,
    complementarySourceKind:
      selected.length > 0 ? scenarioB.complementarySourceKind : undefined,
    complementarySourceSha256:
      selected.length > 0 ? scenarioB.complementarySourceSha256 : undefined,
    suggestedFields: nextFields,
    suggestedValidations: nextValidations,
    documentaryContradictions: comparison.contradictions,
  };

  return {
    mergedInterpretation,
    appliedProposalCount: selected.length,
  };
}
