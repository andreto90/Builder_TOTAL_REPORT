import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  INITIAL_ASSOCIATIONS,
  INITIAL_CONFIGURED_OUTPUTS,
  INITIAL_DATA_CONTRACTS,
  INITIAL_OUTPUT_TYPES,
  INITIAL_REGULATORY_FORMATS,
} from './seedData.ts';
import {
  analyzeVersionImpact,
  applyNewBaseToVariant,
  areOutputsInSameLogicalFamily,
  buildQuickOutputDefaults,
  buildVariantInheritanceSpec,
  compareVariantWithBaseVersion,
  generateOutputArtifact,
  validateVariantIntegrity,
} from './engine.ts';
import {
  classifyIntegrityHash,
  computeCanonicalOutputFingerprint,
  formatSha256Digest,
  isValidSha256Digest,
  sha256HexFromBytes,
  verifyBytesAgainstSha256,
} from './cryptoIntegrity.ts';
import {
  buildMimeTypeWithCharset,
  encodeTextToPhysicalBytes,
  escapeXmlAttribute,
  escapeXmlText,
  findIllegalXml10Chars,
} from './physicalEncoding.ts';
import {
  ARTIFACTS_STORAGE_KEY,
  CORRUPT_BACKUP_KEY,
  LEGACY_STORAGE_KEY,
  PRIMARY_STORAGE_KEY,
  type StorageLike,
  loadPersistedConfiguratorState,
  savePersistedConfiguratorState,
} from './localPersistence.ts';
import {
  type NormativeAnnexInterpretation,
  createNormativeSourceDocFromInterpretation,
  validateAnnexInterpretationPayload,
} from './annexInterpreterTypes.ts';
import type { ConfiguredOutput, DataContract, ExecutionRun } from './types.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem: (k) => (store.has(k) ? store.get(k)! : null),
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

test('Incremento 4 — SHA-256 RFC 6234 pure implementation matches Node native crypto across UTF-8, BOM, and ISO-8859-1 bytes', () => {
  const sample = 'Entidad;Descripción;Monto\nBANCO_Ñ;Crédito áéíóúü;12500.50\n';

  for (const encoding of ['UTF-8', 'UTF-8 con BOM', 'ISO-8859-1'] as const) {
    const encoded = encodeTextToPhysicalBytes(sample, encoding);
    assert.equal(encoded.hasIncompatibleChars, false);

    const pureDigest = formatSha256Digest(sha256HexFromBytes(encoded.bytes));
    const nodeDigest = `sha256:${createHash('sha256').update(encoded.bytes).digest('hex')}`;

    assert.equal(pureDigest, nodeDigest);
    assert.equal(isValidSha256Digest(pureDigest), true);

    const verification = verifyBytesAgainstSha256(encoded.bytes, pureDigest);
    assert.equal(verification.verified, true);
    assert.equal(verification.status, 'SHA-256 verificado');
  }

  // UTF-8 vs UTF-8 con BOM must differ by exact 3 BOM bytes [0xEF, 0xBB, 0xBF] and distinct SHA-256
  const utf8 = encodeTextToPhysicalBytes(sample, 'UTF-8');
  const utf8Bom = encodeTextToPhysicalBytes(sample, 'UTF-8 con BOM');
  assert.equal(utf8Bom.byteLength, utf8.byteLength + 3);
  assert.deepEqual(Array.from(utf8Bom.bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
  assert.notEqual(sha256HexFromBytes(utf8.bytes), sha256HexFromBytes(utf8Bom.bytes));

  // ISO-8859-1 must encode Ñ (0xD1) and á (0xE1) as exact single Latin-1 bytes
  const iso = encodeTextToPhysicalBytes('AÑá', 'ISO-8859-1');
  assert.deepEqual(Array.from(iso.bytes), [0x41, 0xd1, 0xe1]);
  assert.equal(buildMimeTypeWithCharset('text/csv', 'ISO-8859-1'), 'text/csv;charset=iso-8859-1');
});

test('Incremento 4 — ISO-8859-1 explicitly detects and blocks characters outside Latin-1 (€ / emoji)', () => {
  const iso = encodeTextToPhysicalBytes('Saldo: 100 € 🚀', 'ISO-8859-1');
  assert.equal(iso.hasIncompatibleChars, true);
  assert.equal(iso.incompatibleChars.length, 2);
  assert.equal(iso.incompatibleChars[0].codePointHex, 'U+20AC');

  const csvType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'CSV')!;
  const baseContract = INITIAL_DATA_CONTRACTS[0];
  const testContract: DataContract = {
    ...JSON.parse(JSON.stringify(baseContract)),
    executionBatches: [
      {
        id: 'BATCH-ISO-TEST',
        executionCode: 'EXE-ISO-01',
        entityScope: 'Entidad DEMO',
        cutoffPeriod: '2026-11',
        cutoffDate: '2026-11-30',
        createdAt: '2026-11-30 10:00',
        recordCount: 1,
        rows: [
          {
            ...baseContract.demoRows[0],
            id_obligacion: 'OBL-€-001',
          },
        ],
      },
    ],
  };

  const out = buildQuickOutputDefaults({
    name: 'Test ISO Bloqueo',
    outputType: csvType,
    jurisdiction: 'Colombia',
    regulator: 'SFC',
    defaultContractId: testContract.id,
    defaultChannelId: 'CHAN-MANUAL-01',
    responsibleUser: 'QA Certificación',
    overrideCode: 'TEST-ISO-BLK',
  });
  out.composition.encoding = 'ISO-8859-1';

  const artifact = generateOutputArtifact({
    output: out,
    outputType: csvType,
    contract: testContract,
    context: {
      entidad: 'Entidad_DEMO',
      formato: 'TEST-ISO-BLK',
      periodo: '2026-11',
      version: '1.0',
    },
    entidad: 'Entidad DEMO',
  });

  const isoFinding = artifact.findings.find((f) => f.code === 'ENC-ISO-INCOMPATIBLE');
  assert.ok(isoFinding, 'Debe emitir hallazgo bloqueante ENC-ISO-INCOMPATIBLE');
  assert.equal(isoFinding.severity, 'Bloqueante');
  assert.equal(artifact.mimeType, 'text/csv;charset=iso-8859-1');
});

test('Incremento 4 — Strict XML 1.0 escaping for elements/attributes and blocking of illegal control chars', () => {
  assert.equal(escapeXmlText('A & B <tag> "ok"'), 'A &amp; B &lt;tag&gt; "ok"');
  assert.equal(
    escapeXmlAttribute('A & B <"quoted"> \'single\'\nline2'),
    'A &amp; B &lt;&quot;quoted&quot;&gt; &apos;single&apos;&#xA;line2'
  );
  assert.equal(findIllegalXml10Chars('OK\t\n\r').length, 0);
  assert.equal(findIllegalXml10Chars('BAD\u0000\u0007END').length, 2);

  const xmlType = INITIAL_OUTPUT_TYPES.find((t) => t.family === 'XML')!;
  const baseContract = INITIAL_DATA_CONTRACTS[0];
  const xmlContract: DataContract = {
    ...JSON.parse(JSON.stringify(baseContract)),
    executionBatches: [
      {
        id: 'BATCH-XML-ESC',
        executionCode: 'EXE-XML-01',
        entityScope: 'Banco & "Cía" <1>',
        cutoffPeriod: '2026-11',
        cutoffDate: '2026-11-30',
        createdAt: '2026-11-30 10:00',
        recordCount: 1,
        rows: [
          {
            ...baseContract.demoRows[0],
            id_obligacion: 'ID<1>&"A"\'B\'',
            estado_homologado: 'OK\u0007CTRL',
          },
        ],
      },
    ],
  };

  const xmlOut = buildQuickOutputDefaults({
    name: 'XML Escaping Test',
    outputType: xmlType,
    jurisdiction: 'Colombia',
    regulator: 'SFC',
    defaultContractId: xmlContract.id,
    defaultChannelId: 'CHAN-MANUAL-01',
    responsibleUser: 'QA Certificación',
    overrideCode: 'XML-ESC-01',
  });
  while (xmlOut.fields.length < 3) {
    xmlOut.fields.push({
      ...JSON.parse(JSON.stringify(xmlOut.fields[0])),
      id: `FLD-XML-EXTRA-${xmlOut.fields.length + 1}`,
      order: xmlOut.fields.length + 1,
    });
  }
  xmlOut.fields[0].xmlNodeKind = 'Atributo';
  xmlOut.fields[0].technicalName = 'codigo_attr';
  xmlOut.fields[0].mapping.sourceField = 'id_obligacion';
  xmlOut.fields[1].xmlNodeKind = 'Elemento';
  xmlOut.fields[1].technicalName = 'texto_elem';
  xmlOut.fields[1].mapping.sourceField = 'id_obligacion';
  xmlOut.fields[2].xmlNodeKind = 'Elemento';
  xmlOut.fields[2].technicalName = 'ctrl_elem';
  xmlOut.fields[2].mapping.sourceField = 'estado_homologado';

  const artifact = generateOutputArtifact({
    output: xmlOut,
    outputType: xmlType,
    contract: xmlContract,
    context: {
      entidad: 'Banco & "Cía" <1>',
      formato: 'FMT<A>&"B"',
      periodo: '2026-11',
      version: '1.0',
    },
    entidad: 'Banco & "Cía" <1>',
  });

  // Verify header attributes and elements are properly escaped
  assert.ok(artifact.content.includes('entidad="Banco &amp; &quot;Cía&quot; &lt;1&gt;"'));
  assert.ok(artifact.content.includes('<CodigoEntidad>Banco &amp; "Cía" &lt;1&gt;</CodigoEntidad>'));
  // Verify detail attribute and element are properly escaped
  assert.ok(artifact.content.includes('codigo_attr="ID&lt;1&gt;&amp;&quot;A&quot;&apos;B&apos;"'));
  assert.ok(artifact.content.includes('<texto_elem>ID&lt;1&gt;&amp;"A"\'B\'</texto_elem>'));
  // Illegal control character U+0007 stripped from XML output AND reported as blocking finding
  assert.ok(!artifact.content.includes('\u0007'));
  const ctrlFinding = artifact.findings.find((f) => f.code === 'XML-CTRL-001');
  assert.ok(ctrlFinding, 'Debe reportar hallazgo bloqueante XML-CTRL-001');
  assert.equal(ctrlFinding.severity, 'Bloqueante');
  // SHA-256 computed over exact encoded bytes
  assert.ok(artifact.encodedBytes instanceof Uint8Array);
  assert.equal(
    artifact.sha256Hash,
    `sha256:${createHash('sha256').update(artifact.encodedBytes!).digest('hex')}`
  );
});

test('Incremento 4 — Canonical deterministic configuration fingerprint and honest historical hash classification', () => {
  const baseOut = INITIAL_CONFIGURED_OUTPUTS[0];
  const fp1 = computeCanonicalOutputFingerprint(baseOut);
  const fp2 = computeCanonicalOutputFingerprint(JSON.parse(JSON.stringify(baseOut)));
  assert.equal(fp1, fp2, 'Fingerprint canónico debe ser 100% determinista sin depender del reloj');
  assert.equal(isValidSha256Digest(fp1), true);

  const modified: ConfiguredOutput = JSON.parse(JSON.stringify(baseOut));
  modified.fields[0].label = 'Etiqueta modificada para prueba de huella';
  const fp3 = computeCanonicalOutputFingerprint(modified);
  assert.notEqual(fp1, fp3, 'Cambiar una propiedad de configuración debe alterar el fingerprint');

  // Historical / seed / truncated hashes must NEVER be classified as cryptographically verified
  const legacyShort = classifyIntegrityHash('sha256:e812c490a31f77b201d9e442c810a553');
  assert.equal(legacyShort.isVerified, false);
  assert.equal(legacyShort.status, 'Histórico no verificable');

  const demoRun = classifyIntegrityHash(fp1, { isPreloadedDemo: true });
  assert.equal(demoRun.isVerified, false);
  assert.equal(demoRun.status, 'Histórico no verificable');

  const verifiedReal = classifyIntegrityHash(fp1, {
    isPreloadedDemo: false,
    hasVerifiableBytes: true,
  });
  assert.equal(verifiedReal.isVerified, true);
  assert.equal(verifiedReal.status, 'SHA-256 verificado');

  // Normative doc without binary SHA-256 must NOT fabricate a fake sha256: prefix
  const noHashInterp: NormativeAnnexInterpretation = {
    sourceFileName: 'circular_sin_hash.pdf',
    sourceKind: 'pdf',
    summary: 'Resumen',
    confidenceLevel: 'Alta',
    detectedDocumentMeta: {
      documentTitle: 'Circular Test',
      normativeReference: 'CE-99',
      documentVersion: 'v1.0',
      publicationDate: '2026-11-01',
      country: 'Colombia',
      regulatorShortOrName: 'SFC',
      formatCode: 'F99',
      formatName: 'Test',
      periodicity: 'Mensual',
      reportingModality: 'Periódico',
      applicableEntityTypes: [],
    },
    suggestedOutputConfig: {
      outputName: 'Test Salida',
      outputCode: 'TEST-NOHASH',
      description: 'Prueba',
      recommendedFamily: 'CSV',
      encoding: 'UTF-8',
      delimiter: ';',
      decimalSeparator: '.',
      includeHeader: true,
      includeControlTotals: false,
      includeFooter: false,
      emptyDatasetPolicy: 'Producir vacío válido',
      fileNamePattern: '{entidad}_{formato}.csv',
      xmlRootElement: '',
      xmlNamespace: '',
      hasHeaderRecord: false,
      hasFooterControlRecord: false,
    },
    suggestedFields: [],
    suggestedValidations: [],
    uninterpretedItems: [],
  };
  const docNoHash = createNormativeSourceDocFromInterpretation(noHashInterp);
  assert.ok(docNoHash.id.startsWith('DOC-NORM-'));
  assert.ok(!docNoHash.sha256.startsWith('sha256:'), 'No debe fabricar un prefijo sha256: falso');
  assert.equal(docNoHash.hashVerificationStatus, 'Histórico no verificable');

  // Validate schema checker
  assert.equal(validateAnnexInterpretationPayload(noHashInterp).valid, true);
  assert.equal(validateAnnexInterpretationPayload({ summary: '' }).valid, false);
});

test('Incremento 4 — Published variant revision preserves derivationType, original baseOutputId, customizations, and enables explicit base v1.5 adoption', () => {
  const baseV14 = INITIAL_CONFIGURED_OUTPUTS.find((o) => o.id === 'OUT-CSV-DEMO-A')!;
  assert.ok(baseV14);

  // 1. Derive variant v1.0 from base v1.4, customize allowed label, then publish v1.0
  const variantV10: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(baseV14)),
    id: 'OUT-VAR-CERT-V10',
    code: 'VAR-CERT-01',
    name: 'Variante Certificación',
    version: '1.0',
    status: 'Publicada',
    derivationType: 'Variante autorizada',
    baseOutputId: baseV14.id,
    baseOutputVersion: baseV14.version,
  };
  variantV10.fields[0].label = 'Etiqueta Propia Variante V10';
  variantV10.variantInheritance = buildVariantInheritanceSpec(baseV14, variantV10);

  // 2. Publish newer base v1.5 with a new normative field
  const baseV15: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(baseV14)),
    id: 'OUT-CSV-DEMO-A-REV-1_5',
    version: '1.5',
    status: 'Publicada',
    derivationType: 'Revisión',
    baseOutputId: baseV14.id,
    baseOutputVersion: baseV14.version,
    previousRevisionId: baseV14.id,
    previousRevisionVersion: baseV14.version,
  };
  baseV15.fields.push({
    ...JSON.parse(JSON.stringify(baseV14.fields[0])),
    id: 'FLD-BASE-V15-NEW',
    technicalName: 'indicador_basilea_iv',
    label: 'Indicador Basilea IV',
    order: baseV15.fields.length + 1,
    protectionClass: 'Normativo protegido',
  });

  // 3. Create revision v1.1 Borrador from published variant v1.0 (mirroring corrected ConfiguratorContext.createNewRevisionFromOutput)
  const variantV11: ConfiguredOutput = {
    ...JSON.parse(JSON.stringify(variantV10)),
    id: 'OUT-VAR-CERT-V10-REV-1_1',
    version: '1.1',
    status: 'Borrador',
    derivationType: 'Variante autorizada',
    baseOutputId: variantV10.variantInheritance!.baseOutputId,
    baseOutputVersion: variantV10.variantInheritance!.baseOutputVersion,
    previousRevisionId: variantV10.id,
    previousRevisionVersion: variantV10.version,
  };
  variantV11.variantInheritance = buildVariantInheritanceSpec(
    baseV14,
    variantV11,
    variantV10.variantInheritance!.derivedAt
  );

  const catalog = [variantV11, variantV10, baseV15, ...INITIAL_CONFIGURED_OUTPUTS];

  // Verify family isolation & integrity before adoption
  assert.equal(areOutputsInSameLogicalFamily(variantV10, variantV11), true);
  assert.equal(areOutputsInSameLogicalFamily(variantV11, baseV14), false);
  assert.equal(areOutputsInSameLogicalFamily(variantV11, baseV15), false);

  // Variant must NOT inherit base's associations in analyzeVersionImpact
  const impact = analyzeVersionImpact({
    output: variantV11,
    associations: INITIAL_ASSOCIATIONS,
    formats: INITIAL_REGULATORY_FORMATS,
    allOutputs: catalog,
  });
  assert.equal(
    impact.affectedAssociations.length,
    0,
    'Una variante sin asociaciones directas no debe heredar las asociaciones de su salida base'
  );

  const integrityBefore = validateVariantIntegrity(variantV11, catalog, INITIAL_OUTPUT_TYPES);
  assert.equal(integrityBefore.isValid, true);
  assert.equal(integrityBefore.resolvedBase?.id, baseV14.id);
  assert.equal(integrityBefore.newerPublishedBase?.id, baseV15.id);

  // 4. Compare & adopt base v1.5 in variant v1.1 Borrador
  const comparison = compareVariantWithBaseVersion({
    variant: variantV11,
    currentBase: baseV14,
    candidateNewBase: baseV15,
    outputTypes: INITIAL_OUTPUT_TYPES,
  });
  assert.equal(comparison.compatible, true);

  const adoptedV11 = applyNewBaseToVariant({
    variant: variantV11,
    currentBase: baseV14,
    newBase: baseV15,
    responsibleUser: 'Auditor QA',
    nowDate: '2026-11-30',
    nowDateTime: '2026-11-30 12:00',
  });

  // Verify base updated to v1.5, new normative field added, custom label preserved, previousRevisionId preserved, v1.0 untouched!
  assert.equal(adoptedV11.baseOutputId, baseV15.id);
  assert.equal(adoptedV11.baseOutputVersion, '1.5');
  assert.equal(adoptedV11.previousRevisionId, variantV10.id);
  assert.equal(adoptedV11.previousRevisionVersion, '1.0');
  assert.equal(adoptedV11.fields[0].label, 'Etiqueta Propia Variante V10');
  assert.equal(
    adoptedV11.fields.some((f) => f.technicalName === 'indicador_basilea_iv'),
    true
  );
  assert.equal(isValidSha256Digest(adoptedV11.fingerprint), true);
  assert.equal(areOutputsInSameLogicalFamily(variantV10, adoptedV11), true);
  assert.equal(variantV10.baseOutputVersion, '1.4', 'La variante publicada v1.0 permanece inmutable sobre base v1.4');
});

test('Incremento 4 — Local persistence preserves corrupt JSON without overwriting, reports QuotaExceededError, and splits run artifacts', () => {
  // 1. Corrupt JSON must NOT overwrite PRIMARY_STORAGE_KEY and must quarantine raw payload
  const corruptRaw = '{"configuredOutputs": [INVALID_JSON';
  const corruptStorage = createMemoryStorage({
    [PRIMARY_STORAGE_KEY]: corruptRaw,
  });
  const loadedCorrupt = loadPersistedConfiguratorState(corruptStorage);
  assert.equal(loadedCorrupt.status, 'corrupt');
  assert.equal(loadedCorrupt.issue?.kind, 'CORRUPT_JSON');
  assert.equal(loadedCorrupt.issue?.blocksAutoOverwrite, true);
  assert.equal(corruptStorage.getItem(PRIMARY_STORAGE_KEY), corruptRaw);
  assert.equal(corruptStorage.getItem(CORRUPT_BACKUP_KEY), corruptRaw);

  // Blocked save must NOT overwrite corrupt PRIMARY_STORAGE_KEY
  const blockedSave = savePersistedConfiguratorState(
    corruptStorage,
    { configuredOutputs: [] },
    { blockOverwrite: true }
  );
  assert.equal(blockedSave.ok, false);
  assert.equal(blockedSave.skippedDueToGuard, true);
  assert.equal(corruptStorage.getItem(PRIMARY_STORAGE_KEY), corruptRaw);

  // 2. Split bulky ExecutionRun.generatedFileContent into ARTIFACTS_STORAGE_KEY & hydrate back cleanly
  const normalStorage = createMemoryStorage();
  const sampleRun: ExecutionRun = {
    id: 'RUN-SPLIT-1',
    runCode: 'GEN-001',
    createdAt: '2026-11-30 10:00',
    entityScope: 'Entidad DEMO',
    environment: 'QA',
    cutoffPeriod: '2026-11',
    formatId: 'FMT-1',
    transmissionTypeId: 'TX-1',
    modality: 'Inicial',
    associationId: 'ASSOC-1',
    configuredOutputId: 'OUT-1',
    configuredOutputVersion: '1.0',
    deliveryChannelId: 'CHAN-1',
    daqueProfileId: 'DAQ-1',
    snapshotId: 'SNAP-1',
    recordsReviewed: 10,
    blockingCount: 0,
    warningCount: 0,
    generationState: 'Lista para entrega',
    deliveryState: 'Pendiente de envío / descarga',
    generatedFileName: 'salida.csv',
    generatedFileContent: 'A;B\n1;2\n'.repeat(500),
    generatedMimeType: 'text/csv;charset=utf-8',
    sha256Hash: 'sha256:' + 'a'.repeat(64),
    binaryRuntimeFingerprint: 'core',
    findings: [],
  };

  const saveRes = savePersistedConfiguratorState(normalStorage, {
    configuredOutputs: [{ id: 'OUT-1' }],
    executionRuns: [sampleRun],
  });
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.issue, null);

  // Primary key must NOT contain bulky generatedFileContent
  const rawPrimary = JSON.parse(normalStorage.getItem(PRIMARY_STORAGE_KEY)!);
  assert.equal(rawPrimary.executionRuns[0].generatedFileContent, '');
  // Secondary artifact key holds the full content
  const rawArtifacts = JSON.parse(normalStorage.getItem(ARTIFACTS_STORAGE_KEY)!);
  assert.equal(rawArtifacts.artifacts['RUN-SPLIT-1'], sampleRun.generatedFileContent);

  // Reload hydrates full generatedFileContent transparently
  const reloaded = loadPersistedConfiguratorState(normalStorage);
  assert.equal(reloaded.status, 'ok');
  const hydratedRuns = reloaded.state?.executionRuns as ExecutionRun[];
  assert.equal(hydratedRuns[0].generatedFileContent, sampleRun.generatedFileContent);

  // 3. Backwards compatibility with legacy v14 inline generatedFileContent
  const legacyStorage = createMemoryStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify({
      configuredOutputs: [{ id: 'OUT-LEGACY' }],
      executionRuns: [sampleRun],
    }),
  });
  const legacyLoaded = loadPersistedConfiguratorState(legacyStorage);
  assert.equal(legacyLoaded.status, 'ok');
  assert.equal(legacyLoaded.hydratedFromLegacy, true);
  assert.equal(
    (legacyLoaded.state?.executionRuns as ExecutionRun[])[0].generatedFileContent,
    sampleRun.generatedFileContent
  );

  // 4. QuotaExceededError must be explicitly detected and reported (never silently swallowed)
  const quotaErrorStorage: StorageLike = {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {
      const err = new Error('QuotaExceededError: storage full');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
  const quotaRes = savePersistedConfiguratorState(quotaErrorStorage, {
    configuredOutputs: [{ id: 'OUT-1' }],
    executionRuns: [sampleRun],
  });
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.issue?.kind, 'QUOTA_EXCEEDED');
  assert.equal(quotaRes.issue?.severity, 'error');
});
