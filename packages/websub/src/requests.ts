// What the subscriber sends to a hub, and what the hub answers straight away.

import type { FetchResult, OutboundRequest } from "@pubmahub/safe-fetch";
import { requireDate, requireSubscription, requireWebAddress, revise, type Subscription } from "./subscription.ts";

export interface SubscribeOptions {
  /** The feed's own address, as discovery gave it. */
  topic: string;
  hub: string;
  /** An address you serve; each subscription adds its own unguessable part. */
  callbackBase: string;
  leaseSeconds?: number;
}

export interface Prepared {
  /** Save this before sending: the hub may check before it answers. */
  state: Subscription;
  request: OutboundRequest;
}

export interface Recorded {
  state: Subscription;
  /** "await" the hub's check, "retry" the request later or at `redirect`, or give up. */
  next: "await" | "retry" | "failed";
  redirect?: { url: string; permanent: boolean };
}

const RANDOM_BYTES = 32;

/** 256 random bits in hexadecimal: 64 characters, within the 200 bytes a secret may take. */
function randomHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A secret sent over plain HTTP would be no secret. */
function mayCarrySecret(hub: string): boolean {
  return hub.startsWith("https:");
}

function newSubscription(topic: string, hub: string, callbackBase: string): Subscription {
  const base = new URL(requireWebAddress(callbackBase, "callbackBase"));
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  const callbackId = randomHex();
  const callback = new URL(callbackId, base).href;
  return { v: 1, rev: 0, callbackId, callback, topic, hub };
}

function formRequest(state: Subscription, fields: Record<string, string>): OutboundRequest {
  const body = new URLSearchParams({ "hub.callback": state.callback, "hub.topic": state.topic, ...fields });
  return {
    url: state.hub,
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    // A redirect is the caller's to follow, because the body may hold the secret.
    followRedirects: false,
  };
}

/**
 * Asks to start or renew a subscription. A renewal keeps the callback, so that one record
 * covers it. A new hub or topic, or an ended subscription, gets a new record at revision
 * zero; keep the old one until it ends. Throws a TypeError for a caller's mistake.
 */
export function prepareSubscribe(previous: Subscription | null, options: SubscribeOptions, now: Date): Prepared {
  requireDate(now);
  if (previous) requireSubscription(previous);
  const topic = requireWebAddress(options.topic, "topic");
  const hub = requireWebAddress(options.hub, "hub");
  const { leaseSeconds } = options;
  if (leaseSeconds !== undefined && (!Number.isSafeInteger(leaseSeconds) || leaseSeconds <= 0)) {
    throw new TypeError(`leaseSeconds must be a whole number above zero: ${leaseSeconds}`);
  }

  const secret = mayCarrySecret(hub) ? randomHex() : undefined;
  const pending = { mode: "subscribe" as const, requestedAt: now.toISOString(), ...(secret ? { secret } : {}) };
  const isRenewal = previous !== null && !previous.ended && previous.hub === hub && previous.topic === topic;
  const state = isRenewal ? revise(previous, { pending }) : { ...newSubscription(topic, hub, options.callbackBase), pending };
  const request = formRequest(state, {
    "hub.mode": "subscribe",
    ...(secret ? { "hub.secret": secret } : {}),
    ...(leaseSeconds === undefined ? {} : { "hub.lease_seconds": String(leaseSeconds) }),
  });
  return { state, request };
}

/** Asks to stop. The subscription stays as it is until the hub's check confirms. */
export function prepareUnsubscribe(state: Subscription, now: Date): Prepared {
  requireDate(now);
  requireSubscription(state);
  if (state.ended) throw new TypeError(`the subscription already ended: ${state.ended}`);
  const next = revise(state, { pending: { mode: "unsubscribe", requestedAt: now.toISOString() } });
  return { state: next, request: formRequest(next, { "hub.mode": "unsubscribe" }) };
}

function redirectOf(result: Extract<FetchResult, { ok: true }>): Recorded["redirect"] {
  if (result.status !== 307 && result.status !== 308) return undefined;
  const location = result.headers.get("location");
  const url = location === null ? null : URL.parse(location, result.url);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return undefined;
  return { url: url.href, permanent: result.status === 308 };
}

function givenUp(state: Subscription): Recorded {
  return { state: revise(state, {}, ["pending"]), next: "failed" };
}

/**
 * Records the hub's immediate answer to a request sent at revision `sentRev`. If the state
 * has moved on since, the answer is stale and changes nothing.
 */
export function recordSubscribeResponse(latest: Subscription, sentRev: number, result: FetchResult): Recorded {
  requireSubscription(latest);
  if (latest.rev !== sentRev || !latest.pending) return { state: latest, next: "await" };
  if (!result.ok) {
    // The hub may have received a request whose answer was lost, so it stays pending.
    return result.reason === "blocked" ? givenUp(latest) : { state: latest, next: "retry" };
  }
  if (result.status >= 200 && result.status < 300) return { state: latest, next: "await" };
  const redirect = redirectOf(result);
  if (redirect) {
    if (latest.pending.secret && !mayCarrySecret(redirect.url)) return givenUp(latest);
    return { state: latest, next: "retry", redirect };
  }
  const isTemporary = result.status === 429 || result.status >= 500;
  return isTemporary ? { state: latest, next: "retry" } : givenUp(latest);
}
