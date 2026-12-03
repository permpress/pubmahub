// Plays publisher and subscriber at once: it serves a small feed that names a real hub,
// subscribes to it, and records what the hub sends back. One Durable Object holds it all,
// so that the hub's check sees the state saved a moment before.

import { parseFeed } from "@pubmahub/feeds";
import { safeFetch, type Net, type OutboundRequest } from "@pubmahub/safe-fetch";
import { workersTransport } from "@pubmahub/safe-fetch/workers";
import { handleDelivery, handleVerification, prepareSubscribe, prepareUnsubscribe, recordHubResponse, type Subscription } from "@pubmahub/websub";
import type { Env, Storage } from "./platform.ts";
import { probe } from "./probe.ts";

const LOG_LIMIT = 100;
const LEASE_SECONDS = 3600;
const MAX_DELIVERY_BYTES = 200_000;
/** Anything a stranger sends is cut to this before it is kept. */
const KEPT_CHARS = 40;
const SIGNATURE_METHODS = new Set(["sha1", "sha256", "sha384", "sha512"]);

// Built per use: workersTransport() throws outside a flagged Worker, such as at import in tests.
const makeNet = (): Net => ({ transport: workersTransport(), maxBytes: 100_000, timeoutMs: 20_000, maxRedirects: 0, userAgent: "pubmahub-live-test/0.1" });

/** Compares digests, so that timing says nothing about the token. */
async function isAuthorised(request: Request, token: string): Promise<boolean> {
  if (!token) return false;
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [given, expected] = await Promise.all([digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${token}`)]);
  return given.reduce((difference, byte, i) => difference | (byte ^ expected[i]!), 0) === 0;
}

const cut = (value: string | null) => value?.slice(0, KEPT_CHARS) ?? null;

function signatureMethodOf(request: Request): string | null {
  const method = request.headers.get("x-hub-signature")?.split("=")[0];
  if (method === undefined) return null;
  return SIGNATURE_METHODS.has(method) ? method : "other";
}

/** The subscription without anything that would let a reader of the output act on it. */
function redacted(state: Subscription | undefined) {
  if (!state) return null;
  const { rev, topic, hub, active, pending, replaced, abandoned, leaving, setbacks, ended } = state;
  return {
    rev, topic, hub, leaving, setbacks, ended,
    active: active && { signed: Boolean(active.secret), confirmedAt: active.confirmedAt, expiresAt: active.expiresAt },
    pending: pending && { mode: pending.mode, requestedAt: pending.requestedAt },
    formerSecrets: (replaced ? 1 : 0) + (abandoned?.length ?? 0),
  };
}

export class Ledger {
  private readonly storage: Storage;
  private readonly env: Env;

  constructor(context: { storage: Storage }, env: Env) {
    this.storage = context.storage;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/feed") return this.serveFeed(url.origin);
    if (url.pathname.startsWith("/websub/")) return this.answerHub(request, url.pathname.slice("/websub/".length));
    if (!(await isAuthorised(request, this.env.CONTROL_TOKEN))) return new Response("not found", { status: 404 });
    if (url.pathname === "/control/status") return this.status();
    if (request.method !== "POST") return new Response("not found", { status: 404 });
    if (url.pathname === "/control/subscribe") return this.subscribe(url.origin);
    if (url.pathname === "/control/unsubscribe") return this.unsubscribe();
    if (url.pathname === "/control/publish") return this.publish(url.origin);
    if (url.pathname === "/control/probe") return Response.json(await probe(makeNet()));
    return new Response("not found", { status: 404 });
  }

  /** When each entry was published. The feed starts with one old entry. */
  private async entryTimes(): Promise<string[]> {
    return (await this.storage.get<string[]>("entries")) ?? [new Date(0).toISOString()];
  }

  private async serveFeed(origin: string): Promise<Response> {
    const times = await this.entryTimes();
    const entries = times.map((time, i) => `<entry><id>urn:pubmahub:live-test:${i}</id><title>Test entry ${i}</title><updated>${time}</updated></entry>`);
    const feed = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<feed xmlns="http://www.w3.org/2005/Atom">',
      `<id>${origin}/feed</id><title>pubmahub live test</title><updated>${times.at(-1)}</updated>`,
      `<link rel="hub" href="${this.env.HUB}"/><link rel="self" href="${origin}/feed"/>`,
      ...entries.toReversed(),
      "</feed>",
    ].join("");
    const link = `<${this.env.HUB}>; rel="hub", <${origin}/feed>; rel="self"`;
    return new Response(feed, { headers: { "content-type": "application/atom+xml; charset=utf-8", link, "cache-control": "no-store" } });
  }

  /** Answers a request on a callback. Only requests on our own callback are recorded. */
  private async answerHub(request: Request, callbackId: string): Promise<Response> {
    const stored = await this.storage.get<Subscription>("subscription");
    const state = stored?.callbackId === callbackId ? stored : null;
    if (request.method === "GET") {
      const outcome = handleVerification(request, state, new Date());
      if (state === null) return outcome.response;
      if (outcome.state && outcome.state !== state) await this.storage.put("subscription", outcome.state);
      const query = new URL(request.url).searchParams;
      await this.note("check", { event: outcome.event, mode: cut(query.get("hub.mode")), lease: cut(query.get("hub.lease_seconds")), status: outcome.response.status });
      return outcome.response;
    }
    const { response, result } = await handleDelivery(request, state, new Date(), { maxBytes: MAX_DELIVERY_BYTES });
    if (state === null) return response;
    const summary: Record<string, unknown> = { kind: result.kind, signatureMethod: signatureMethodOf(request), status: response.status };
    if (result.kind === "delivery") {
      const parsed = await parseFeed({ bytes: result.bytes, url: state.topic });
      summary["bytes"] = result.bytes.byteLength;
      summary["items"] = parsed.ok ? parsed.items.map((item) => item.id) : parsed.error;
    } else summary["reason"] = result.reason;
    await this.note("post", summary);
    return response;
  }

  private async subscribe(origin: string): Promise<Response> {
    // A new run must not be satisfied by what an earlier one recorded.
    await this.storage.put("log", []);
    const previous = (await this.storage.get<Subscription>("subscription")) ?? null;
    const options = { topic: `${origin}/feed`, hub: this.env.HUB, callbackBase: `${origin}/websub`, leaseSeconds: LEASE_SECONDS };
    const { state, request } = prepareSubscribe(previous, options, new Date());
    return this.send("subscribe", state, request);
  }

  private async unsubscribe(): Promise<Response> {
    const current = await this.storage.get<Subscription>("subscription");
    if (!current || current.ended) return Response.json({ error: "there is nothing to unsubscribe" }, { status: 409 });
    const { state, request } = prepareUnsubscribe(current, new Date());
    return this.send("unsubscribe", state, request);
  }

  /** Saves, sends, and records the hub's answer against the newest state. */
  private async send(what: string, state: Subscription, request: OutboundRequest): Promise<Response> {
    await this.storage.put("subscription", state);
    const result = await safeFetch(request, makeNet());
    const latest = (await this.storage.get<Subscription>("subscription"))!;
    const outcome = recordHubResponse(latest, state.rev, result);
    if (outcome.state !== latest) await this.storage.put("subscription", outcome.state);
    const summary = { next: outcome.next, status: result.ok ? result.status : result.reason };
    await this.note(what, summary);
    return Response.json(summary);
  }

  private async publish(origin: string): Promise<Response> {
    const times = await this.entryTimes();
    await this.storage.put("entries", [...times, new Date().toISOString()]);
    const body = new URLSearchParams({ "hub.mode": "publish", "hub.url": `${origin}/feed` }).toString();
    const result = await safeFetch({ url: this.env.HUB, method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, followRedirects: false }, makeNet());
    const summary = { status: result.ok ? result.status : result.reason, entry: `urn:pubmahub:live-test:${times.length}` };
    await this.note("publish", summary);
    return Response.json(summary);
  }

  /** Records for the status output. A failure here must not change what a hub is told. */
  private async note(what: string, details: Record<string, unknown>): Promise<void> {
    try {
      const log = (await this.storage.get<unknown[]>("log")) ?? [];
      await this.storage.put("log", [...log, { at: new Date().toISOString(), what, ...details }].slice(-LOG_LIMIT));
    } catch (error) {
      console.error("could not record", what, error);
    }
  }

  private async status(): Promise<Response> {
    return Response.json({ subscription: redacted(await this.storage.get<Subscription>("subscription")), log: (await this.storage.get<unknown[]>("log")) ?? [] });
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.LEDGER.get(env.LEDGER.idFromName("ledger")).fetch(request);
  },
};
