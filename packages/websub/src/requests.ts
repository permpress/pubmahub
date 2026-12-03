// What the subscriber sends to a hub, and what the hub answers straight away.

import type { FetchResult, OutboundRequest } from "@pubmahub/safe-fetch";
import { abandonPending, dropPending, requireDate, requireSubscription, requireWebAddress, revise, type PendingChange, type Subscription } from "./subscription.ts";

export interface SubscribeOptions {
  /** The feed's own address, as discovery gave it. */
  topic: string;
  hub: string;
  /** An address you serve; each new subscription adds its own unguessable part. */
  callbackBase: string;
  leaseSeconds?: number;
}

export interface PreparedRequest {
  /** Save this before sending: the hub may check before it answers. */
  state: Subscription;
  request: OutboundRequest;
}

export interface HubResponseOutcome {
  /** The very object you passed in when nothing changed; otherwise a new revision to save. */
  state: Subscription;
  /**
   * "await": nothing to do now, because the hub's check is due or this answer is stale.
   * "retry": send again later, or now to `redirect.url`. "failed": the pending change
   * was dropped.
   */
  next: "await" | "retry" | "failed";
  /**
   * Send the same request to `url`, and record its answer with the same `sentRev`. Limit
   * how many you follow. `permanent` suggests using this hub when you next subscribe.
   */
  redirect?: { url: string; permanent: boolean };
}

const RANDOM_BYTES = 32;

/** 256 random bits in hexadecimal: 64 characters, within the 200 bytes a secret may take. */
function randomHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Secrets and callbacks sent over plain HTTP can be read on the way. */
function isEncrypted(address: string): boolean {
  return address.startsWith("https:");
}

function newSubscription(topic: string, hub: string, callbackBase: URL): Subscription {
  const base = new URL(callbackBase);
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
 * The secret to ask for. A repeated request keeps the one already pending, because the
 * hub's check does not say which request it answers.
 */
function secretFor(hub: string, continued: Subscription | null): string | undefined {
  if (!isEncrypted(hub)) return undefined;
  if (continued?.pending?.mode === "subscribe" && continued.pending.secret) return continued.pending.secret;
  return randomHex();
}

/**
 * Asks to start or renew a subscription. A renewal keeps the record and its callback, and
 * ignores a changed `callbackBase`. A new hub or topic, or an ended subscription, gets a
 * new record at revision zero; unsubscribe a live old one and keep it until that is
 * confirmed. Throws a TypeError for a caller's mistake.
 */
export function prepareSubscribe(previous: Subscription | null, options: SubscribeOptions, now: Date): PreparedRequest {
  requireDate(now);
  if (previous) requireSubscription(previous);
  const topic = requireWebAddress(options.topic, "topic");
  const hub = requireWebAddress(options.hub, "hub");
  const callbackBase = new URL(requireWebAddress(options.callbackBase, "callbackBase"));
  const { leaseSeconds } = options;
  if (leaseSeconds !== undefined && (!Number.isSafeInteger(leaseSeconds) || leaseSeconds <= 0)) {
    throw new TypeError(`leaseSeconds must be a whole number above zero: ${leaseSeconds}`);
  }

  const isRenewal = previous !== null && !previous.ended && previous.hub === hub && previous.topic === topic;
  const secret = secretFor(hub, isRenewal ? previous : null);
  const pending: PendingChange = { mode: "subscribe", requestedAt: now.toISOString(), ...(secret ? { secret } : {}) };
  // Asking to subscribe again withdraws an earlier wish to leave.
  const state = isRenewal ? revise(previous, { pending }, ["leaving"]) : { ...newSubscription(topic, hub, callbackBase), pending };
  const request = formRequest(state, {
    "hub.mode": "subscribe",
    ...(secret ? { "hub.secret": secret } : {}),
    ...(leaseSeconds === undefined ? {} : { "hub.lease_seconds": String(leaseSeconds) }),
  });
  return { state, request };
}

/** Asks to stop. The subscription stays as it is until the hub's check confirms. */
export function prepareUnsubscribe(state: Subscription, now: Date): PreparedRequest {
  requireDate(now);
  requireSubscription(state);
  if (state.ended) throw new TypeError(`the subscription already ended: ${state.ended}`);
  const next = revise(state, { ...abandonPending(state), leaving: true, pending: { mode: "unsubscribe", requestedAt: now.toISOString() } });
  return { state: next, request: formRequest(next, { "hub.mode": "unsubscribe" }) };
}

/** Only 307 and 308 count: they ask for the same method and body elsewhere. */
function redirectOf(result: Extract<FetchResult, { ok: true }>): HubResponseOutcome["redirect"] {
  if (result.status !== 307 && result.status !== 308) return undefined;
  const location = result.headers.get("location");
  const url = location === null ? null : URL.parse(location, result.url);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return undefined;
  return { url: url.href, permanent: result.status === 308 };
}

function givenUp(state: Subscription): HubResponseOutcome {
  return { state: dropPending(state), next: "failed" };
}

/**
 * Records the hub's immediate answer to a subscribe or unsubscribe request sent at
 * revision `sentRev`. If the state has moved on since, the answer changes nothing.
 */
export function recordHubResponse(latest: Subscription, sentRev: number, result: FetchResult): HubResponseOutcome {
  requireSubscription(latest);
  if (latest.rev !== sentRev || !latest.pending) return { state: latest, next: "await" };
  if (!result.ok) {
    // The hub may have received a request whose answer was lost, so it stays pending.
    return result.reason === "blocked" ? givenUp(latest) : { state: latest, next: "retry" };
  }
  if (result.status >= 200 && result.status < 300) return { state: latest, next: "await" };
  const redirect = redirectOf(result);
  if (redirect) {
    // Never follow a hub from HTTPS to plain HTTP: the body names the callback.
    if (isEncrypted(latest.hub) && !isEncrypted(redirect.url)) return givenUp(latest);
    return { state: latest, next: "retry", redirect };
  }
  const isTemporary = result.status === 429 || result.status >= 500;
  return isTemporary ? { state: latest, next: "retry" } : givenUp(latest);
}
