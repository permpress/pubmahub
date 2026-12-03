import type { Net, TransportRequest } from "@pubmahub/safe-fetch";
import { describe, expect, test } from "vitest";
import { newPollState, pollFeed, type PollOptions, type PollState } from "../src/index.ts";

const FEED_URL = "https://example.com/feed";
const NOW = new Date("2026-03-01T00:00:00.000Z");
const HOUR = 3_600_000;
const later = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const feed = (items: string, channel = "") =>
  `<rss version="2.0" xmlns:a="http://www.w3.org/2005/Atom"><channel><title>T</title>${channel}${items}</channel></rss>`;
const ONE = feed("<item><guid>1</guid></item>");

interface Reply {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}

/** A network that gives the replies in turn, and records what was asked. */
function network(...replies: Reply[]) {
  const sent: TransportRequest[] = [];
  const net: Net = {
    maxBytes: 100_000,
    timeoutMs: 2000,
    maxRedirects: 3,
    userAgent: "test-agent",
    transport: {
      async send(request) {
        sent.push(request);
        const reply = replies[sent.length - 1]!;
        const bytes = new TextEncoder().encode(reply.body ?? "");
        return { status: reply.status ?? 200, headers: new Headers(reply.headers), body: (async function* () { yield bytes; })(), close() {} };
      },
    },
  };
  return { net, sent };
}

const start = () => newPollState(FEED_URL, NOW);
const poll = (state: PollState, reply: Reply, options?: PollOptions) => pollFeed(state, network(reply).net, NOW, options);

describe("new content", () => {
  test("returns items, hubs, and the validators to send next time", async () => {
    const channel = '<a:link rel="hub" href="https://hub.example.com/"/><a:link rel="self" href="/feed"/>';
    const result = await poll(start(), { body: feed("<item><guid>1</guid></item>", channel), headers: { etag: '"a"', "last-modified": "Sun, 01 Mar 2026 00:00:00 GMT" } });
    expect(result).toMatchObject({
      outcome: "updated",
      items: [{ id: "1" }],
      discovery: { hubs: ["https://hub.example.com/"], self: FEED_URL, source: "document" },
      state: { rev: 1, etag: '"a"', lastModified: "Sun, 01 Mar 2026 00:00:00 GMT", failures: 0, nextPollAt: later(HOUR) },
    });
  });

  test("finds a hub that follows the last item read", async () => {
    const body = feed('<item><guid>1</guid></item><item><guid>2</guid></item><a:link rel="hub" href="https://late.example.com/"/>');
    const result = await poll(start(), { body }, { maxItems: 1 });
    expect(result).toMatchObject({ outcome: "updated", discovery: { hubs: ["https://late.example.com/"] } });
  });

  test("sends the validators it kept, and waits the interval asked for", async () => {
    const first = await poll(start(), { body: ONE, headers: { etag: '"a"' } });
    const { net, sent } = network({ status: 304 });
    const second = await pollFeed(first.state, net, NOW, { intervalMs: 5000 });
    expect(sent[0]!.headers.get("if-none-match")).toBe('"a"');
    expect(second).toMatchObject({ outcome: "unchanged", state: { rev: 2, etag: '"a"', nextPollAt: later(5000) } });
  });

  test("sees that a body without validators has not changed", async () => {
    const first = await poll(start(), { body: ONE });
    expect(await poll(first.state, { body: ONE })).toMatchObject({ outcome: "unchanged", state: { rev: 2 } });
  });

  test("forgets validators the server stopped sending", async () => {
    const first = await poll(start(), { body: ONE, headers: { etag: '"a"' } });
    expect((await poll(first.state, { body: feed("") })).state.etag).toBeUndefined();
  });

  test("gives the same revision when one state is polled twice", async () => {
    const state = start();
    const [a, b] = [await poll(state, { body: ONE }), await poll(state, { body: ONE })];
    expect(a.state).toEqual(b.state);
    expect(state).toEqual(start());
  });
});

describe("trouble", () => {
  test("keeps the old validators when a new body does not parse", async () => {
    const good = await poll(start(), { body: ONE, headers: { etag: '"a"' } });
    const bad = await poll(good.state, { body: "<html>oops</html>", headers: { etag: '"b"' } });
    expect(bad).toMatchObject({ outcome: "failed", state: { rev: 2, etag: '"a"', bodyHash: good.state.bodyHash, failures: 1 } });
  });

  test("doubles the wait with each failure, up to a day", async () => {
    let state = start();
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      state = (await poll(state, { status: 500 })).state;
      waits.push((Date.parse(state.nextPollAt) - NOW.getTime()) / HOUR);
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 24, 24, 24]);
  });

  test.each<[string, Reply, string, number]>([
    ["429 asking for seconds", { status: 429, headers: { "retry-after": "7200" } }, "rate-limited", 2 * HOUR],
    ["503 asking for a date", { status: 503, headers: { "retry-after": "Sun, 01 Mar 2026 03:00:00 GMT" } }, "rate-limited", 3 * HOUR],
    ["429 asking for less than the backoff", { status: 429, headers: { "retry-after": "1" } }, "rate-limited", HOUR],
    ["429 asking for a year", { status: 429, headers: { "retry-after": "31536000" } }, "rate-limited", 168 * HOUR],
    ["503 asking for nothing", { status: 503 }, "failed", HOUR],
    ["500 asking for a week", { status: 500, headers: { "retry-after": "604800" } }, "failed", HOUR],
    ["503 with a date lacking a zone", { status: 503, headers: { "retry-after": "Sun, 01 Mar 2026 05:00:00" } }, "failed", HOUR],
    ["a gone feed", { status: 410 }, "gone", 168 * HOUR],
    ["an unexpected success status", { status: 204 }, "failed", HOUR],
  ])("calls %s %s, and waits", async (_what, reply, outcome, wait) => {
    expect(await poll(start(), reply)).toMatchObject({ outcome, state: { failures: 1, nextPollAt: later(wait) } });
  });

  test("asks again without conditions when a redirect leads somewhere new", async () => {
    const stamp = { "last-modified": "Mon, 02 Mar 2026 00:00:00 GMT" };
    const to = (location: string): Reply => ({ status: 302, headers: { location } });
    const first = await pollFeed(start(), network(to("/b"), { body: ONE, headers: stamp }).net, NOW);
    expect(first.state.validatorsUrl).toBe("https://example.com/b");
    const { net, sent } = network(to("/c"), { status: 304 }, to("/c"), { body: feed("<item><guid>2</guid></item>") });
    const second = await pollFeed(first.state, net, NOW);
    expect(second).toMatchObject({ outcome: "updated", items: [{ id: "2" }] });
    expect(sent[3]!.headers.has("if-modified-since")).toBe(false);
  });

  test("keeps no validators or digest from a damaged body, and leaves out its half item", async () => {
    const cut = feed("<item><guid>1</guid></item><item><guid>2</gu").replace("</channel></rss>", "");
    const good = await poll(start(), { body: ONE, headers: { etag: '"a"' } });
    const result = await poll(good.state, { body: cut, headers: { etag: '"x"' } });
    expect(result).toMatchObject({ outcome: "updated", items: [{ id: "1" }], state: { rev: 2, failures: 0, bodyHash: good.state.bodyHash } });
    expect(result.state.etag).toBeUndefined();
    const again = await poll(result.state, { body: cut, headers: { etag: '"x"' } });
    expect(again).toMatchObject({ outcome: "unchanged", state: { damagedHash: result.state.damagedHash } });
    expect(again.state.etag).toBeUndefined();
    expect((await poll(again.state, { body: feed("") })).state.damagedHash).toBeUndefined();
  });

  test("calls a 304 to an unconditional request a failure, without asking twice", async () => {
    const { net, sent } = network({ status: 304 }, { status: 304 });
    expect(await pollFeed(start(), net, NOW)).toMatchObject({ outcome: "failed", state: { failures: 1 } });
    expect(sent).toHaveLength(1);
  });

  test.each([301, 410, 500])("still reports a permanent move when the last answer is %i", async (status) => {
    const last: Reply = status === 301 ? { body: "not a feed" } : { status };
    const { net } = network({ status: 301, headers: { location: "/new" } }, last);
    expect((await pollFeed(start(), net, NOW)).movedPermanentlyTo).toBe("https://example.com/new");
  });

  test("reports a refused address as blocked", async () => {
    const state = { ...start(), url: "http://127.0.0.1/" };
    expect(await poll(state, {})).toMatchObject({ outcome: "blocked", state: { failures: 1 } });
  });
});

describe("redirects", () => {
  const to = (status: number, location: string): Reply => ({ status, headers: { location } });

  test.each([[[301, 308], true], [[301, 302], false], [[307], false]])("after %j reports a permanent move: %s", async (statuses, moved) => {
    const { net } = network(...statuses.map((status, i) => to(status, `/hop-${i}`)), { body: ONE });
    const result = await pollFeed(start(), net, NOW);
    expect(result.movedPermanentlyTo).toBe(moved ? `https://example.com/hop-${statuses.length - 1}` : undefined);
    expect(result.state.url).toBe(FEED_URL);
  });
});

test.each<[string, () => Promise<unknown>]>([
  ["an unknown state version", () => poll({ ...start(), v: 2 as 1 }, {})],
  ["an impossible interval", () => poll(start(), {}, { intervalMs: 0 })],
  ["an invalid time", () => pollFeed(start(), network().net, new Date("x"))],
  ["a time at the end of the calendar", () => pollFeed(start(), network().net, new Date(8.64e15))],
  ["a new state without a time", async () => newPollState(FEED_URL, new Date("x"))],
  ["a state without a failure count", () => poll({ ...start(), failures: undefined as unknown as number }, {})],
  ["a revision stored as text", () => poll({ ...start(), rev: "3" as unknown as number }, {})],
  ["a negative item limit", () => poll(start(), {}, { maxItems: -1 })],
])("throws for %s", async (_what, act) => {
  await expect(act()).rejects.toThrow(TypeError);
});
