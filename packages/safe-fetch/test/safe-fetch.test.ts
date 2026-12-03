import { describe, expect, test } from "vitest";
import { safeFetch, type Net, type TransportRequest, type TransportResponse } from "../src/index.ts";

interface Reply {
  status?: number;
  headers?: Record<string, string>;
  chunks?: string[];
  stall?: boolean;
}

function fake(route: (request: TransportRequest) => Reply | "blocked", overrides: Partial<Net> = {}) {
  const sent: TransportRequest[] = [];
  const closed: string[] = [];
  const net: Net = {
    maxBytes: 100,
    timeoutMs: 2000,
    maxRedirects: 3,
    userAgent: "test-agent",
    transport: {
      async send(request) {
        sent.push(request);
        const reply = route(request);
        if (reply === "blocked") return "blocked";
        return {
          status: reply.status ?? 200,
          headers: new Headers(reply.headers),
          body: (async function* () {
            for (const chunk of reply.chunks ?? []) yield new TextEncoder().encode(chunk);
            if (reply.stall) await new Promise(() => {});
          })(),
          close: () => void closed.push(request.url.href),
        } satisfies TransportResponse;
      },
    },
    ...overrides,
  };
  return { net, sent, closed };
}

const to = (location: string, status = 302): Reply => ({ status, headers: { location } });
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const start = "https://feeds.example.com/a";

describe("responses", () => {
  test("returns the body, status, and final address", async () => {
    const { net, sent, closed } = fake(() => ({ chunks: ["hel", "lo"] }));
    const result = await safeFetch({ url: start }, net);
    expect(result).toMatchObject({ ok: true, status: 200, url: start, redirects: [] });
    expect(result.ok && text(result.bytes)).toBe("hello");
    expect(sent[0]!.headers.get("user-agent")).toBe("test-agent");
    expect(closed).toEqual([start]);
  });

  test("keeps bytes that are not text", async () => {
    const bytes = new Uint8Array([0, 255, 128, 13, 10]);
    const { net } = fake(() => ({}));
    net.transport = {
      send: async () => ({ status: 200, headers: new Headers(), body: (async function* () { yield bytes; })(), close() {} }),
    };
    const result = await safeFetch({ url: start }, net);
    expect(result.ok && [...result.bytes]).toEqual([...bytes]);
  });

  test("drops headers that only the transport may set", async () => {
    const { net, sent } = fake(() => ({}));
    await safeFetch({ url: start, headers: { Host: "internal", "content-length": "9", "x-a": "1" } }, net);
    expect([...sent[0]!.headers.keys()].sort()).toEqual(["user-agent", "x-a"]);
  });
});

describe("refusals", () => {
  test("never sends to a refused address", async () => {
    const { net, sent } = fake(() => ({}));
    expect(await safeFetch({ url: "http://169.254.169.254/" }, net)).toMatchObject({ ok: false, reason: "blocked" });
    expect(sent).toEqual([]);
  });

  test("reports what the transport blocks", async () => {
    const { net } = fake(() => "blocked");
    expect(await safeFetch({ url: start }, net)).toEqual({ ok: false, reason: "blocked", url: start });
  });

  test("checks every redirect", async () => {
    const { net, sent, closed } = fake(() => to("http://127.0.0.1/admin"));
    expect(await safeFetch({ url: start }, net)).toEqual({ ok: false, reason: "blocked", url: "http://127.0.0.1/admin" });
    expect(sent).toHaveLength(1);
    expect(closed).toEqual([start]);
  });

  test.each([{ maxBytes: Number.NaN }, { maxBytes: -1 }, { timeoutMs: 0 }, { timeoutMs: 30 * 864e5 }, { maxRedirects: 1.5 }])(
    "throws on limits that would not limit: %o",
    async (limits) => {
      const { net } = fake(() => ({}), limits);
      await expect(safeFetch({ url: start }, net)).rejects.toThrow(TypeError);
    },
  );
});

describe("caps", () => {
  test("accepts a body exactly at the cap", async () => {
    const { net } = fake(() => ({ chunks: ["x".repeat(100)] }));
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: true });
  });

  test.each<[string, Reply]>([
    ["counted while reading", { chunks: ["x".repeat(60), "x".repeat(41)] }],
    ["declared in advance", { headers: { "content-length": "101" }, stall: true }],
    ["understated by its header", { headers: { "content-length": "1" }, chunks: ["x".repeat(101)] }],
  ])("refuses a body over the cap, %s", async (_name, reply) => {
    const { net, closed } = fake(() => reply);
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: false, reason: "too-large" });
    expect(closed).toEqual([start]);
  });

  test("times out a stalled body and releases it", async () => {
    const { net, closed } = fake(() => ({ chunks: ["a"], stall: true }), { timeoutMs: 30 });
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: false, reason: "timeout" });
    expect(closed).toEqual([start]);
  });

  test("times out a transport that ignores the signal, and releases a late response", async () => {
    let released = false;
    const { net } = fake(() => ({}), { timeoutMs: 20 });
    let answer!: (response: TransportResponse) => void;
    net.transport = { send: () => new Promise((resolve) => (answer = resolve)) };
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: false, reason: "timeout" });
    answer({ status: 200, headers: new Headers(), body: null, close: () => (released = true) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(released).toBe(true);
  });

  test("reports a failing transport as a network failure", async () => {
    const { net } = fake(() => ({}));
    net.transport = { send: () => Promise.reject(new Error("refused")) };
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: false, reason: "network" });
  });
});

describe("redirects", () => {
  test("follows relative redirects and records each one", async () => {
    const { net } = fake(({ url }) => (url.pathname === "/a" ? to("/b", 301) : { chunks: ["ok"] }));
    expect(await safeFetch({ url: start }, net)).toMatchObject({
      ok: true,
      url: "https://feeds.example.com/b",
      redirects: [{ status: 301, url: "https://feeds.example.com/b" }],
    });
  });

  test("stops after the limit", async () => {
    const { net, sent } = fake(() => to("/again"));
    expect(await safeFetch({ url: start }, net)).toMatchObject({ ok: false, reason: "too-many-redirects" });
    expect(sent).toHaveLength(4);
  });

  test("returns the redirect when asked not to follow", async () => {
    const { net, sent } = fake(() => to("/b"));
    const result = await safeFetch({ url: start, followRedirects: false }, net);
    expect(result.ok && result.headers.get("location")).toBe("/b");
    expect(sent).toHaveLength(1);
  });

  test("does not read the body of a redirect it hands back", async () => {
    const { net } = fake(() => ({ ...to("/b"), chunks: ["x".repeat(500)] }));
    const result = await safeFetch({ url: start, followRedirects: false }, net);
    expect(result.ok && result.bytes.byteLength).toBe(0);
  });

  const secrets = { authorization: "Bearer s", cookie: "c=1", "x-api-key": "k", accept: "text/xml", "if-none-match": '"e"' };

  test("keeps headers within an origin", async () => {
    const { net, sent } = fake(({ url }) => (url.pathname === "/a" ? to("/b") : {}));
    await safeFetch({ url: start, headers: secrets }, net);
    expect(sent[1]!.headers.get("authorization")).toBe("Bearer s");
  });

  test.each(["https://other.example.org/", "http://feeds.example.com/a"])(
    "sends only harmless headers across origins to %s",
    async (target) => {
      const { net, sent } = fake(({ url }) => (url.href === start ? to(target) : {}));
      await safeFetch({ url: start, headers: secrets }, net);
      expect([...sent[1]!.headers.keys()].sort()).toEqual(["accept", "if-none-match", "user-agent"]);
    },
  );

  const post = { url: start, method: "POST" as const, body: "hub.secret=s", headers: { "content-type": "text/plain" } };

  test.each([301, 302, 303])("turns a POST into a GET without its body after %i", async (status) => {
    const { net, sent } = fake(({ url }) => (url.pathname === "/a" ? to("https://other.example.org/b", status) : {}));
    await safeFetch(post, net);
    expect(sent[1]).toMatchObject({ method: "GET" });
    expect(sent[1]!.body).toBeUndefined();
    expect(sent[1]!.headers.has("content-type")).toBe(false);
  });

  test.each([307, 308])("repeats a POST within an origin after %i", async (status) => {
    const { net, sent } = fake(({ url }) => (url.pathname === "/a" ? to("/b", status) : {}));
    await safeFetch(post, net);
    expect(sent[1]).toMatchObject({ method: "POST", body: "hub.secret=s" });
  });

  test.each([307, 308])("hands back a %i that would move a body to another origin", async (status) => {
    const { net, sent } = fake(() => to("https://other.example.org/b", status));
    expect(await safeFetch(post, net)).toMatchObject({ ok: true, status });
    expect(sent).toHaveLength(1);
  });

  test("refuses a body on a GET", async () => {
    const { net } = fake(() => ({}));
    await expect(safeFetch({ url: start, body: "x" }, net)).rejects.toThrow(TypeError);
  });
});
