// Plays publisher and subscriber at once: it serves a small feed that names a real hub,
// subscribes to it, and records what the hub sends back. One Durable Object holds it all,
// so that the hub's check sees the state saved a moment before.

import { parseFeed } from "@pubmahub/feeds";
import { safeFetch, type Net, type OutboundRequest } from "@pubmahub/safe-fetch";
import { workersTransport } from "@pubmahub/safe-fetch/workers";
import { handleDelivery, handleVerification, prepareSubscribe, prepareUnsubscribe, recordHubResponse, type Subscription } from "@pubmahub/websub";
import type { Env, Storage } from "./platform.js";
import { probe } from "./probe.ts";

const LOG_LIMIT = 100;
const LEASE_SECONDS = 3600;
const MAX_DELIVERY_BYTES = 200_000;

const net = (): Net => ({ transport: workersTransport(), maxBytes: 100_000, timeoutMs: 20_000, maxRedirects: 0, userAgent: "pubmahub-live-test/0.1" });

/** Compares digests, so that timing says nothing about the token. */
async function isAuthorised(request: Request, token: string): Promise<boolean> {
  if (!token) return false;
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [given, expected] = await Promise.all([digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${token}`)]);
  return given.reduce((difference, byte, i) => difference | (byte ^ expected[i]!), 0) === 0;
}

/** The subscription without anything that would let a reader of the output act on it. */
function redacted(state: Subscription | undefined) {
  if (!state) return null;
  const { rev, topic, hub, active, pending, replaced, abandoned, leaving, setbacks, ended } = state;
  return {
    rev, topic, hub, leaving, setbacks, ended,
    active: active && { signed: Boolean(active.secret), confirmedAt: active.confirmedAt, expiresAt: active.expiresAt },
    pending: pending && { mode: pending.mode, requestedAt: pending.requestedAt },
    replacedSecrets: (replaced ? 1 : 0) + (abandoned?.length ?? 0),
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
    if (url.pathname.startsWith("/websub/")) return this.callback(request, url.pathname.slice("/websub/".length));
    if (!(await isAuthorised(request, this.env.CONTROL_TOKEN))) return new Response("not found", { status: 404 });
    if (url.pathname === "/control/status") return this.status();
    if (request.method !== "POST") return new Response("not found", { status: 404 });
    if (url.pathname === "/control/subscribe") return this.subscribe(url.origin);
    if (url.pathname === "/control/unsubscribe") return this.unsubscribe();
    if (url.pathname === "/control/publish") return this.publish(url.origin);
    if (url.pathname === "/control/probe") return Response.json(await probe(net()));
    return new Response("not found", { status: 404 });
  }

  private async serveFeed(origin: string): Promise<Response> {
    const entries = (await this.storage.get<string[]>("entries")) ?? [new Date(0).toISOString()];
    const items = entries.map((time, i) => `<entry><id>urn:pubmahub:live-test:${i}</id><title>Test entry ${i}</title><updated>${time}</updated></entry>`);
    const feed = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>${origin}/feed</id><title>pubmahub live test</title><updated>${entries.at(-1)}</updated><link rel="hub" href="${this.env.HUB}"/><link rel="self" href="${origin}/feed"/>${items.reverse().join("")}</feed>`;
    const link = `<${this.env.HUB}>; rel="hub", <${origin}/feed>; rel="self"`;
    return new Response(feed, { headers: { "content-type": "application/atom+xml; charset=utf-8", link, "cache-control": "no-store" } });
  }

  private async callback(request: Request, callbackId: string): Promise<Response> {
    const stored = await this.storage.get<Subscription>("subscription");
    const state = stored?.callbackId === callbackId ? stored : null;
    if (request.method === "GET") {
      const outcome = handleVerification(request, state, new Date());
      if (outcome.state && outcome.state !== state) await this.storage.put("subscription", outcome.state);
      const query = new URL(request.url).searchParams;
      await this.note("check", { event: outcome.event, mode: query.get("hub.mode"), lease: query.get("hub.lease_seconds"), status: outcome.response.status });
      return outcome.response;
    }
    const signatureMethod = request.headers.get("x-hub-signature")?.split("=")[0] ?? null;
    const { response, result } = await handleDelivery(request, state, new Date(), { maxBytes: MAX_DELIVERY_BYTES });
    const summary: Record<string, unknown> = { kind: result.kind, signatureMethod, status: response.status };
    if (result.kind !== "delivery") summary["reason"] = result.reason;
    else {
      const parsed = await parseFeed({ bytes: result.bytes, url: state!.topic });
      summary["bytes"] = result.bytes.byteLength;
      summary["items"] = parsed.ok ? parsed.items.map((item) => item.id) : parsed.error;
    }
    await this.note("delivery", summary);
    return response;
  }

  private async subscribe(origin: string): Promise<Response> {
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
    const result = await safeFetch(request, net());
    const latest = (await this.storage.get<Subscription>("subscription"))!;
    const outcome = recordHubResponse(latest, state.rev, result);
    if (outcome.state !== latest) await this.storage.put("subscription", outcome.state);
    const summary = { next: outcome.next, status: result.ok ? result.status : result.reason };
    await this.note(what, summary);
    return Response.json(summary);
  }

  private async publish(origin: string): Promise<Response> {
    const entries = (await this.storage.get<string[]>("entries")) ?? [new Date(0).toISOString()];
    await this.storage.put("entries", [...entries, new Date().toISOString()]);
    const body = new URLSearchParams({ "hub.mode": "publish", "hub.url": `${origin}/feed` }).toString();
    const result = await safeFetch({ url: this.env.HUB, method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, followRedirects: false }, net());
    const summary = { status: result.ok ? result.status : result.reason };
    await this.note("publish", summary);
    return Response.json(summary);
  }

  private async note(what: string, details: Record<string, unknown>): Promise<void> {
    const log = (await this.storage.get<unknown[]>("log")) ?? [];
    await this.storage.put("log", [...log, { at: new Date().toISOString(), what, ...details }].slice(-LOG_LIMIT));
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
