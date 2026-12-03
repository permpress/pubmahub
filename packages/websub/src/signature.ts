// The X-Hub-Signature header: "method=hex", an HMAC of the body keyed with the secret.

const ALGORITHMS: ReadonlyMap<string, { name: string; digestBytes: number }> = new Map([
  ["sha1", { name: "SHA-1", digestBytes: 20 }],
  ["sha256", { name: "SHA-256", digestBytes: 32 }],
  ["sha384", { name: "SHA-384", digestBytes: 48 }],
  ["sha512", { name: "SHA-512", digestBytes: 64 }],
]);
const HEADER = /^(?<method>[a-z0-9]+)=(?<hex>[0-9a-f]+)$/i; // sha256=1f3a…

export interface Signature {
  /** The hash name Web Crypto knows. */
  hash: string;
  digest: Uint8Array<ArrayBuffer>;
}

/** The signature in a header value, or undefined if it is missing, unknown, or malformed. */
export function readSignature(header: string | null): Signature | undefined {
  const groups = HEADER.exec(header?.trim() ?? "")?.groups;
  const algorithm = ALGORITHMS.get(groups?.["method"]?.toLowerCase() ?? "");
  const hex = groups?.["hex"] ?? "";
  if (!algorithm || hex.length !== algorithm.digestBytes * 2) return undefined;
  const digest = new Uint8Array(algorithm.digestBytes);
  for (let i = 0; i < digest.length; i += 1) digest[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return { hash: algorithm.name, digest };
}

/** True if any of the secrets signed this body. Web Crypto compares in constant time. */
export async function isSignedBy(secrets: readonly string[], signature: Signature, body: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const hmac = { name: "HMAC", hash: signature.hash };
  for (const secret of secrets) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), hmac, false, ["verify"]);
    if (await crypto.subtle.verify("HMAC", key, signature.digest, body)) return true;
  }
  return false;
}
