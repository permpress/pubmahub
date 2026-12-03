import { parseFeed } from "@pubmahub/feeds";
import { describe, expect, test } from "vitest";
import { expirePending, handleDelivery, handleVerification, needsRenewal, prepareSubscribe, prepareUnsubscribe, recordHubResponse, type Subscription } from "../src/index.ts";

const NOW = new Date("2026-03-01T00:00:00.000Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
const options = { topic: "https://example.com/feed", hub: "https://hub.example.com/", callbackBase: "https://app.example.com/websub" };
const BODY = "<feed/>";
const subscribe = (previous: Subscription | null = null) => prepareSubscribe(previous, options, NOW).state;

function confirm(state: Subscription, seconds = 36_000) {
  const url = new URL(state.callback);
  url.search = new URLSearchParams({ "hub.mode": "subscribe", "hub.topic": state.topic, "hub.challenge": "c", "hub.lease_seconds": String(seconds) }).toString();
  return handleVerification(new Request(url), state, NOW).state!;
}
const active = () => confirm(subscribe());

async function sign(secret: string, body: string | Uint8Array<ArrayBuffer>, method = "sha256") {
  const hash = `SHA-${method.slice(3)}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash }, false, ["sign"]);
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes));
  return `${method}=${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function deliver(state: Subscription | null, signature?: string, { body = BODY, now = NOW, maxBytes = 1000, method = "POST" } = {}) {
  const headers: Record<string, string> = { "content-type": "application/atom+xml", ...(signature ? { "x-hub-signature": signature } : {}) };
  const init: RequestInit = method === "POST" ? { method, headers, body } : { method, headers };
  const { response, result } = await handleDelivery(new Request(state?.callback ?? "https://app.example.com/websub/x", init), state, now, { maxBytes });
  return { status: response.status, result };
}

describe("signed content", () => {
  test.each(["sha1", "sha256", "sha384", "sha512"])("is returned when signed with %s", async (method) => {
    const state = active();
    const outcome = await deliver(state, await sign(state.active!.secret!, BODY, method));
    expect(outcome).toMatchObject({ status: 204, result: { kind: "delivery", contentType: "application/atom+xml" } });
    expect(outcome.result.kind === "delivery" && new TextDecoder().decode(outcome.result.bytes)).toBe(BODY);
  });

  test.each<[string, (secret: string) => Promise<string | undefined>]>([
    ["no signature", async () => undefined],
    ["another secret", () => sign("wrong", BODY)],
    ["another body", (secret) => sign(secret, "<other/>")],
    ["an unknown method", async (secret) => (await sign(secret, BODY)).replace("sha256", "md5")],
    ["a short digest", async (secret) => (await sign(secret, BODY)).slice(0, -2)],
    ["two signatures", async (secret) => `${await sign(secret, BODY)}, ${await sign(secret, BODY)}`],
    ["text that is not a signature", async () => "sha256"],
  ])("is withheld with %s, and the hub is told it arrived", async (_what, make) => {
    const state = active();
    expect(await deliver(state, await make(state.active!.secret!))).toEqual({ status: 204, result: { kind: "rejected", reason: "signature" } });
  });
});

describe("the content type of a delivery", () => {
  test("lets the parser read the character set the hub declared", async () => {
    const state = active();
    const feed = '<rss version="2.0"><channel><title>Café</title></channel></rss>';
    const body = Uint8Array.from(feed, (character) => character.charCodeAt(0)); // one byte for each character, which is ISO-8859-1 here
    const signature = await sign(state.active!.secret!, body);
    const request = new Request(state.callback, { method: "POST", headers: { "content-type": "application/rss+xml; charset=iso-8859-1", "x-hub-signature": signature }, body });
    const { result } = await handleDelivery(request, state, NOW, { maxBytes: 1000 });
    if (result.kind !== "delivery") throw new Error(`expected a delivery, got ${result.kind}`);
    const headers = new Headers({ "content-type": result.contentType });
    expect(await parseFeed({ bytes: result.bytes, headers, url: state.topic })).toMatchObject({ ok: true, feed: { title: "Café" } });
  });
});

describe("content that cannot be trusted or held", () => {
  test("is only a hint without a secret, even when signed", async () => {
    const state = confirm(prepareSubscribe(null, { ...options, hub: "http://hub.example.com/" }, NOW).state);
    expect(await deliver(state, await sign("x", BODY))).toEqual({ status: 204, result: { kind: "poll-topic", reason: "no-secret" } });
  });

  test("is only a hint when over the limit", async () => {
    const state = active();
    expect(await deliver(state, await sign(state.active!.secret!, BODY), { maxBytes: BODY.length - 1 })).toEqual({ status: 204, result: { kind: "poll-topic", reason: "too-large" } });
    expect((await deliver(state, await sign(state.active!.secret!, BODY), { maxBytes: BODY.length })).result.kind).toBe("delivery");
  });
});

describe("a subscription that takes nothing", () => {
  test.each<[string, () => Subscription | null, Date, number, string]>([
    ["there is no record", () => null, NOW, 410, "unknown"],
    ["it has ended", () => ({ ...active(), ended: "denied" }), NOW, 410, "unknown"],
    ["it was never confirmed or asked for", () => recordHubResponse(subscribe(), 0, { ok: false, reason: "blocked", url: options.hub }).state, NOW, 410, "unknown"],
    ["its lease lapsed with nothing pending", active, at(11), 410, "expired"],
    ["its first subscribe is pending", () => subscribe(), NOW, 503, "not-active"],
    ["its lapsed lease is being renewed", () => subscribe(active()), at(11), 503, "not-active"],
  ])("answers when %s", async (_what, make, now, status, reason) => {
    expect(await deliver(make(), undefined, { now })).toEqual({ status, result: { kind: "rejected", reason } });
  });

  test("refuses anything but a POST", async () => {
    expect(await deliver(active(), undefined, { method: "PUT" })).toMatchObject({ status: 405, result: { reason: "method" } });
  });

  test("reads a body sent in single bytes", async () => {
    const state = active();
    const bytes = new TextEncoder().encode(BODY);
    let sent = 0;
    const body = new ReadableStream({ pull: (controller) => (sent < bytes.length ? controller.enqueue(bytes.slice(sent, ++sent)) : controller.close()) });
    const request = new Request(state.callback, { method: "POST", headers: { "x-hub-signature": await sign(state.active!.secret!, BODY) }, body, duplex: "half" } as RequestInit);
    const { result } = await handleDelivery(request, state, NOW, { maxBytes: 100_000 });
    expect(result.kind === "delivery" && new TextDecoder().decode(result.bytes)).toBe(BODY);
  });

  test.each([-1, 1.5, Number.NaN])("throws for a limit of %s", async (maxBytes) => {
    await expect(deliver(active(), undefined, { maxBytes })).rejects.toThrow(TypeError);
  });
});

describe("during and after a renewal", () => {
  const accepts = async (state: Subscription, secret: string, now = NOW) => (await deliver(state, await sign(secret, BODY), { now })).result.kind;

  test("accepts the old secret and the pending one", async () => {
    const before = active();
    const renewing = subscribe(before);
    expect(await accepts(renewing, before.active!.secret!)).toBe("delivery");
    expect(await accepts(renewing, renewing.pending!.secret!)).toBe("delivery");
  });

  test.each([[36_000, 9, 11], [3_600_000, 23, 25]])(
    "accepts a replaced secret from a %s second lease at hour %s but not hour %s",
    async (seconds, during, after) => {
      const before = confirm(subscribe(), seconds);
      const renewed = confirm(subscribe(before), 360_000);
      expect(await accepts(renewed, before.active!.secret!, at(during))).toBe("delivery");
      expect(await accepts(renewed, before.active!.secret!, at(after))).toBe("rejected");
    },
  );

  test("accepts the replaced secret however many attempts were dropped before", async () => {
    const before = active();
    let state = before;
    for (let attempt = 0; attempt < 5; attempt++) {
      const renewing = subscribe(state);
      state = recordHubResponse(renewing, renewing.rev, { ok: false, reason: "blocked", url: options.hub }).state;
    }
    expect(state.abandoned).toHaveLength(4);
    expect(await accepts(confirm(subscribe(state)), before.active!.secret!)).toBe("delivery");
  });

  test("keeps delivering when the renewal fails", async () => {
    const before = active();
    const renewing = subscribe(before);
    const failed = recordHubResponse(renewing, renewing.rev, { ok: true, status: 400, headers: new Headers(), bytes: new Uint8Array(), url: options.hub, redirects: [] }).state;
    expect(await accepts(failed, before.active!.secret!)).toBe("delivery");
  });
});

describe("renewal and expiry", () => {
  test.each([[4.9, false], [5, true], [11, true]])("after %s hours of a ten hour lease, renewal is due: %s", (hours, due) => {
    expect(needsRenewal(active(), at(hours))).toBe(due);
  });

  test.each<[string, () => Subscription]>([
    ["never confirmed", () => subscribe()],
    ["already renewing", () => subscribe(active())],
    ["leaving", () => prepareUnsubscribe(active(), NOW).state],
    ["ended", () => ({ ...active(), ended: "unsubscribed" })],
  ])("asks for no renewal when %s", (_what, make) => {
    expect(needsRenewal(make(), at(9))).toBe(false);
  });

  test("leaves a recent request pending", () => {
    const renewing = subscribe(active());
    expect(expirePending(renewing, at(23.9))).toBe(renewing);
  });

  test("gives up on an unanswered renewal, keeping what is active and the asked secret", () => {
    const renewing = subscribe(active());
    const expired = expirePending(renewing, at(24));
    expect(expired).toMatchObject({ rev: renewing.rev + 1, active: renewing.active });
    expect(expired.pending).toBeUndefined();
    expect(expired.abandoned!.map((one) => one.secret)).toContain(renewing.pending!.secret);
  });
});

describe("after trouble", () => {
  const refusedByHub = (state: Subscription) =>
    recordHubResponse(state, state.rev, { ok: true, status: 400, headers: new Headers(), bytes: new Uint8Array(), url: options.hub, redirects: [] }).state;

  test("waits longer before each new attempt to renew", () => {
    let state = confirm(subscribe(), 864_000);
    const waits: number[] = [];
    let now = at(120);
    for (let attempt = 0; attempt < 4; attempt++) {
      state = refusedByHub(prepareSubscribe(state, options, now).state);
      const wait = (Date.parse(state.setbacks!.retryAt) - now.getTime()) / 60_000;
      expect(needsRenewal(state, new Date(now.getTime() + (wait - 1) * 60_000))).toBe(false);
      now = new Date(state.setbacks!.retryAt);
      expect(needsRenewal(state, now)).toBe(true);
      waits.push(wait);
    }
    expect(waits).toEqual([5, 10, 20, 40]);
    expect(confirm(prepareSubscribe(state, options, now).state).setbacks).toBeUndefined();
  });

  test("does not renew what you asked to leave, even once the request expires", () => {
    const expired = expirePending(prepareUnsubscribe(active(), NOW).state, at(26));
    expect(expired.pending).toBeUndefined();
    expect(needsRenewal(expired, at(30))).toBe(false);
    const url = new URL(expired.callback);
    url.search = new URLSearchParams({ "hub.mode": "unsubscribe", "hub.topic": expired.topic, "hub.challenge": "c" }).toString();
    expect(handleVerification(new Request(url), expired, at(30)).event).toBe("unsubscribed");
    expect(prepareSubscribe(expired, options, at(30)).state.leaving).toBeUndefined();
  });
});
