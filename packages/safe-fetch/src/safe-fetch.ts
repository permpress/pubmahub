import type { Method, Transport, TransportResponse } from "./transport.ts";
import { checkUrl } from "./url.ts";

export interface OutboundRequest {
  url: string;
  method?: Method;
  headers?: Record<string, string>;
  body?: string;
  /** Defaults to true. */
  followRedirects?: boolean;
}

export interface Net {
  transport: Transport;
  /** Cap on the decoded response body. */
  maxBytes: number;
  /** Cap on the whole call: lookups, redirects, and body. */
  timeoutMs: number;
  maxRedirects: number;
  userAgent: string;
}

export type FailureReason = "blocked" | "too-large" | "timeout" | "network" | "too-many-redirects";

export type FetchResult =
  | {
      ok: true;
      status: number;
      headers: Headers;
      bytes: Uint8Array;
      /** The address that answered. */
      url: string;
      /** Each redirect followed: its status and the address it led to. */
      redirects: { status: number; url: string }[];
    }
  | { ok: false; reason: FailureReason; url: string };

const LONGEST_TIMER = 2_147_483_647;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const NOT_FOR_CALLERS = ["connection", "content-length", "host", "transfer-encoding", "upgrade"];
const CROSS_ORIGIN_SAFE = ["accept", "accept-language", "if-modified-since", "if-none-match", "user-agent"];

class TooLarge extends Error {}

function checkLimits(net: Net): void {
  const valid = (n: number, min: number) => Number.isSafeInteger(n) && n >= min;
  // A longer timer than this fires almost at once.
  const timeout = valid(net.timeoutMs, 1) && net.timeoutMs <= LONGEST_TIMER;
  if (!valid(net.maxBytes, 0) || !timeout || !valid(net.maxRedirects, 0)) {
    throw new TypeError("maxBytes, timeoutMs, and maxRedirects must be whole numbers in range");
  }
}

async function readCapped(response: TransportResponse, maxBytes: number, wait: Wait): Promise<Uint8Array> {
  if (response.body === null) return new Uint8Array();
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) throw new TooLarge();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const iterator = response.body[Symbol.asyncIterator]();
  for (let next = await wait(iterator.next()); !next.done; next = await wait(iterator.next())) {
    total += next.value.byteLength;
    if (total > maxBytes) throw new TooLarge();
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

type Wait = <T>(work: Promise<T>) => Promise<T>;

/** Races work against the deadline, so a transport that ignores the signal still times out. */
function deadline(signal: AbortSignal): Wait {
  const expired = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  expired.catch(() => {});
  return <T>(work: Promise<T>) => Promise.race([expired, work]);
}

/**
 * Requests a public HTTP(S) address with caps on bytes, time, and redirects.
 * Failures are returned, not thrown. Invalid arguments throw.
 */
export async function safeFetch(request: OutboundRequest, net: Net): Promise<FetchResult> {
  checkLimits(net);
  let method: Method = request.method ?? "GET";
  let body = request.body;
  if (method === "GET" && body !== undefined) throw new TypeError("a GET request cannot have a body");
  const headers = new Headers(request.headers);
  for (const name of NOT_FOR_CALLERS) headers.delete(name);
  headers.set("user-agent", net.userAgent);

  let url = checkUrl(request.url);
  if (!url) return { ok: false, reason: "blocked", url: request.url };

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), net.timeoutMs);
  const wait = deadline(abort.signal);
  const redirects: { status: number; url: string }[] = [];
  const fail = (reason: FailureReason): FetchResult => ({ ok: false, reason, url: url!.href });
  let response: TransportResponse | undefined;

  try {
    for (;;) {
      const sending = net.transport.send({
        url,
        method,
        headers: new Headers(headers),
        signal: abort.signal,
        ...(body === undefined ? {} : { body }),
      });
      // A response that arrives after the deadline must still be released.
      sending.then((late) => abort.signal.aborted && late !== "blocked" && late.close(), () => {});
      const sent = await wait(sending);
      if (sent === "blocked") return fail("blocked");
      response = sent;

      const location = response.headers.get("location");
      const redirect = REDIRECTS.has(response.status) && location !== null && (request.followRedirects ?? true);
      if (redirect) {
        const next = checkUrl(location, url);
        if (!next) return { ok: false, reason: "blocked", url: URL.parse(location, url.href)?.href ?? location };
        const keepsBody = response.status === 307 || response.status === 308;
        const crossOrigin = next.origin !== url.origin;
        // A body may hold a secret, so it never moves to another origin: the caller decides.
        if (!(crossOrigin && keepsBody && body !== undefined)) {
          if (redirects.length >= net.maxRedirects) return fail("too-many-redirects");
          if (!keepsBody && method === "POST") {
            method = "GET";
            body = undefined;
            headers.delete("content-type");
          }
          if (crossOrigin) {
            for (const name of [...headers.keys()]) {
              if (!CROSS_ORIGIN_SAFE.includes(name)) headers.delete(name);
            }
          }
          redirects.push({ status: response.status, url: next.href });
          url = next;
          response.close();
          continue;
        }
      }

      // A redirect handed back to the caller is its status and headers; its body is not read.
      const bytes = REDIRECTS.has(response.status) ? new Uint8Array() : await readCapped(response, net.maxBytes, wait);
      return { ok: true, status: response.status, headers: response.headers, bytes, url: url.href, redirects };
    }
  } catch (error) {
    if (error instanceof TooLarge) return fail("too-large");
    return fail(abort.signal.aborted ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
    response?.close();
  }
}
