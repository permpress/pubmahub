import http from "node:http";
import type { AddressInfo, LookupFunction } from "node:net";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { safeFetch, type Net } from "../src/index.ts";
import { createNodeTransport, type Address } from "../src/node-transport.ts";
import { nodeTransport } from "../src/node.ts";

const server = http.createServer((request, response) => {
  const path = request.url!;
  const encoders: Record<string, (data: string) => Buffer> = { gzip: gzipSync, deflate: deflateSync, br: brotliCompressSync };
  const encoding = path.slice(1);
  if (encoders[encoding]) {
    response.writeHead(200, { "content-encoding": encoding }).end(encoders[encoding]("compressed"));
  } else if (path === "/bomb") {
    response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(Buffer.alloc(20_000_000)));
  } else if (path === "/corrupt") {
    response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync("compressed").subarray(0, 12));
  } else if (path === "/unknown") {
    response.writeHead(200, { "content-encoding": "compress" }).end("x");
  } else if (path === "/moved") {
    response.writeHead(302, { location: "/echo", "content-encoding": "zstd" }).end("x");
  } else if (path === "/nothing") {
    response.writeHead(200, { "content-encoding": "gzip", "content-length": "0" }).end();
  } else if (path === "/truncated") {
    response.writeHead(200, { "content-length": "50" });
    response.write("short", () => response.socket!.destroy());
  } else if (path === "/slow-headers") {
    return;
  } else if (path === "/slow-body") {
    response.writeHead(200).write("a");
  } else if (path === "/unchanged") {
    response.writeHead(304, { "content-encoding": "gzip" }).end();
  } else {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => response.end(JSON.stringify({ method: request.method, host: request.headers.host, body })));
  }
});

let port = 0;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const PUBLIC: Address = { address: "93.184.216.34", family: 4 };

/** A transport that believes hosts resolve to `answers`, but connects to the local server. */
function local(answers: Address[], overrides: Partial<Net> = {}) {
  const offered: unknown[] = [];
  let opened = 0;
  const net: Net = {
    maxBytes: 1000,
    timeoutMs: 2000,
    maxRedirects: 3,
    userAgent: "test-agent",
    transport: createNodeTransport({
      resolve: async () => answers,
      open(url, options) {
        opened++;
        expect(options.agent).toBe(false);
        options.lookup!(url.hostname, { all: true }, (_error, addresses) => offered.push(addresses));
        const toServer: LookupFunction = (_host, lookupOptions, callback) =>
          lookupOptions.all ? callback(null, [{ address: "127.0.0.1", family: 4 }]) : callback(null, "127.0.0.1", 4);
        return http.request(url, { ...options, port, lookup: toServer });
      },
    }),
    ...overrides,
  };
  return { net, offered, opened: () => opened };
}

const base = "http://feeds.example.com";
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("the Node transport", () => {
  test("offers the socket only the addresses it checked", async () => {
    const { net, offered } = local([PUBLIC]);
    const result = await safeFetch({ url: `${base}/echo`, method: "POST", body: "é=1" }, net);
    // The port is the local server's; only the name matters.
    expect(result.ok && JSON.parse(text(result.bytes))).toMatchObject({ method: "POST", host: expect.stringMatching(/^feeds\.example\.com(:\d+)?$/), body: "é=1" });
    expect(offered).toEqual([[PUBLIC]]);
  });

  test.each([
    [[PUBLIC, { address: "10.0.0.1", family: 4 }]],
    [[{ address: "::1", family: 6 }]],
    [[{ address: "::ffff:169.254.169.254", family: 6 }]],
  ])("blocks a host that resolves to %j", async (answers) => {
    const { net, opened } = local(answers);
    expect(await safeFetch({ url: base }, net)).toMatchObject({ ok: false, reason: "blocked" });
    expect(opened()).toBe(0);
  });

  test("reports a host with no address as a network failure", async () => {
    expect(await safeFetch({ url: base }, local([]).net)).toMatchObject({ ok: false, reason: "network" });
  });

  test.each(["gzip", "deflate", "br"])("decodes %s", async (encoding) => {
    const result = await safeFetch({ url: `${base}/${encoding}` }, local([PUBLIC]).net);
    expect(result.ok && text(result.bytes)).toBe("compressed");
    expect(result.ok && result.headers.has("content-encoding")).toBe(false);
  });

  test("caps the decoded size of a compressed body", async () => {
    expect(await safeFetch({ url: `${base}/bomb` }, local([PUBLIC]).net)).toMatchObject({ ok: false, reason: "too-large" });
  });

  test.each(["corrupt", "unknown", "truncated"])("fails a %s body instead of returning part of it", async (path) => {
    expect(await safeFetch({ url: `${base}/${path}` }, local([PUBLIC]).net)).toMatchObject({ ok: false, reason: "network" });
  });

  test("follows a redirect whose body it could not decode", async () => {
    const result = await safeFetch({ url: `${base}/moved` }, local([PUBLIC]).net);
    expect(result).toMatchObject({ ok: true, status: 200 });
  });

  test("accepts an empty body that claims an encoding", async () => {
    const result = await safeFetch({ url: `${base}/nothing` }, local([PUBLIC]).net);
    expect(result.ok && result.bytes.byteLength).toBe(0);
  });

  test.each(["slow-headers", "slow-body"])("times out on %s", async (path) => {
    const { net } = local([PUBLIC], { timeoutMs: 100 });
    expect(await safeFetch({ url: `${base}/${path}` }, net)).toMatchObject({ ok: false, reason: "timeout" });
  });

  test("gives a 304 an empty body", async () => {
    const result = await safeFetch({ url: `${base}/unchanged` }, local([PUBLIC]).net);
    expect(result).toMatchObject({ ok: true, status: 304 });
  });

  test("refuses a private address literal even when called directly", async () => {
    const request = { url: new URL("http://127.0.0.1/"), method: "GET" as const, headers: new Headers(), signal: AbortSignal.timeout(1000) };
    expect(await nodeTransport().send(request)).toBe("blocked");
  });
});
