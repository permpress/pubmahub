import type { FetchResult } from "@pubmahub/safe-fetch";
import { describe, expect, test } from "vitest";
import { handleVerification, prepareSubscribe, prepareUnsubscribe, recordHubResponse, type Subscription } from "../src/index.ts";

const NOW = new Date("2026-03-01T00:00:00.000Z");
const options = { topic: "https://example.com/feed", hub: "https://hub.example.com/", callbackBase: "https://app.example.com/websub" };
const subscribe = (previous: Subscription | null = null, change: Partial<typeof options> & { leaseSeconds?: number } = {}) =>
  prepareSubscribe(previous, { ...options, ...change }, NOW);
const form = (body: string | undefined) => Object.fromEntries(new URLSearchParams(body));

/** The GET a hub sends to the callback. */
function check(state: Subscription, query: Record<string, string>, method = "GET") {
  const url = new URL(state.callback);
  for (const [name, value] of Object.entries({ "hub.topic": state.topic, "hub.challenge": "ch4llenge", ...query })) url.searchParams.set(name, value);
  return new Request(url, { method });
}

const confirm = (state: Subscription, now = NOW) => handleVerification(check(state, { "hub.mode": "subscribe", "hub.lease_seconds": "3600" }), state, now);
const activeSubscription = () => confirm(subscribe().state).state!;
const answer = (status: number, headers: Record<string, string> = {}): FetchResult => ({
  ok: true, status, headers: new Headers(headers), bytes: new Uint8Array(), url: options.hub, redirects: [],
});

describe("asking to subscribe", () => {
  test("posts the callback, topic, mode, secret, and lease", () => {
    const { state, request } = subscribe(null, { leaseSeconds: 600 });
    expect(request).toMatchObject({ url: options.hub, method: "POST", followRedirects: false, headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(form(request.body)).toEqual({
      "hub.mode": "subscribe", "hub.topic": options.topic, "hub.callback": state.callback, "hub.secret": state.pending!.secret, "hub.lease_seconds": "600",
    });
    expect(state).toMatchObject({ v: 1, rev: 0, callback: `https://app.example.com/websub/${state.callbackId}` });
    expect(state.callbackId).toMatch(/^[0-9a-f]{64}$/);
    expect(state.pending!.secret).toMatch(/^[0-9a-f]{64}$/);
  });

  test("never reuses a callback or a secret between subscriptions", () => {
    const [a, b] = [subscribe().state, subscribe().state];
    expect(a.callbackId).not.toBe(b.callbackId);
    expect(a.pending!.secret).not.toBe(b.pending!.secret);
  });

  test("sends no secret to a plain HTTP hub", () => {
    const { state, request } = subscribe(null, { hub: "http://hub.example.com/" });
    expect(form(request.body)["hub.secret"]).toBeUndefined();
    expect(state.pending!.secret).toBeUndefined();
  });

  test("keeps the pending secret when a request is repeated", () => {
    const first = subscribe().state;
    expect(subscribe(first).state.pending!.secret).toBe(first.pending!.secret);
  });

  test("keeps the callback and the active secret while a renewal is pending", () => {
    const before = activeSubscription();
    const { state } = subscribe(before);
    expect(state).toMatchObject({ rev: before.rev + 1, callback: before.callback, active: before.active });
    expect(state.pending!.secret).not.toBe(before.active!.secret);
  });

  test.each([{ hub: "https://other-hub.example.com/" }, { topic: "https://example.com/other" }])("starts a new record for %o", (change) => {
    const before = activeSubscription();
    const { state } = subscribe(before, change);
    expect(state.rev).toBe(0);
    expect(state.callbackId).not.toBe(before.callbackId);
    expect(state.active).toBeUndefined();
  });

  test.each<[string, () => unknown]>([
    ["a relative topic", () => subscribe(null, { topic: "/feed" })],
    ["a hub that is not on the web", () => subscribe(null, { hub: "ftp://hub/" })],
    ["a lease of nothing", () => subscribe(null, { leaseSeconds: 0 })],
    ["an unknown state version", () => subscribe({ ...subscribe().state, v: 2 as 1 })],
    ["a pending part that is not an object", () => subscribe({ ...subscribe().state, pending: "x" as never })],
    ["a secret that is not text", () => subscribe({ ...subscribe().state, pending: { mode: "subscribe", requestedAt: NOW.toISOString(), secret: {} as never } })],
    ["a revision that cannot grow", () => subscribe({ ...subscribe().state, rev: Number.MAX_SAFE_INTEGER })],
    ["unsubscribing what has ended", () => prepareUnsubscribe({ ...activeSubscription(), ended: "denied" }, NOW)],
  ])("throws for %s", (_what, act) => {
    expect(act).toThrow(TypeError);
  });
});

describe("the hub's immediate answer", () => {
  const sent = () => subscribe().state;
  const record = (result: FetchResult, state = sent()) => recordHubResponse(state, state.rev, result);

  test.each([202, 204, 429, 500, 503])("returns the very state it was given after %i, so a caller can skip the save", (status) => {
    const state = sent();
    expect(record(answer(status), state).state).toBe(state);
  });

  test.each<[string, FetchResult]>([
    ["a timeout", { ok: false, reason: "timeout", url: options.hub }],
    ["a network failure", { ok: false, reason: "network", url: options.hub }],
    ["a redirect", answer(307, { location: "/v2" })],
  ])("returns the very state it was given after %s", (_what, result) => {
    const state = sent();
    expect(record(result, state).state).toBe(state);
  });

  test.each([202, 204])("waits for the check after %i", (status) => {
    expect(record(answer(status))).toMatchObject({ next: "await", state: { rev: 0 } });
  });

  test.each([429, 500, 503])("retries after %i, keeping the request pending", (status) => {
    expect(record(answer(status))).toMatchObject({ next: "retry", state: { pending: { mode: "subscribe" } } });
  });

  test.each([400, 403, 404, 301])("gives up after %i", (status) => {
    const result = record(answer(status, { location: "https://new.example.com/" }));
    expect(result).toMatchObject({ next: "failed", state: { rev: 1 } });
    expect(result.state.pending).toBeUndefined();
  });

  test.each([[307, false], [308, true]])("offers the redirect of a %i", (status, permanent) => {
    expect(record(answer(status, { location: "/v2" }))).toMatchObject({ next: "retry", redirect: { url: "https://hub.example.com/v2", permanent } });
  });

  test.each<[string, () => Subscription]>([
    ["a subscribe", sent],
    ["an unsubscribe", () => prepareUnsubscribe(activeSubscription(), NOW).state],
  ])("gives up rather than follow %s from HTTPS to plain HTTP", (_what, make) => {
    expect(record(answer(307, { location: "http://hub.example.com/" }), make()).next).toBe("failed");
  });

  test.each([["timeout", "retry"], ["network", "retry"], ["blocked", "failed"]] as const)("after a %s failure says %s", (reason, next) => {
    expect(record({ ok: false, reason, url: options.hub }).next).toBe(next);
  });

  test("changes nothing when the check arrived first", () => {
    const before = sent();
    const verified = confirm(before).state!;
    const outcome = recordHubResponse(verified, before.rev, answer(400));
    expect(outcome.next).toBe("await");
    expect(outcome.state).toBe(verified);
  });
});

describe("the hub's checks", () => {
  test("echoes the challenge as inert bytes and activates the subscription", async () => {
    const pending = subscribe().state;
    const result = confirm(pending);
    expect(result.response.status).toBe(200);
    expect(await result.response.text()).toBe("ch4llenge");
    expect(Object.fromEntries(result.response.headers)).toMatchObject({ "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
    expect(result.state).toMatchObject({ rev: 1, active: { secret: pending.pending!.secret, expiresAt: "2026-03-01T01:00:00.000Z" } });
    expect(result.state!.pending).toBeUndefined();
  });

  const lease = (state: Subscription, seconds: string) =>
    handleVerification(check(state, { "hub.mode": "subscribe", "hub.lease_seconds": seconds }), state, NOW);

  test.each([["31536000", "2026-03-01T01:00:00.000Z"], ["60", "2026-03-01T00:01:00.000Z"]])(
    "lets an unasked check with a lease of %s shorten the lease but not extend it",
    (seconds, expiresAt) => {
      const active = activeSubscription();
      expect(lease(active, seconds)).toMatchObject({ event: "verified", state: { active: { secret: active.active!.secret, expiresAt } } });
    },
  );

  test("keeps the replaced secret when a renewal is confirmed", () => {
    const before = activeSubscription();
    const renewed = confirm(subscribe(before).state).state!;
    expect(renewed.replaced).toEqual({ secret: before.active!.secret, until: before.active!.expiresAt });
    expect(renewed.active!.secret).not.toBe(before.active!.secret);
  });

  test("believes no lease longer than a year", () => {
    const state = subscribe().state;
    const result = handleVerification(check(state, { "hub.mode": "subscribe", "hub.lease_seconds": "9999999999" }), state, NOW);
    expect(result.state!.active!.expiresAt).toBe("2027-03-01T00:00:00.000Z");
  });

  const refusals: [string, () => [Subscription | null, Request]][] = [
    ["no subscription", () => [null, check(subscribe().state, { "hub.mode": "subscribe", "hub.lease_seconds": "1" })]],
    ["another topic", () => pair({ "hub.mode": "subscribe", "hub.lease_seconds": "1", "hub.topic": "https://example.com/x" })],
    ["a mode nobody asked for", () => pair({ "hub.mode": "unsubscribe" })],
    ["an unknown mode", () => pair({ "hub.mode": "publish" })],
    ["a challenge with markup", () => pair({ "hub.mode": "subscribe", "hub.lease_seconds": "1", "hub.challenge": "<script>" })],
    ["an endless challenge", () => pair({ "hub.mode": "subscribe", "hub.lease_seconds": "1", "hub.challenge": "a".repeat(1025) })],
    ["no lease", () => pair({ "hub.mode": "subscribe" })],
    ["a lease that is not a number", () => pair({ "hub.mode": "subscribe", "hub.lease_seconds": "1e9" })],
    ["a POST", () => { const s = subscribe().state; return [s, check(s, { "hub.mode": "subscribe", "hub.lease_seconds": "1" }, "POST")]; }],
    ["a repeated parameter", () => { const s = subscribe().state; return [s, new Request(`${check(s, { "hub.mode": "subscribe", "hub.lease_seconds": "1" }).url}&hub.challenge=b`)]; }],
    ["a lapsed subscription nobody is renewing", () => { const s = { ...activeSubscription(), active: { confirmedAt: "2026-01-01T00:00:00.000Z", expiresAt: "2026-02-01T00:00:00.000Z" } }; return [s, check(s, { "hub.mode": "subscribe", "hub.lease_seconds": "1" })]; }],
    ["a subscribe check while leaving", () => { const s = prepareUnsubscribe(activeSubscription(), NOW).state; return [s, check(s, { "hub.mode": "subscribe", "hub.lease_seconds": "1" })]; }],
  ];
  function pair(query: Record<string, string>): [Subscription, Request] {
    const state = subscribe().state;
    return [state, check(state, query)];
  }

  test.each(refusals)("refuses %s", async (_what, make) => {
    const [state, request] = make();
    const result = handleVerification(request, state, NOW);
    expect(result).toMatchObject({ event: "refused", state });
    expect(result.response.status).toBe(404);
    expect(await result.response.text()).toBe("");
  });

  test("ends the subscription once an unsubscribe is confirmed, and confirms it again", () => {
    const leaving = prepareUnsubscribe(activeSubscription(), NOW).state;
    const first = handleVerification(check(leaving, { "hub.mode": "unsubscribe" }), leaving, NOW);
    expect(first).toMatchObject({ event: "unsubscribed", state: { ended: "unsubscribed" } });
    expect(first.state!.active).toBeUndefined();
    const again = handleVerification(check(leaving, { "hub.mode": "unsubscribe" }), first.state, NOW);
    expect(again).toMatchObject({ event: "unsubscribed", state: first.state });
  });

  test("ends the subscription when the hub denies it", () => {
    const active = activeSubscription();
    const result = handleVerification(check(active, { "hub.mode": "denied", "hub.reason": "no" }), active, NOW);
    expect(result).toMatchObject({ event: "denied", state: { ended: "denied", rev: active.rev + 1 } });
    expect(result.response.status).toBe(200);
    expect(result.state!.active).toBeUndefined();
  });

  test.each<[string, (renewing: Subscription) => Subscription]>([
    ["a repeat the hub rejects", (renewing) => recordHubResponse(renewing, renewing.rev, answer(400)).state],
    ["an unsubscribe", (renewing) => prepareUnsubscribe(renewing, NOW).state],
  ])("keeps a secret the hub may hold after %s", (_what, drop) => {
    const renewing = subscribe(activeSubscription()).state;
    expect(drop(renewing).abandoned).toEqual([{ secret: renewing.pending!.secret, until: "2026-03-31T00:00:00.000Z" }]);
  });

  test("does not call a denied subscription unsubscribed", () => {
    const denied = { ...activeSubscription(), ended: "denied" as const };
    expect(handleVerification(check(denied, { "hub.mode": "unsubscribe" }), denied, NOW).event).toBe("refused");
  });

  test("does not revive an ended subscription", () => {
    const denied = { ...activeSubscription(), ended: "denied" as const };
    expect(confirm(denied).event).toBe("refused");
  });
});

describe("saving after the hub's immediate answer", () => {
  /** A caller's storage as the README describes it, for writes that replace a record: one throws unless the stored revision is the expected one. */
  function revisionCheckedStore(first: Subscription) {
    let stored = first;
    return {
      load: () => stored,
      save(next: Subscription, { onlyIfRevisionIs }: { onlyIfRevisionIs: number }) {
        if (stored.rev !== onlyIfRevisionIs) throw new Error("the revision moved on");
        stored = next;
      },
    };
  }

  test("a write conditional on the loaded revision keeps a check that arrived after the load", () => {
    const sent = subscribe().state;
    const store = revisionCheckedStore(sent);
    const loaded = store.load();
    // Meanwhile the hub's check arrives and is saved.
    const confirmed = confirm(loaded).state!;
    store.save(confirmed, { onlyIfRevisionIs: loaded.rev });
    expect(confirmed.rev).toBeGreaterThan(loaded.rev);
    const recorded = recordHubResponse(loaded, sent.rev, answer(400));
    expect(() => store.save(recorded.state, { onlyIfRevisionIs: loaded.rev })).toThrow("the revision moved on");
    expect(store.load().active).toBeDefined();
  });
});
