import { isIpAddress, isPublicAddress } from "./address.ts";
import type { Transport, TransportRequest } from "./transport.ts";
import { hostOf } from "./url.ts";

const RESOLVER = "https://cloudflare-dns.com/dns-query";
const RECORD_TYPES = { A: 1, AAAA: 28 } as const;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

async function resolve(fetch: Fetch, host: string, signal: AbortSignal): Promise<string[]> {
  const found = await Promise.all(
    Object.entries(RECORD_TYPES).map(async ([name, type]) => {
      const query = `${RESOLVER}?name=${encodeURIComponent(host)}&type=${name}`;
      const response = await fetch(query, { headers: { accept: "application/dns-json" }, signal });
      if (!response.ok) throw new Error("the lookup failed");
      const answer = (await response.json()) as { Status: number; Answer?: { type: number; data: string }[] };
      if (answer.Status !== 0) throw new Error("the lookup failed");
      return (answer.Answer ?? []).filter((record) => record.type === type).map((record) => record.data);
    }),
  );
  return found.flat();
}

/** `encodings` lists what the runtime's fetch decodes by itself. */
export function createWorkersTransport(fetch: Fetch, encodings: readonly string[] = ["gzip"]): Transport {
  return {
    async send({ url, method, headers, body, signal }: TransportRequest) {
      const host = hostOf(url);
      if (!isIpAddress(host)) {
        // Advisory only: fetch resolves the name again, so the answer can differ.
        const addresses = await resolve(fetch, host, signal);
        if (addresses.length === 0) throw new Error("the host has no address");
        if (!addresses.every(isPublicAddress)) return "blocked";
      } else if (!isPublicAddress(host)) return "blocked";

      // Ask only for what the runtime decodes, whatever the caller asked for.
      headers.set("accept-encoding", encodings.join(", "));
      const response = await fetch(url.href, {
        method,
        headers,
        redirect: "manual",
        signal,
        ...(body === undefined ? {} : { body }),
      });
      const received = new Headers(response.headers);
      const encoding = received.get("content-encoding")?.trim().toLowerCase();
      // The runtime has already decoded the body, so these describe bytes nobody sees.
      if (encoding && encodings.includes(encoding)) {
        received.delete("content-encoding");
        received.delete("content-length");
      }
      const reader = response.body?.getReader();
      // Any other encoding arrives still encoded, where the byte cap would not bound its real size.
      const encoded = encoding !== undefined && encoding !== "identity" && !encodings.includes(encoding);
      return {
        status: response.status,
        headers: received,
        body: reader ? (encoded ? refuse(encoding) : chunks(reader)) : null,
        close: () => void reader?.cancel().catch(() => {}),
      };
    },
  };
}

async function* chunks(reader: ReadableStreamDefaultReader<Uint8Array>) {
  for (let next = await reader.read(); !next.done; next = await reader.read()) yield next.value;
}

async function* refuse(encoding: string): AsyncGenerator<Uint8Array> {
  throw new Error(`unsupported content encoding: ${encoding}`);
}
