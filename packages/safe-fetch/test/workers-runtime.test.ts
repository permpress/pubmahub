import { describe, expect, inject, test } from "vitest";
import { safeFetch, type Net } from "../src/index.ts";
import { createWorkersTransport } from "../src/workers-transport.ts";

// The runtime's real fetch, pointed at a local server. Node's fetch decodes differently.
const net: Net = {
  maxBytes: 1000,
  timeoutMs: 5000,
  maxRedirects: 0,
  userAgent: "test-agent",
  transport: createWorkersTransport((url, init) => fetch(inject("encodingServer") + new URL(url).pathname, init), ["gzip", "br"]),
};
const request = (encoding: string) => safeFetch({ url: `https://93.184.216.34/${encoding}`, headers: { "accept-encoding": "deflate, zstd" } }, net);

describe("compressed bodies in the Workers runtime", () => {
  test.each(["gzip", "br"])("arrive decoded from %s", async (encoding) => {
    const result = await request(encoding);
    expect(result.ok && new TextDecoder().decode(result.bytes)).toBe("plain ".repeat(50));
  });

  test("are refused when the runtime would leave them encoded", async () => {
    expect(await request("deflate")).toMatchObject({ ok: false, reason: "network" });
  });
});
