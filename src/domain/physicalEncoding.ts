import type { FileEncoding } from './types.ts';

export interface IncompatibleEncodingChar {
  char: string;
  codePointHex: string;
  index: number;
  line: number;
}

export interface PhysicalEncodingResult {
  bytes: Uint8Array;
  encoding: FileEncoding | string;
  charset: 'utf-8' | 'iso-8859-1';
  hasBom: boolean;
  byteLength: number;
  hasIncompatibleChars: boolean;
  incompatibleChars: IncompatibleEncodingChar[];
}

/**
 * Encodes text into exact physical bytes honoring the declared FileEncoding:
 * - 'UTF-8': standard UTF-8 without BOM
 * - 'UTF-8 con BOM': UTF-8 prefixed with bytes [0xEF, 0xBB, 0xBF]
 * - 'ISO-8859-1': exact single-byte Latin-1 encoding (0x00..0xFF). Detects and reports
 *   any code point > 0xFF (such as €, —, or emoji) instead of silently corrupting bytes.
 */
export function encodeTextToPhysicalBytes(
  content: string,
  encoding: FileEncoding | string
): PhysicalEncodingResult {
  const normalized = (encoding || 'UTF-8').trim();

  if (normalized === 'ISO-8859-1') {
    const outBytes: number[] = [];
    const incompatibleChars: IncompatibleEncodingChar[] = [];
    let line = 1;
    let index = 0;

    for (const ch of content) {
      const cp = ch.codePointAt(0) ?? 0;
      if (ch === '\n') line += 1;

      if (cp <= 0xff) {
        outBytes.push(cp);
      } else {
        incompatibleChars.push({
          char: ch,
          codePointHex: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
          index,
          line,
        });
        // Deterministic fallback byte '?' (0x3F) if caller inspects bytes despite error finding
        outBytes.push(0x3f);
      }
      index += ch.length;
    }

    const bytes = new Uint8Array(outBytes);
    return {
      bytes,
      encoding: 'ISO-8859-1',
      charset: 'iso-8859-1',
      hasBom: false,
      byteLength: bytes.length,
      hasIncompatibleChars: incompatibleChars.length > 0,
      incompatibleChars,
    };
  }

  const utf8Bytes = new TextEncoder().encode(content);
  if (normalized === 'UTF-8 con BOM') {
    const withBom = new Uint8Array(utf8Bytes.length + 3);
    withBom[0] = 0xef;
    withBom[1] = 0xbb;
    withBom[2] = 0xbf;
    withBom.set(utf8Bytes, 3);
    return {
      bytes: withBom,
      encoding: 'UTF-8 con BOM',
      charset: 'utf-8',
      hasBom: true,
      byteLength: withBom.length,
      hasIncompatibleChars: false,
      incompatibleChars: [],
    };
  }

  return {
    bytes: utf8Bytes,
    encoding: 'UTF-8',
    charset: 'utf-8',
    hasBom: false,
    byteLength: utf8Bytes.length,
    hasIncompatibleChars: false,
    incompatibleChars: [],
  };
}

export function buildMimeTypeWithCharset(
  baseMimeType: string,
  encoding: FileEncoding | string
): string {
  const cleanBase = (baseMimeType || 'text/plain').split(';')[0].trim();
  const charset = encoding === 'ISO-8859-1' ? 'iso-8859-1' : 'utf-8';
  return `${cleanBase};charset=${charset}`;
}

/**
 * XML 1.0 illegal control character matcher (W3C XML 1.0 Fifth Edition §2.2):
 * Allowed Char ::= #x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF]
 */
// eslint-disable-next-line no-control-regex
const ILLEGAL_XML_10_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export interface IllegalXmlCharOccurrence {
  codePointHex: string;
  index: number;
}

export function findIllegalXml10Chars(value: string): IllegalXmlCharOccurrence[] {
  const occurrences: IllegalXmlCharOccurrence[] = [];
  if (!value) return occurrences;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const isIllegal =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0xfffe ||
      code === 0xffff;
    if (isIllegal) {
      occurrences.push({
        codePointHex: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
        index: i,
      });
    }
  }
  return occurrences;
}

export function stripIllegalXml10Chars(value: string): string {
  if (!value) return '';
  return value.replace(ILLEGAL_XML_10_REGEX, '');
}

/**
 * Escapes text content for XML 1.0 elements (`<Tag>...</Tag>`).
 * Strips illegal XML 1.0 control characters and escapes `&`, `<`, `>`, and `]]>`.
 */
export function escapeXmlText(value: string): string {
  return stripIllegalXml10Chars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Escapes attribute values for XML 1.0 double- or single-quoted attributes (`attr="..."`).
 * Strips illegal XML 1.0 control characters and escapes `&`, `<`, `>`, `"`, `'`, `\t`, `\n`, `\r`.
 */
export function escapeXmlAttribute(value: string): string {
  return stripIllegalXml10Chars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\t/g, '&#x9;')
    .replace(/\n/g, '&#xA;')
    .replace(/\r/g, '&#xD;');
}

/**
 * Validates that an identifier is a safe XML 1.0 element/attribute name.
 */
export function isValidXmlName(name: string): boolean {
  if (!name || typeof name !== 'string') return false;
  return /^[A-Za-z_][A-Za-z0-9._-]*$/.test(name);
}

export function sanitizeXmlName(name: string, fallback = 'Campo'): string {
  const trimmed = (name || '').trim();
  if (isValidXmlName(trimmed)) return trimmed;
  const cleaned = trimmed
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^[^A-Za-z_]+/, '');
  return cleaned.length > 0 && isValidXmlName(cleaned) ? cleaned : fallback;
}
