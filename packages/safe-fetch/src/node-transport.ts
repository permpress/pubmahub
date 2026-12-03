import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { pipeline, type Readable } from "node:stream";
import { createBrotliDecompress, createUnzip } from "node:zlib";
import { isIpAddress, isPublicAddress } from "./address.ts";
import type { Transport, TransportRequest, TransportResponse } from "./transport.ts";
import { hostOf } from "./url.ts";

export interface Address {
  address: string;
  family: number;
}

export interface NodeDependencies {
  resolve(host: string): Promise<Address[]>;
  /** Opens the request. Tests replace this to reach a local server. */
  open(url: URL, options: https.RequestOptions): http.ClientRequest;
}

export const systemDependencies: NodeDependencies = {
  resolve: (host) => lookup(host, { all: true, verbatim: true }),
  open: (url, options) => (url.protocol === "https:" ? https : http).request(url, options),
};

/** Answers the socket's lookup with addresses that were already checked. */
function pinned(addresses: Address[]): LookupFunction {
  return (_host, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0]!.address, addresses[0]!.family);
  };
}

function toHeaders(raw: string[]): Headers {
  const headers = new Headers();
  for (let i = 0; i + 1 < raw.length; i += 2) headers.append(raw[i]!, raw[i + 1]!);
  return headers;
}

function decoder(encoding: string) {
  if (encoding === "gzip" || encoding === "x-gzip" || encoding === "deflate") return createUnzip();
  if (encoding === "br") return createBrotliDecompress();
  return null;
}

/** The decoded body. Nothing is decoded, and nothing fails, until somebody reads it. */
function decoded(message: http.IncomingMessage, headers: Headers): AsyncIterable<Uint8Array> {
  const encoding = headers.get("content-encoding")?.trim().toLowerCase();
  if (!encoding || encoding === "identity") return message;
  const known = decoder(encoding) !== null;
  if (known) {
    headers.delete("content-encoding");
    headers.delete("content-length");
  }
  return (async function* () {
    const stream = decoder(encoding);
    if (!stream) throw new Error(`unsupported content encoding: ${encoding}`);
    // pipeline carries a truncated or failed download through to the reader.
    yield* pipeline(message, stream, () => {}) as Readable as AsyncIterable<Uint8Array>;
  })();
}

export function createNodeTransport(dependencies: NodeDependencies): Transport {
  return {
    async send({ url, method, headers, body, signal }: TransportRequest) {
      const host = hostOf(url);
      let addresses: Address[] | undefined;
      if (!isIpAddress(host)) {
        addresses = await dependencies.resolve(host);
        if (addresses.length === 0) throw new Error("the host has no address");
        if (!addresses.every(({ address }) => isPublicAddress(address))) return "blocked";
      } else if (!isPublicAddress(host)) return "blocked";
      signal.throwIfAborted();

      headers.set("accept-encoding", "gzip, deflate, br");
      if (body !== undefined) headers.set("content-length", String(Buffer.byteLength(body)));
      const request = dependencies.open(url, {
        method,
        headers: Object.fromEntries(headers),
        // A pooled socket could have been opened by code that checked nothing.
        agent: false,
        signal,
        ...(addresses ? { lookup: pinned(addresses) } : {}),
      });
      const message = await new Promise<http.IncomingMessage>((resolve, reject) => {
        request.on("response", resolve);
        request.on("error", reject);
        request.on("upgrade", (_response, socket) => {
          socket.destroy();
          reject(new Error("unexpected protocol upgrade"));
        });
        request.end(body);
      });

      const close = () => void request.destroy();
      // A failed connection is reported to whoever reads; it must not crash a caller who does not.
      message.on("error", () => {});
      try {
        const status = message.statusCode ?? 0;
        const received = toHeaders(message.rawHeaders);
        const empty = status === 204 || status === 304 || received.get("content-length") === "0";
        return { status, headers: received, body: empty ? null : decoded(message, received), close } satisfies TransportResponse;
      } catch (error) {
        close();
        throw error;
      }
    },
  };
}
