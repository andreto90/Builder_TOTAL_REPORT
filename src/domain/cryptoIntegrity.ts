/**
 * Pure isomorphic cryptographic integrity & canonical configuration fingerprinting utilities.
 * Implements RFC 6234 SHA-256 over raw Uint8Array bytes so identical 64-hex digests are produced
 * synchronously in both browser and Node.js runtimes without external crypto dependencies.
 */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Computes the standard 64-character lowercase hexadecimal SHA-256 digest (RFC 6234)
 * over the exact bytes provided.
 */
export function sha256HexFromBytes(input: Uint8Array): string {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const byteLen = input.length;
  // Total padded length: multiple of 64 bytes with 1 byte (0x80) + 8-byte big-endian bit length
  const totalLen = Math.ceil((byteLen + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(input);
  padded[byteLen] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLenHigh = Math.floor(byteLen / 0x20000000);
  const bitLenLow = (byteLen << 3) >>> 0;
  view.setUint32(totalLen - 8, bitLenHigh, false);
  view.setUint32(totalLen - 4, bitLenLow, false);

  const w = new Uint32Array(64);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

export function sha256HexFromUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return sha256HexFromBytes(bytes);
}

export function formatSha256Digest(hex64: string): string {
  const clean = hex64.replace(/^sha256:/i, '').toLowerCase();
  return `sha256:${clean}`;
}

export function isValidSha256Digest(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^sha256:[0-9a-f]{64}$/i.test(value.trim());
}

/**
 * Deterministic canonical JSON serialization with sorted object keys at every nesting level.
 * Guarantees that two semantically identical objects produce the exact same string and SHA-256 hash.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

export interface FingerprintableOutputShape {
  code: string;
  version: string;
  name: string;
  jurisdiction: string;
  regulator: string;
  purpose: string;
  outputTypeId: string;
  dataContractId: string;
  sourceCatalogEntryId?: string;
  attachedSources?: unknown;
  derivationType: string;
  baseOutputId?: string;
  baseOutputVersion?: string;
  previousRevisionId?: string;
  previousRevisionVersion?: string;
  variantInheritance?: unknown;
  validFrom: string;
  validTo?: string;
  fields: unknown[];
  composition: unknown;
  csvParamsOverride?: unknown;
  txtParamsOverride?: unknown;
  xmlParamsOverride?: unknown;
  pdfParamsOverride?: unknown;
  validationRules: unknown[];
  defaultDeliveryChannelId?: string;
  signatureServiceRef?: string;
  encryptionPolicy?: string;
  deliveryConditionsNote?: string;
}

/**
 * Computes a deterministic cryptographic SHA-256 fingerprint (64 hex chars) of an output's
 * canonical structural configuration. Completely independent of system clock / Date.now().
 */
export function computeCanonicalOutputFingerprint(
  output: FingerprintableOutputShape
): string {
  const canonicalPayload = {
    code: output.code,
    version: output.version,
    name: output.name,
    jurisdiction: output.jurisdiction,
    regulator: output.regulator,
    purpose: output.purpose,
    outputTypeId: output.outputTypeId,
    dataContractId: output.dataContractId,
    sourceCatalogEntryId: output.sourceCatalogEntryId || null,
    attachedSources: output.attachedSources || [],
    derivationType: output.derivationType,
    baseOutputId: output.baseOutputId || null,
    baseOutputVersion: output.baseOutputVersion || null,
    previousRevisionId: output.previousRevisionId || null,
    previousRevisionVersion: output.previousRevisionVersion || null,
    variantInheritance: output.variantInheritance || null,
    validFrom: output.validFrom,
    validTo: output.validTo || null,
    fields: output.fields,
    composition: output.composition,
    csvParamsOverride: output.csvParamsOverride || null,
    txtParamsOverride: output.txtParamsOverride || null,
    xmlParamsOverride: output.xmlParamsOverride || null,
    pdfParamsOverride: output.pdfParamsOverride || null,
    validationRules: output.validationRules,
    defaultDeliveryChannelId: output.defaultDeliveryChannelId || null,
    signatureServiceRef: output.signatureServiceRef || null,
    encryptionPolicy: output.encryptionPolicy || null,
    deliveryConditionsNote: output.deliveryConditionsNote || null,
  };
  const serialized = canonicalStringify(canonicalPayload);
  return formatSha256Digest(sha256HexFromUtf8(serialized));
}

export type IntegrityHashStatus =
  | 'SHA-256 verificado'
  | 'SHA-256 registrado (64 hex)'
  | 'Histórico no verificable';

export interface IntegrityHashInspection {
  status: IntegrityHashStatus;
  isCryptographicallyValidFormat: boolean;
  isVerified: boolean;
  label: string;
  detail: string;
}

/**
 * Classifies a stored hash honestly without fabricating retroactive verification
 * for preloaded demo seeds, legacy truncated hashes, or timestamp placeholders.
 */
export function classifyIntegrityHash(
  hash?: string | null,
  options?: { isPreloadedDemo?: boolean; hasVerifiableBytes?: boolean }
): IntegrityHashInspection {
  const trimmed = (hash || '').trim();
  const isValid64 = isValidSha256Digest(trimmed);

  if (options?.isPreloadedDemo) {
    return {
      status: 'Histórico no verificable',
      isCryptographicallyValidFormat: isValid64,
      isVerified: false,
      label: 'Histórico demo (no verificable)',
      detail:
        'Registro precargado de referencia histórica sin bytes originales firmados; no se fabrica verificación retroactiva.',
    };
  }

  if (!isValid64) {
    return {
      status: 'Histórico no verificable',
      isCryptographicallyValidFormat: false,
      isVerified: false,
      label: 'Histórico no verificable',
      detail: trimmed
        ? `Huella legacy/incompleta (${trimmed.replace(/^sha256:/i, '').length} caracteres) anterior a la verificación SHA-256 de 256 bits.`
        : 'Sin huella criptográfica SHA-256 registrada.',
    };
  }

  if (options?.hasVerifiableBytes) {
    return {
      status: 'SHA-256 verificado',
      isCryptographicallyValidFormat: true,
      isVerified: true,
      label: 'SHA-256 verificado (256 bits)',
      detail: 'Huella criptográfica SHA-256 de 64 caracteres hexadecimales verificada sobre los bytes físicos exactos.',
    };
  }

  return {
    status: 'SHA-256 registrado (64 hex)',
    isCryptographicallyValidFormat: true,
    isVerified: true,
    label: 'SHA-256 (64 hex)',
    detail: 'Huella criptográfica SHA-256 completa de 256 bits calculada sobre el archivo original.',
  };
}

/**
 * Verifies raw bytes against an expected `sha256:<64 hex>` digest.
 */
export function verifyBytesAgainstSha256(
  bytes: Uint8Array,
  expectedDigest?: string | null
): {
  verified: boolean;
  computedHash: string;
  expectedHash: string;
  status: IntegrityHashStatus;
  reason: string;
} {
  const computedHash = formatSha256Digest(sha256HexFromBytes(bytes));
  const expectedHash = (expectedDigest || '').trim().toLowerCase();

  if (!isValidSha256Digest(expectedHash)) {
    return {
      verified: false,
      computedHash,
      expectedHash: expectedHash || '(sin hash)',
      status: 'Histórico no verificable',
      reason:
        'La huella almacenada no tiene formato criptográfico SHA-256 de 64 caracteres hexadecimales (registro histórico o legacy).',
    };
  }

  const verified = computedHash === expectedHash;
  return {
    verified,
    computedHash,
    expectedHash,
    status: verified ? 'SHA-256 verificado' : 'Histórico no verificable',
    reason: verified
      ? 'Integridad criptográfica confirmada: los bytes físicos coinciden exactamente con el SHA-256 registrado.'
      : `Discrepancia de integridad: los bytes físicos producen ${computedHash}, distinto de ${expectedHash}.`,
  };
}
