// Chooses how to decode a feed. Precedence: byte order mark, HTTP charset, XML
// declaration, UTF-8. A claim of UTF-8 that the bytes contradict gives way to another.

const CHUNK = 64 * 1024;

export interface Encoding {
  label: string;
  warnings: string[];
}

function byteOrderMark(b: Uint8Array): string | undefined {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return "utf-8";
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0x3c && b[1] === 0x00)) return "utf-16le";
  if ((b[0] === 0xfe && b[1] === 0xff) || (b[0] === 0x00 && b[1] === 0x3c)) return "utf-16be";
  return undefined;
}

function headerCharset(headers: Headers | undefined): string | undefined {
  return /;\s*charset\s*=\s*["']?([^\s"';,]+)/i.exec(headers?.get("content-type") ?? "")?.[1];
}

function declaredCharset(bytes: Uint8Array): string | undefined {
  const start = String.fromCharCode(...bytes.subarray(0, 256));
  const label = /^\s*<\?xml\s[^>]*?\bencoding\s*=\s*["']([^"']+)["']/.exec(start)?.[1];
  // A declaration readable byte by byte cannot truthfully claim UTF-16 or UTF-32.
  return label && !/^utf-?(16|32)/i.test(label) ? label : undefined;
}

/** The canonical name, or undefined when this runtime cannot decode the label. */
function supported(label: string): string | undefined {
  try {
    return new TextDecoder(label).encoding;
  } catch {
    return undefined;
  }
}

function isUtf8(bytes: Uint8Array): boolean {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (let at = 0; at < bytes.length; at += CHUNK) decoder.decode(bytes.subarray(at, at + CHUNK), { stream: true });
    decoder.decode();
    return true;
  } catch {
    return false;
  }
}

export function chooseEncoding(bytes: Uint8Array, headers?: Headers): Encoding {
  const marked = byteOrderMark(bytes);
  if (marked) return { label: marked, warnings: [] };
  const warnings: string[] = [];
  const claims: string[] = [];
  for (const claim of [headerCharset(headers), declaredCharset(bytes)]) {
    if (claim === undefined) continue;
    const label = supported(claim);
    if (label) claims.push(label);
    else warnings.push(`unsupported encoding: ${claim.slice(0, 40)}`);
  }
  const first = claims[0] ?? "utf-8";
  if (first !== "utf-8" || isUtf8(bytes)) return { label: first, warnings };
  const other = claims.find((label) => label !== "utf-8");
  warnings.push(other ? `the bytes are not UTF-8; decoded as ${other}` : "the bytes are not valid UTF-8");
  return { label: other ?? "utf-8", warnings };
}

/** Decodes in pieces, so a large feed is never held twice as one string. */
export function* decodeChunks(bytes: Uint8Array, label: string, size = CHUNK): Generator<string> {
  const decoder = new TextDecoder(label);
  for (let at = 0; at < bytes.length; at += size) {
    const text = decoder.decode(bytes.subarray(at, at + size), { stream: true });
    if (text) yield text;
  }
  const rest = decoder.decode();
  if (rest) yield rest;
}
