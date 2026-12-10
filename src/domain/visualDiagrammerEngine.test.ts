import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  ConfiguredOutput,
  NormativeSourceDoc,
  StructureField,
} from './types.ts';
import { groupFieldsBySection } from './normativeNormalization.ts';
import { generateDeterministicSampleRecords } from './sampleRecordGenerator.ts';
import {
  buildConfiguredOutputFromInterpretation,
  type NormativeAnnexInterpretation,
} from './annexInterpreterTypes.ts';
import { buildQuickOutputDefaults } from './engine.ts';
import { INITIAL_OUTPUT_TYPES } from './seedData.ts';
import {
  addContextualValidationRule,
  analyzePositionalLayout,
  buildDiagrammerSessionOutput,
  buildFieldNormativeComparison,
  buildLibraryFieldsFromContract,
  commitDiagrammerAction,
  confirmFieldInDiagrammer,
  createDiagrammerHistory,
  evaluateSectionMoveCompatibility,
  getAllowedSectionsForFamily,
  insertFieldFromLibrary,
  moveFieldByDragDrop,
  recalculatePositionalLayoutForDraft,
  redoDiagrammerHistory,
  removeFieldFromDiagrammer,
  resetDiagrammerToBaseline,
  toggleFieldValidationRule,
  undoDiagrammerHistory,
  updateFieldPropertyContextual,
  validateDiagrammerStructure,
} from './visualDiagrammerEngine.ts';

function makeField(overrides: Partial<StructureField> & { id: string; technicalName: string; order: number }): StructureField {
  return {
    label: overrides.label ?? overrides.technicalName,
    description: overrides.description ?? `Descripción de ${overrides.technicalName}`,
    recordSection: overrides.recordSection ?? 'Detalle',
    sectionId: overrides.sectionId ?? 'sec-detalle',
    dataType: overrides.dataType ?? 'Texto',
    physicalType: overrides.physicalType ?? 'VARCHAR(10)',
    length: overrides.length ?? 10,
    lengthUnit: overrides.lengthUnit ?? 'Caracteres',
    required: overrides.required ?? true,
    nullable: overrides.nullable ?? false,
    formatMask: overrides.formatMask ?? '',
    defaultValue: overrides.defaultValue ?? '',
    paddingChar: overrides.paddingChar ?? ' ',
    alignment: overrides.alignment ?? 'Izquierda',
    overflowRule: overrides.overflowRule ?? 'Bloquear con error',
    protectionClass: overrides.protectionClass ?? 'Parametrizable',
    evidenceState: overrides.evidenceState ?? 'Sustento explícito',
    evidenceLevel: overrides.evidenceLevel ?? 'Explícito',
    evidenceSourceRef: overrides.evidenceSourceRef ?? 'Anexo Técnico Cap. 3',
    sourceDocId: overrides.sourceDocId ?? 'DOC-TEST-01',
    documentLocation: overrides.documentLocation ?? 'Sección 3.1',
    confirmationState: overrides.confirmationState ?? 'Confirmado',
    mapping: overrides.mapping ?? {
      transformationKind: 'Directo',
      sourceContractId: 'DC-TEST',
      sourceField: overrides.technicalName,
      expression: overrides.technicalName,
      isParameterizedPoint: false,
      emptyTreatment: 'Error bloqueante',
      mappingStatus: 'Confirmado por usuario',
    },
    ...overrides,
  };
}

function makeFixedWidthDraft(overrides?: Partial<ConfiguredOutput>): ConfiguredOutput {
  return {
    id: 'OUT-TEST-TXT',
    code: 'SAL-TXT-TEST',
    name: 'Salida posicional de prueba',
    purpose: 'Regulatorio',
    jurisdiction: 'Colombia',
    regulator: 'Superintendencia Financiera de Colombia (SFC)',
    outputTypeId: 'OT-TXT-FIXED',
    description: 'Estructura posicional de prueba para el diagramador visual.',
    responsibleUser: 'Implementador QA',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
    version: '1.1',
    status: 'Borrador',
    derivationType: 'Revisión',
    updatedAt: '2026-06-01T10:00:00Z',
    fingerprint: 'fp-initial',
    composition: {
      fileNamePattern: 'SFC_{ENTIDAD}_{CORTE}.txt',
      extension: 'txt',
      encoding: 'UTF-8',
      delimiter: 'Ancho fijo',
      decimalSeparator: '.',
      includeHeader: false,
      includeControlTotals: false,
      includeFooter: false,
      packaging: 'Sin empaquetar',
      maxPackageBytes: 10485760,
      emptyDatasetPolicy: 'Bloquear generación',
      packageMembers: [],
    },
    txtParamsOverride: {
      mode: 'Ancho fijo',
      lengthUnit: 'Caracteres',
      defaultPaddingChar: ' ',
      lineEnding: 'CRLF',
      hasHeaderRecord: true,
      hasFooterControlRecord: false,
      implicitDecimalScale: false,
    },
    dataContractId: 'DC-TEST',
    sections: [
      { id: 'sec-cabecera', recordSection: 'Cabecera', name: 'Cabecera', order: 1 },
      { id: 'sec-detalle', recordSection: 'Detalle', name: 'Detalle', order: 2 },
    ],
    fields: [
      makeField({
        id: 'f-hdr-1',
        technicalName: 'cod_entidad',
        label: 'Código Entidad',
        recordSection: 'Cabecera',
        sectionId: 'sec-cabecera',
        order: 1,
        normativeOrder: 1,
        dataType: 'Texto',
        length: 6,
        startPosition: 1,
        endPosition: 6,
        protectionClass: 'Normativa protegida',
        protectedAttributes: ['technicalName', 'order', 'recordSection', 'dataType', 'length', 'required', 'startPosition', 'endPosition'],
        normativeProtectionReason: 'Circular Externa SFC: clave institucional inmutable.',
      }),
      makeField({
        id: 'f-det-1',
        technicalName: 'cuenta_puc',
        label: 'Cuenta PUC',
        recordSection: 'Detalle',
        sectionId: 'sec-detalle',
        order: 2,
        normativeOrder: 2,
        dataType: 'Texto',
        length: 8,
        startPosition: 1,
        endPosition: 8,
        protectionClass: 'Parametrizable',
        xmlNodeKind: 'Elemento',
      }),
      makeField({
        id: 'f-det-2',
        technicalName: 'saldo_corte',
        label: 'Saldo al corte',
        recordSection: 'Detalle',
        sectionId: 'sec-detalle',
        order: 3,
        normativeOrder: 3,
        dataType: 'Decimal',
        length: 12,
        precision: 12,
        scale: 2,
        startPosition: 9,
        endPosition: 20,
        alignment: 'Derecha',
        paddingChar: '0',
        protectionClass: 'Parametrizable',
        evidenceSources: [
          {
            sourceDocId: 'DOC-TEST-01',
            sourceFileName: 'anexo_sfc_test.pdf',
            sourceRole: 'Anexo normativo oficial',
            evidenceLevel: 'Explícito',
            documentLocation: 'Pág. 14',
            evidenceNote: 'Saldo expresado con 2 decimales.',
          },
        ],
      }),
      makeField({
        id: 'f-det-3',
        technicalName: 'observacion_interna',
        label: 'Observación interna',
        recordSection: 'Detalle',
        sectionId: 'sec-detalle',
        order: 4,
        dataType: 'Texto',
        length: 10,
        startPosition: 21,
        endPosition: 30,
        required: false,
        nullable: true,
        protectionClass: 'Parametrizable',
        evidenceLevel: 'Inferido',
        confirmationState: 'Pendiente de confirmación',
      }),
    ],
    validationRules: [
      {
        id: 'vr-norm-1',
        code: 'VAL-SFC-01',
        name: 'Código entidad obligatorio',
        layer: 'Diseño y estructura',
        targetFieldOrRole: 'cod_entidad',
        conditionExpression: 'LENGTH(cod_entidad) == 6',
        severity: 'Bloqueante',
        isNormativeProtected: true,
        owner: 'Política de salida y entrega',
        diagnosticMessage: 'Código de entidad inválido.',
        enabled: true,
      },
      {
        id: 'vr-param-1',
        code: 'VAL-USR-01',
        name: 'Saldo positivo',
        layer: 'Diseño y estructura',
        targetFieldOrRole: 'saldo_corte',
        conditionExpression: 'saldo_corte > 0',
        severity: 'Advertencia',
        isNormativeProtected: false,
        owner: 'Política de salida y entrega',
        diagnosticMessage: 'El saldo debe ser mayor que cero.',
        enabled: true,
      },
    ],
    defaultDeliveryChannelId: 'CH-1',
    signatureServiceRef: 'SIG-1',
    encryptionPolicy: 'Sin cifrado adicional (TLS canal)',
    sourceDocIds: ['DOC-TEST-01'],
    versionHistory: [],
    ...overrides,
  };
}

const SAMPLE_DOCS: NormativeSourceDoc[] = [
  {
    id: 'DOC-TEST-01',
    title: 'Anexo Técnico Oficial SFC F-351',
    issuer: 'SFC',
    jurisdiction: 'Colombia',
    versionDeclared: 'v2026.1',
    publicationDate: '2026-01-15',
    sha256: 'a'.repeat(64),
    locator: 'Circular Externa 014',
    kind: 'Instructivo oficial',
    status: 'Vigente',
  },
];

describe('Incremento 5.2 — Motor del Diagramador Visual Interactivo', () => {
  it('1. Renderizado estructural: agrupa por secciones, expone familia y contrato de sesión', () => {
    const draft = makeFixedWidthDraft();
    const groups = groupFieldsBySection(draft);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].section.recordSection, 'Cabecera');
    assert.equal(groups[0].fields.length, 1);
    assert.equal(groups[1].section.recordSection, 'Detalle');
    assert.equal(groups[1].fields.length, 3);

    const allowedTxt = getAllowedSectionsForFamily('TXT');
    assert.deepEqual(allowedTxt, ['Cabecera', 'Detalle', 'Cierre / Totales']);
    assert.deepEqual(getAllowedSectionsForFamily('XBRL'), ['Nodo raíz / Hecho', 'Detalle']);

    const session = buildDiagrammerSessionOutput({
      baseline: draft,
      workingDraft: draft,
      family: 'TXT',
      readOnlyPublished: false,
    });
    assert.equal(session.hasUnconfirmedChanges, false);
    assert.equal(session.blockingCount, 0);
    assert.equal(session.readyForConfirmation, true);

    const library = buildLibraryFieldsFromContract(undefined, 'TXT');
    assert.ok(library.length >= 4);
  });

  it('2. Drag and Drop + 3. Ordenamiento de campos dentro de una sección', () => {
    const draft = makeFixedWidthDraft();
    // Drag f-det-3 (index 2 in Detalle) before f-det-1 (index 0 in Detalle)
    const moved = moveFieldByDragDrop({
      draft,
      fieldId: 'f-det-3',
      targetSection: 'Detalle',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });

    assert.equal(moved.allowed, true);
    const detailNames = moved.draft.fields
      .filter((f) => f.recordSection === 'Detalle')
      .map((f) => f.technicalName);
    assert.deepEqual(detailNames, ['observacion_interna', 'cuenta_puc', 'saldo_corte']);

    // Global sequential order 1..4 preserved
    assert.deepEqual(
      moved.draft.fields.map((f) => f.order),
      [1, 2, 3, 4]
    );
    // Fixed-width positions recalculated cleanly in Detalle: 1..10, 11..18, 19..30
    const detailPos = moved.draft.fields
      .filter((f) => f.recordSection === 'Detalle')
      .map((f) => [f.startPosition, f.endPosition]);
    assert.deepEqual(detailPos, [
      [1, 10],
      [11, 18],
      [19, 30],
    ]);

    // Insert from library via Drag and Drop at index 1 of Detalle
    const lib = buildLibraryFieldsFromContract(undefined, 'TXT');
    const moneda = lib.find((i) => i.technicalName === 'codigo_moneda')!;
    const inserted = insertFieldFromLibrary({
      draft: moved.draft,
      libraryItem: moneda,
      targetSection: 'Detalle',
      targetIndexInSection: 1,
      family: 'TXT',
    });
    assert.equal(inserted.allowed, true);
    const detailAfterInsert = inserted.draft.fields
      .filter((f) => f.recordSection === 'Detalle')
      .map((f) => f.technicalName);
    assert.deepEqual(detailAfterInsert, [
      'observacion_interna',
      'codigo_moneda',
      'cuenta_puc',
      'saldo_corte',
    ]);
  });

  it('4. Movimiento entre secciones compatibles (Detalle -> Cierre / Totales en TXT)', () => {
    const draft = makeFixedWidthDraft();
    const res = moveFieldByDragDrop({
      draft,
      fieldId: 'f-det-3',
      targetSection: 'Cierre / Totales',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });

    assert.equal(res.allowed, true);
    const movedField = res.draft.fields.find((f) => f.id === 'f-det-3')!;
    assert.equal(movedField.recordSection, 'Cierre / Totales');
    assert.equal(movedField.startPosition, 1);
    assert.equal(movedField.endPosition, 10);
    assert.ok(
      res.draft.sections?.some((s) => s.recordSection === 'Cierre / Totales'),
      'La sección destino debe quedar registrada en sections'
    );
  });

  it('5. Rechazo de movimientos incompatibles por familia técnica y por protección normativa', () => {
    const draft = makeFixedWidthDraft();

    // A) Incompatible section for TXT: Nodo raíz / Hecho
    const badTxtMove = moveFieldByDragDrop({
      draft,
      fieldId: 'f-det-2',
      targetSection: 'Nodo raíz / Hecho',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(badTxtMove.allowed, false);
    assert.match(badTxtMove.reason || '', /no admite la sección/i);

    // B) Incompatible section for XBRL: Cabecera
    const compatXbrl = evaluateSectionMoveCompatibility({
      field: draft.fields[1],
      targetSection: 'Cabecera',
      family: 'XBRL',
      isRegulatory: true,
      enforceNormativeProtection: true,
    });
    assert.equal(compatXbrl.allowed, false);
    assert.match(compatXbrl.reason, /XBRL/);

    // C) Normative protected field cannot move across sections
    const protectedSectionMove = moveFieldByDragDrop({
      draft,
      fieldId: 'f-hdr-1',
      targetSection: 'Detalle',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(protectedSectionMove.allowed, false);
    assert.equal(protectedSectionMove.blockedByProtection, true);

    // D) Normative protected field cannot be reordered when protection is enforced
    const protectedOrderDraft = makeFixedWidthDraft({
      fields: [
        draft.fields[0],
        makeField({
          ...draft.fields[1],
          protectionClass: 'Normativa protegida',
          protectedAttributes: ['order', 'length'],
        }),
        draft.fields[2],
      ],
    });
    const protectedReorder = moveFieldByDragDrop({
      draft: protectedOrderDraft,
      fieldId: 'f-det-1',
      targetSection: 'Detalle',
      targetIndexInSection: 1,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(protectedReorder.allowed, false);
    assert.equal(protectedReorder.blockedByProtection, true);
  });

  it('6. Recálculo de posiciones y detección exacta de solapamientos y huecos', () => {
    const draft = makeFixedWidthDraft();
    // Create an overlap (expand cuenta_puc length from 8 to 12 without moving saldo_corte [9..20])
    const overlapped = updateFieldPropertyContextual({
      draft,
      fieldId: 'f-det-1',
      property: 'length',
      value: 12,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(overlapped.allowed, true);

    // Create a gap by shifting observacion_interna startPosition from 21 to 25 (leaves gap 21..24)
    const withGapAndOverlap = updateFieldPropertyContextual({
      draft: overlapped.draft,
      fieldId: 'f-det-3',
      property: 'startPosition',
      value: 25,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(withGapAndOverlap.allowed, true);

    const diagnostics = analyzePositionalLayout(withGapAndOverlap.draft, 'TXT');
    const detailDiag = diagnostics.find((d) => d.section === 'Detalle')!;
    assert.equal(detailDiag.overlaps.length, 1);
    assert.equal(detailDiag.overlaps[0].startPosition, 9);
    assert.equal(detailDiag.overlaps[0].endPosition, 12);

    assert.equal(detailDiag.gaps.length, 1);
    assert.equal(detailDiag.gaps[0].startPosition, 21);
    assert.equal(detailDiag.gaps[0].endPosition, 24);
    assert.equal(detailDiag.gaps[0].length, 4);

    // Immediate validation catches both overlap (Bloqueante) and gap (Advertencia)
    const issues = validateDiagrammerStructure(withGapAndOverlap.draft, 'TXT');
    assert.ok(
      issues.some((i) => i.category === 'Posicional' && i.severity === 'Bloqueante')
    );
    assert.ok(
      issues.some((i) => i.category === 'Posicional' && i.severity === 'Advertencia')
    );

    // Controlled recalculation eliminates all overlaps and gaps cleanly
    const fixed = recalculatePositionalLayoutForDraft(withGapAndOverlap.draft, 'TXT');
    const fixedDiag = analyzePositionalLayout(fixed, 'TXT').find(
      (d) => d.section === 'Detalle'
    )!;
    assert.equal(fixedDiag.overlaps.length, 0);
    assert.equal(fixedDiag.gaps.length, 0);
    assert.equal(fixedDiag.totalRecordLength, 34); // 12 + 12 + 10
  });

  it('7. Edición contextual de propiedades y validaciones + confirmación de campo', () => {
    const draft = makeFixedWidthDraft();
    const r1 = updateFieldPropertyContextual({
      draft,
      fieldId: 'f-det-2',
      property: 'scale',
      value: 4,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(r1.allowed, true);
    assert.equal(r1.draft.fields.find((f) => f.id === 'f-det-2')?.scale, 4);

    const r2 = updateFieldPropertyContextual({
      draft: r1.draft,
      fieldId: 'f-det-3',
      property: 'required',
      value: true,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(r2.allowed, true);
    assert.equal(r2.draft.fields.find((f) => f.id === 'f-det-3')?.required, true);
    assert.equal(r2.draft.fields.find((f) => f.id === 'f-det-3')?.nullable, false);

    // Confirm field
    const conf = confirmFieldInDiagrammer(r2.draft, 'f-det-3');
    assert.equal(conf.allowed, true);
    assert.equal(
      conf.draft.fields.find((f) => f.id === 'f-det-3')?.confirmationState,
      'Confirmado'
    );

    // Add contextual validation rule
    const ruleAdded = addContextualValidationRule({
      draft: conf.draft,
      fieldTechnicalName: 'cuenta_puc',
      name: 'Cuenta activa',
      conditionExpression: 'cuenta_puc IN(11050500, 13050500)',
      severity: 'Bloqueante',
      diagnosticMessage: 'Cuenta fuera de catálogo.',
    });
    assert.equal(ruleAdded.allowed, true);
    assert.equal(ruleAdded.draft.validationRules.length, 3);
  });

  it('8. Respeto estricto a la protección normativa en campos y reglas', () => {
    const draft = makeFixedWidthDraft();

    // Protected attribute 'length' blocked on f-hdr-1
    const blockedLength = updateFieldPropertyContextual({
      draft,
      fieldId: 'f-hdr-1',
      property: 'length',
      value: 10,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(blockedLength.allowed, false);
    assert.equal(blockedLength.blockedByProtection, true);
    assert.match(blockedLength.reason || '', /Circular Externa SFC|protegido/i);

    // Authorized non-protected attribute 'description' IS allowed on f-hdr-1
    const allowedDesc = updateFieldPropertyContextual({
      draft,
      fieldId: 'f-hdr-1',
      property: 'description',
      value: 'Nota operativa interna para entidad reportante.',
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(allowedDesc.allowed, true);

    // Deletion of protected field blocked
    const blockedRemove = removeFieldFromDiagrammer({
      draft,
      fieldId: 'f-hdr-1',
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    assert.equal(blockedRemove.allowed, false);
    assert.equal(blockedRemove.blockedByProtection, true);

    // Disabling normative protected validation rule blocked
    const blockedRuleDisable = toggleFieldValidationRule({
      draft,
      ruleId: 'vr-norm-1',
      enabled: false,
      enforceNormativeProtection: true,
    });
    assert.equal(blockedRuleDisable.allowed, false);
    assert.equal(blockedRuleDisable.blockedByProtection, true);

    // Disabling non-protected rule allowed
    const allowedRuleDisable = toggleFieldValidationRule({
      draft,
      ruleId: 'vr-param-1',
      enabled: false,
      enforceNormativeProtection: true,
    });
    assert.equal(allowedRuleDisable.allowed, true);
    assert.equal(
      allowedRuleDisable.draft.validationRules.find((r) => r.id === 'vr-param-1')?.enabled,
      false
    );
  });

  it('9. Actualización dinámica del registro de ejemplo al reordenar o editar', () => {
    const draft = makeFixedWidthDraft();
    const sampleBefore = generateDeterministicSampleRecords({
      output: draft,
      family: 'TXT',
      seed: 20260501,
      detailRowCount: 2,
    });
    assert.equal(sampleBefore.isRegulatoryDeliveryFile, false);
    assert.equal(sampleBefore.artifactKind, 'DEMO_SAMPLE_RECORD');

    const beforeDetailLine = sampleBefore.records.find((r) => r.section === 'Detalle')!
      .serializedLine;
    assert.equal(beforeDetailLine.length, 30); // 8 + 12 + 10

    // Change length of cuenta_puc from 8 to 14 and recalculate
    const edited = updateFieldPropertyContextual({
      draft,
      fieldId: 'f-det-1',
      property: 'length',
      value: 14,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    const recalc = recalculatePositionalLayoutForDraft(edited.draft, 'TXT');
    // Also reorder observacion_interna to first position of Detalle
    const reordered = moveFieldByDragDrop({
      draft: recalc,
      fieldId: 'f-det-3',
      targetSection: 'Detalle',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });

    const sampleAfter = generateDeterministicSampleRecords({
      output: reordered.draft,
      family: 'TXT',
      seed: 20260501,
      detailRowCount: 2,
    });
    const afterDetailLine = sampleAfter.records.find((r) => r.section === 'Detalle')!
      .serializedLine;
    assert.equal(afterDetailLine.length, 36); // 10 + 14 + 12
    assert.notEqual(afterDetailLine, beforeDetailLine);
  });

  it('10. Comparación normativa lado a lado sin inventar información faltante', () => {
    const baseline = makeFixedWidthDraft({
      fields: [
        ...makeFixedWidthDraft().fields,
        makeField({
          id: 'f-pend-1',
          technicalName: 'tasa_referencia',
          label: 'Tasa de referencia',
          recordSection: 'Detalle',
          order: 5,
          dataType: 'Decimal',
          length: 0,
          startPosition: 31,
          endPosition: 31,
          evidenceLevel: 'Pendiente',
          confirmationState: 'Pendiente de definición',
          pendingAttributes: ['length', 'precision', 'scale'],
          evidenceSourceRef: 'Anexo sin longitud explícita',
        }),
      ],
    });

    // User adjusts saldo_corte length and inserts a brand-new field from library
    const edited = updateFieldPropertyContextual({
      draft: baseline,
      fieldId: 'f-det-2',
      property: 'length',
      value: 15,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    const lib = buildLibraryFieldsFromContract(undefined, 'TXT');
    const withNew = insertFieldFromLibrary({
      draft: edited.draft,
      libraryItem: lib.find((i) => i.technicalName === 'codigo_moneda')!,
      targetSection: 'Detalle',
      family: 'TXT',
    });

    const rows = buildFieldNormativeComparison(baseline, withNew.draft, SAMPLE_DOCS);

    const rowMatch = rows.find((r) => r.technicalName === 'cod_entidad')!;
    assert.equal(rowMatch.matchStatus, 'Coincide');
    assert.equal(rowMatch.normativeAnnex.documentTitle, 'Anexo Técnico Oficial SFC F-351 (v2026.1)');

    const rowAdjusted = rows.find((r) => r.technicalName === 'saldo_corte')!;
    assert.equal(rowAdjusted.matchStatus, 'Ajustado por usuario');
    const lenDiff = rowAdjusted.attributeDiffs.find((d) => d.attribute === 'length')!;
    assert.equal(lenDiff.changed, true);
    assert.equal(lenDiff.baselineValue, '12');
    assert.equal(lenDiff.proposedValue, '15');

    // Pending field must report null in normativeAnnex (NEVER fabricate missing normative length/scale!)
    const rowPending = rows.find((r) => r.technicalName === 'tasa_referencia')!;
    assert.equal(rowPending.matchStatus, 'Requiere revisión');
    assert.equal(rowPending.normativeAnnex.length, null);
    assert.equal(rowPending.normativeAnnex.precision, null);
    assert.equal(rowPending.normativeAnnex.scale, null);

    // Newly added field must explicitly report presentInBaseline = false and null annex metadata
    const rowNew = rows.find((r) => r.technicalName === 'codigo_moneda')!;
    assert.equal(rowNew.matchStatus, 'Nuevo en sesión');
    assert.equal(rowNew.normativeAnnex.presentInBaseline, false);
    assert.equal(rowNew.normativeAnnex.description, null);
    assert.equal(rowNew.normativeAnnex.length, null);
  });

  it('11. Deshacer (Undo), Rehacer (Redo) y restauración a línea base sin mutar original', () => {
    const original = makeFixedWidthDraft();
    let hist = createDiagrammerHistory(original);

    const step1 = updateFieldPropertyContextual({
      draft: hist.present,
      fieldId: 'f-det-1',
      property: 'length',
      value: 16,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    hist = commitDiagrammerAction(hist, step1.draft, 'Longitud cuenta_puc -> 16');

    const step2 = moveFieldByDragDrop({
      draft: hist.present,
      fieldId: 'f-det-3',
      targetSection: 'Detalle',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    hist = commitDiagrammerAction(hist, step2.draft, 'Reordenar observacion_interna');

    assert.equal(hist.past.length, 2);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-3')?.order, 2);

    // Undo step 2
    hist = undoDiagrammerHistory(hist);
    assert.equal(hist.future.length, 1);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-3')?.order, 4);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-1')?.length, 16);

    // Undo step 1
    hist = undoDiagrammerHistory(hist);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-1')?.length, 8);
    assert.equal(hist.future.length, 2);

    // Redo step 1
    hist = redoDiagrammerHistory(hist);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-1')?.length, 16);

    // Reset to baseline
    hist = resetDiagrammerToBaseline(hist);
    assert.equal(hist.present.fields.find((f) => f.id === 'f-det-1')?.length, 8);

    // Original object remained untouched throughout
    assert.equal(original.fields.find((f) => f.id === 'f-det-1')?.length, 8);
    assert.equal(original.fields.find((f) => f.id === 'f-det-3')?.order, 4);
  });

  it('12. Preservación de propiedades no editadas y bloqueo de confirmación sobre salidas publicadas', () => {
    const draft = makeFixedWidthDraft();
    const originalMapping = JSON.stringify(draft.fields[2].mapping);
    const originalEvidenceSources = JSON.stringify(draft.fields[2].evidenceSources);

    // Reorder + edit description + move section on another field
    const moved = moveFieldByDragDrop({
      draft,
      fieldId: 'f-det-2',
      targetSection: 'Detalle',
      targetIndexInSection: 0,
      family: 'TXT',
      enforceNormativeProtection: true,
    });
    const edited = updateFieldPropertyContextual({
      draft: moved.draft,
      fieldId: 'f-det-2',
      property: 'description',
      value: 'Descripción refinada en el diagramador.',
      family: 'TXT',
      enforceNormativeProtection: true,
    });

    const f2 = edited.draft.fields.find((f) => f.id === 'f-det-2')!;
    assert.equal(f2.description, 'Descripción refinada en el diagramador.');
    assert.equal(JSON.stringify(f2.mapping), originalMapping);
    assert.equal(JSON.stringify(f2.evidenceSources), originalEvidenceSources);
    assert.equal(f2.sourceDocId, 'DOC-TEST-01');
    assert.equal(f2.documentLocation, 'Sección 3.1');
    assert.equal(f2.normativeOrder, 3);
    assert.equal(f2.paddingChar, '0');
    assert.equal(f2.alignment, 'Derecha');

    // Published output session output must NEVER be marked readyForConfirmation
    const publishedSession = buildDiagrammerSessionOutput({
      baseline: { ...draft, status: 'Publicada' },
      workingDraft: { ...draft, status: 'Publicada' },
      family: 'TXT',
      readOnlyPublished: true,
    });
    assert.equal(publishedSession.readOnlyPublished, true);
    assert.equal(publishedSession.readyForConfirmation, false);
  });

  it('13. Continuidad TOTALiA® -> Borrador -> Diagramador visual (7 campos reales sin sustitución por plantilla genérica)', () => {
    const genericTemplateNames = new Set([
      'fecha_corte',
      'id_obligacion',
      'nombre_cliente',
      'saldo',
      'estado_operacion',
    ]);

    const sevenFieldInterpretation: NormativeAnnexInterpretation = {
      sourceFileName: 'Circular_F77_Fideicomisos_2026.pdf',
      sourceKind: 'pdf',
      sourceSha256: `sha256:${'a'.repeat(64)}`,
      summary: 'Anexo normativo F-77 de reporte de patrimonios autónomos fiduciarios.',
      confidenceLevel: 'Alta',
      detectedDocumentMeta: {
        documentTitle: 'Circular Técnica F-77 Patrimonios Fiduciarios',
        country: 'Colombia',
        regulatorShortOrName: 'SFC',
        formatCode: 'F77-FID',
        formatName: 'Reporte F-77 Patrimonios Autónomos Fiduciarios',
        periodicity: 'Mensual',
        reportingModality: 'Periódico',
        applicableEntityTypes: ['Sociedades Fiduciarias'],
        normativeReference: 'Circular Externa 077-2026',
        documentVersion: 'v2.1',
        publicationDate: '2026-11-15',
      },
      suggestedOutputConfig: {
        outputName: 'Reporte F-77 Patrimonios Autónomos Fiduciarios',
        outputCode: 'F77-FID-OUT',
        recommendedFamily: 'TXT',
        description: 'Archivo plano posicional de patrimonios autónomos fiduciarios.',
        fileNamePattern: '{entidad}_F77FID_{periodo}_v{version}.txt',
        encoding: 'UTF-8',
        delimiter: 'Ancho fijo',
        decimalSeparator: '.',
        includeHeader: true,
        includeControlTotals: false,
        includeFooter: false,
        emptyDatasetPolicy: 'Producir vacío válido',
        xmlRootElement: '',
        xmlNamespace: '',
        hasHeaderRecord: true,
        hasFooterControlRecord: false,
      },
      suggestedSections: [
        {
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          name: 'Cabecera de Declaración',
          description: 'Identificación de la entidad y periodo',
          evidenceLevel: 'Explícito',
        },
        {
          recordSection: 'Detalle',
          recordTypeCode: '02',
          name: 'Detalle de Fideicomisos',
          description: 'Operaciones y saldos fiduciarios',
          evidenceLevel: 'Explícito',
        },
      ],
      suggestedFields: [
        {
          normativeOrder: 1,
          technicalName: 'clave_institucional_bcr',
          label: 'Clave Institucional BCR',
          description: 'Código único de la sociedad fiduciaria',
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          dataType: 'Texto',
          length: 7,
          startPosition: 1,
          endPosition: 7,
          formatMask: '',
          paddingChar: '0',
          alignment: 'Derecha',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 1, fila 1',
          evidenceNote: 'Numeral 2.1 Cabecera',
        },
        {
          normativeOrder: 2,
          technicalName: 'periodo_declaracion_f77',
          label: 'Periodo de Declaración F77',
          description: 'Fecha de corte del reporte en formato YYYYMMDD',
          recordSection: 'Cabecera',
          recordTypeCode: '01',
          dataType: 'Fecha',
          length: 8,
          startPosition: 8,
          endPosition: 15,
          formatMask: 'YYYYMMDD',
          paddingChar: 'Ninguno',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 1, fila 2',
          evidenceNote: 'Numeral 2.2 Cabecera',
        },
        {
          normativeOrder: 3,
          technicalName: 'folio_operacion_fiduciaria',
          label: 'Folio Operación Fiduciaria',
          description: 'Identificador del patrimonio autónomo',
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
          evidenceNote: 'Numeral 3.1 Detalle',
        },
        {
          normativeOrder: 4,
          technicalName: 'tipo_fideicomiso_cat',
          label: 'Tipo de Fideicomiso',
          description: 'Categoría regulatoria del fideicomiso',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Catálogo',
          length: 3,
          startPosition: 15,
          endPosition: 17,
          formatMask: '',
          allowedValues: ['F01', 'F02', 'F03'],
          paddingChar: 'Ninguno',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 2',
          evidenceNote: 'Anexo Catálogo F',
        },
        {
          normativeOrder: 5,
          technicalName: 'patrimonio_autonomo_monto',
          label: 'Monto Patrimonio Autónomo',
          description: 'Valor total del patrimonio en moneda local',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Decimal',
          length: 16,
          precision: 16,
          scale: 2,
          startPosition: 18,
          endPosition: 33,
          formatMask: '0.00',
          paddingChar: '0',
          alignment: 'Derecha',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 3',
          evidenceNote: 'Numeral 3.3 Montos',
        },
        {
          normativeOrder: 6,
          technicalName: 'tasa_comision_anual',
          label: 'Tasa de Comisión Anual',
          description: 'Porcentaje de comisión pactada',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Decimal',
          length: 6,
          precision: 6,
          scale: 4,
          startPosition: 34,
          endPosition: 39,
          formatMask: '0.0000',
          paddingChar: '0',
          alignment: 'Derecha',
          required: false,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Inferido',
          documentLocation: 'Nota 4',
          evidenceNote: 'Opcional si comisión es fija',
        },
        {
          normativeOrder: 7,
          technicalName: 'indicador_auditoria_externa',
          label: 'Indicador Auditoría Externa',
          description: 'Indica si el patrimonio cuenta con auditoría externa (S/N)',
          recordSection: 'Detalle',
          recordTypeCode: '02',
          dataType: 'Booleano',
          length: 1,
          startPosition: 40,
          endPosition: 40,
          formatMask: 'S/N',
          allowedValues: ['S', 'N'],
          paddingChar: 'Ninguno',
          alignment: 'Izquierda',
          required: true,
          requiredSpecified: true,
          defaultValue: '',
          evidenceLevel: 'Explícito',
          documentLocation: 'Tabla 2, fila 5',
          evidenceNote: 'Numeral 3.5 Auditoría',
        },
      ],
      suggestedValidations: [
        {
          name: 'Tipo de fideicomiso permitido',
          layer: 'Mapeo y tipos',
          targetFieldTechnicalName: 'tipo_fideicomiso_cat',
          conditionExpression: "tipo_fideicomiso_cat IN ('F01','F02','F03')",
          severity: 'Bloqueante',
          diagnosticMessage: 'Código de fideicomiso fuera de catálogo normativo.',
          evidenceLevel: 'Explícito',
          evidenceNote: 'Anexo Catálogo F',
        },
      ],
      uninterpretedItems: [],
    };

    const applied = buildConfiguredOutputFromInterpretation({
      interpretation: sevenFieldInterpretation,
      outputTypes: INITIAL_OUTPUT_TYPES,
      regulatoryFormats: [],
      existingCodes: [],
      responsibleUser: 'arquitecto@totalreport.com',
      defaultContractId: 'DC-CARTERA-01',
      defaultChannelId: 'CHAN-MANUAL-01',
    });

    // 1. Exact 7 fields transferred with zero generic template fields
    assert.equal(applied.draft.fields.length, 7);
    assert.equal(applied.draft.sections?.length, 2);
    for (const f of applied.draft.fields) {
      assert.equal(
        genericTemplateNames.has(f.technicalName),
        false,
        `Campo genérico no autorizado encontrado: ${f.technicalName}`
      );
    }

    // 2. Open directly inside the Visual Diagrammer engine
    const history = createDiagrammerHistory(applied.draft);
    const session = buildDiagrammerSessionOutput({
      baseline: history.baseline,
      workingDraft: history.present,
      family: 'TXT',
      readOnlyPublished: false,
    });

    assert.equal(session.workingDraft.fields.length, 7);
    const expectedNames = sevenFieldInterpretation.suggestedFields.map((f) => f.technicalName);
    const actualNames = session.workingDraft.fields.map((f) => f.technicalName);
    assert.deepEqual(actualNames, expectedNames);

    // Check sections, types, lengths, positions, requiredness, allowedValues, and evidence
    assert.equal(session.workingDraft.fields[0].recordSection, 'Cabecera');
    assert.equal(session.workingDraft.fields[0].startPosition, 1);
    assert.equal(session.workingDraft.fields[0].endPosition, 7);
    assert.equal(session.workingDraft.fields[3].allowedValues?.join(','), 'F01,F02,F03');
    assert.equal(session.workingDraft.fields[4].precision, 16);
    assert.equal(session.workingDraft.fields[4].scale, 2);
    assert.equal(session.workingDraft.fields[5].required, false);
    assert.equal(session.workingDraft.fields[5].evidenceLevel, 'Inferido');
    assert.equal(session.workingDraft.fields[6].dataType, 'Booleano');
    assert.equal(session.workingDraft.fields[6].startPosition, 40);
    assert.equal(session.workingDraft.fields[6].endPosition, 40);

    // 3. Normative comparison & sample records reflect the exact 7 fields
    const comparison = buildFieldNormativeComparison(
      history.baseline,
      history.present,
      applied.normativeSourceDoc ? [applied.normativeSourceDoc] : []
    );
    assert.equal(comparison.length, 7);
    assert.ok(
      comparison.every(
        (r) =>
          r.normativeAnnex.presentInBaseline &&
          r.attributeDiffs.every((d) => !d.changed)
      )
    );
    assert.equal(
      comparison.find((r) => r.technicalName === 'tasa_comision_anual')?.matchStatus,
      'Requiere revisión'
    );

    const samples = generateDeterministicSampleRecords({
      output: session.workingDraft,
      family: 'TXT',
      seed: 20261209,
      detailRowCount: 2,
    });
    assert.equal(samples.isRegulatoryDeliveryFile, false);
    assert.equal(samples.records.length, 3); // 1 Cabecera + 2 Detalle
    assert.equal(
      samples.records.find((r) => r.section === 'Cabecera')!.serializedLine.length,
      15 // 7 + 8
    );
    assert.equal(
      samples.records.find((r) => r.section === 'Detalle')!.serializedLine.length,
      40 // 14 + 3 + 16 + 6 + 1
    );
  });

  it('14. Modo estructura vacía (0 campos) y preservación de posiciones explícitas en buildQuickOutputDefaults', () => {
    const txtType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'TXT') || INITIAL_OUTPUT_TYPES[0];

    // Empty starter mode must NEVER inject generic 5-field template
    const emptyDraft = buildQuickOutputDefaults({
      name: 'Salida Vacía Manual',
      outputType: txtType,
      starterMode: 'empty',
      customFields: [],
      responsibleUser: 'analista@totalreport.com',
    });
    assert.equal(emptyDraft.fields.length, 0);

    // Explicit positions from a multi-section annex must NOT be clobbered into a single running offset
    const explicitFields: StructureField[] = [
      makeField({
        id: 'f-cab-1',
        technicalName: 'clave_institucional_bcr',
        recordSection: 'Cabecera',
        order: 1,
        length: 7,
        startPosition: 1,
        endPosition: 7,
      }),
      makeField({
        id: 'f-det-1',
        technicalName: 'folio_operacion_fiduciaria',
        recordSection: 'Detalle',
        order: 2,
        length: 14,
        startPosition: 1,
        endPosition: 14,
      }),
    ];

    const preservedDraft = buildQuickOutputDefaults({
      name: 'Salida Posicional Multi-Sección',
      outputType: txtType,
      starterMode: 'five',
      customFields: explicitFields,
      preserveExplicitPositions: true,
      responsibleUser: 'analista@totalreport.com',
    });
    assert.equal(preservedDraft.fields.length, 2);
    assert.equal(preservedDraft.fields[0].startPosition, 1);
    assert.equal(preservedDraft.fields[0].endPosition, 7);
    assert.equal(preservedDraft.fields[1].startPosition, 1);
    assert.equal(preservedDraft.fields[1].endPosition, 14);
  });

  it('15. Anexo sin campos no inyecta plantilla genérica y edición permitida actualiza muestra sin mutar atributos pendientes', () => {
    const emptyAnnexInterpretation: NormativeAnnexInterpretation = {
      sourceFileName: 'Circular_Solo_Texto_Sin_Campos.pdf',
      sourceKind: 'pdf',
      sourceSha256: `sha256:${'b'.repeat(64)}`,
      summary: 'Circular descriptiva sin tabla de campos.',
      confidenceLevel: 'Baja',
      detectedDocumentMeta: {
        documentTitle: 'Circular Descriptiva',
        normativeReference: 'CIR-DESC-2026',
        country: 'Colombia',
        regulatorShortOrName: 'SFC',
        formatCode: 'F00-DESC',
        formatName: 'Circular sin campos',
        periodicity: 'Mensual',
        reportingModality: 'Periódico',
        applicableEntityTypes: ['Bancos'],
      },
      suggestedOutputConfig: {
        outputName: 'Salida sin tabla de campos',
        outputCode: 'F00-DESC-OUT',
        description: 'Sin campos detectados.',
        recommendedFamily: 'TXT',
        encoding: 'UTF-8',
        fileNamePattern: 'F00_{periodo}.txt',
        delimiter: 'Ancho fijo',
        decimalSeparator: '.',
        includeHeader: false,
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
      uninterpretedItems: [
        {
          category: 'Campos y longitudes',
          aspect: 'Estructura de campos',
          reason: 'El documento no incluye tabla de campos.',
          recommendedAction: 'Cargar anexo técnico completo.',
        },
      ],
    };

    const emptyApplied = buildConfiguredOutputFromInterpretation({
      interpretation: emptyAnnexInterpretation,
      outputTypes: INITIAL_OUTPUT_TYPES,
      regulatoryFormats: [],
      existingCodes: [],
      responsibleUser: 'arquitecto@totalreport.com',
      defaultContractId: 'DC-CARTERA-01',
      defaultChannelId: 'CHAN-MANUAL-01',
    });

    // Must remain strictly 0 fields — zero generic fallback fields injected
    assert.equal(emptyApplied.draft.fields.length, 0);

    // Incomplete field with pendingAttributes: generating sample records must NOT erase pendingAttributes,
    // and editing a permitted property (length) must immediately update sample records
    const partialDraft = makeFixedWidthDraft({
      fields: [
        makeField({
          id: 'f-perm-1',
          technicalName: 'tasa_comision_anual',
          label: 'Tasa comisión anual',
          recordSection: 'Detalle',
          order: 1,
          dataType: 'Decimal',
          length: 6,
          precision: 6,
          scale: 4,
          startPosition: 1,
          endPosition: 6,
          required: false,
          protectionClass: 'Parametrizable',
          evidenceLevel: 'Inferido',
          pendingAttributes: ['formatMask', 'allowedValues'],
        }),
      ],
    });

    const sampleBefore = generateDeterministicSampleRecords({
      output: partialDraft,
      family: 'TXT',
      seed: 20261209,
      detailRowCount: 2,
    });
    assert.equal(sampleBefore.records[0].serializedLine.length, 6);
    assert.deepEqual(partialDraft.fields[0].pendingAttributes, ['formatMask', 'allowedValues']);

    const editRes = updateFieldPropertyContextual({
      draft: partialDraft,
      fieldId: 'f-perm-1',
      family: 'TXT',
      property: 'length',
      value: 10,
      enforceNormativeProtection: true,
    });
    assert.equal(editRes.allowed, true);
    assert.equal(editRes.draft.fields[0].length, 10);
    // Pending normative attributes remain intact after permitted edit + sample regeneration
    assert.deepEqual(editRes.draft.fields[0].pendingAttributes, ['formatMask', 'allowedValues']);

    const sampleAfter = generateDeterministicSampleRecords({
      output: editRes.draft,
      family: 'TXT',
      seed: 20261209,
      detailRowCount: 2,
    });
    assert.equal(sampleAfter.records[0].serializedLine.length, 10);
    assert.notEqual(sampleBefore.records[0].serializedLine, sampleAfter.records[0].serializedLine);
  });
});

