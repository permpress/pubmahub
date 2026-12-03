// The requests a hub sends to the callback to check or deny a subscription.

import { abandon, requireDate, requireSubscription, revise, type Lease, type Subscription } from "./subscription.ts";

export interface VerificationOutcome {
  /** Send this to the hub, after saving the state. */
  response: Response;
  state: Subscription | null;
  /**
   * "verified" and "unsubscribed": what was asked for is confirmed. "denied": the hub
   * ended the subscription. "refused": we answered 404 and changed nothing.
   */
  event: "verified" | "unsubscribed" | "denied" | "refused";
}

/** The characters a challenge may hold, and a length no real hub exceeds. */
const CHALLENGE = /^[+\-./0-9=A-Za-z_]{1,1024}$/;
const LEASE_SECONDS = /^[1-9]\d{0,9}$/;
/** No lease is believed for longer than a year. */
const LONGEST_LEASE_SECONDS = 31_536_000;

/** Echoed text is served as bytes that a browser will not interpret. */
function echo(challenge: string): Response {
  return new Response(challenge, {
    status: 200,
    headers: { "content-type": "application/octet-stream", "x-content-type-options": "nosniff", "cache-control": "no-store" },
  });
}

function refused(state: Subscription | null): VerificationOutcome {
  return { response: new Response(null, { status: 404 }), state, event: "refused" };
}

/** A parameter given exactly once. */
function onlyValue(query: URLSearchParams, name: string): string | undefined {
  const values = query.getAll(name);
  return values.length === 1 ? values[0] : undefined;
}

function leaseEnd(query: URLSearchParams, now: Date): string | undefined {
  const seconds = onlyValue(query, "hub.lease_seconds");
  if (seconds === undefined || !LEASE_SECONDS.test(seconds)) return undefined;
  return new Date(now.getTime() + Math.min(Number(seconds), LONGEST_LEASE_SECONDS) * 1000).toISOString();
}

const earlier = (a: string, b: string) => (Date.parse(a) <= Date.parse(b) ? a : b);

function leaseOf(secret: string | undefined, confirmedAt: string, expiresAt: string): Lease {
  return { confirmedAt, expiresAt, ...(secret ? { secret } : {}) };
}

/** The hub confirms what was asked for. A replaced secret is kept while its lease would run. */
function accept(state: Subscription, expiresAt: string, now: Date): Subscription {
  const secret = state.pending?.secret;
  const replaced = state.active?.secret;
  const abandoned = replaced && replaced !== secret ? { abandoned: abandon(state, replaced, state.active!.expiresAt) } : {};
  return revise(state, { active: leaseOf(secret, now.toISOString(), expiresAt), ...abandoned }, ["pending"]);
}

/**
 * The hub checks a running subscription that nothing was asked about. Anyone who knows the
 * callback could send this, so it may shorten the lease we believe but never extend it.
 */
function reconfirm(state: Subscription, active: Lease, expiresAt: string): Subscription {
  const shortest = earlier(active.expiresAt, expiresAt);
  return shortest === active.expiresAt ? state : revise(state, { active: leaseOf(active.secret, active.confirmedAt, shortest) });
}

function confirmSubscribe(state: Subscription, query: URLSearchParams, challenge: string, now: Date): VerificationOutcome {
  const expiresAt = leaseEnd(query, now);
  // The specification requires a lease; without one there is nothing to hold the hub to.
  if (!expiresAt || state.ended || state.pending?.mode === "unsubscribe") return refused(state);
  const confirmed = (next: Subscription): VerificationOutcome => ({ response: echo(challenge), state: next, event: "verified" });
  if (state.pending) return confirmed(accept(state, expiresAt, now));
  const { active } = state;
  // A lapsed subscription nobody is renewing is not revived.
  if (!active || Date.parse(active.expiresAt) <= now.getTime()) return refused(state);
  return confirmed(reconfirm(state, active, expiresAt));
}

function confirmUnsubscribe(state: Subscription, challenge: string): VerificationOutcome {
  const confirmed = (next: Subscription): VerificationOutcome => ({ response: echo(challenge), state: next, event: "unsubscribed" });
  // A hub that missed the first confirmation asks again.
  if (state.ended === "unsubscribed") return confirmed(state);
  if (state.ended || state.pending?.mode !== "unsubscribe") return refused(state);
  return confirmed(revise(state, { ended: "unsubscribed" }, ["active", "pending", "abandoned"]));
}

function recordDenial(state: Subscription): VerificationOutcome {
  const next = state.ended === "denied" ? state : revise(state, { ended: "denied" }, ["active", "pending", "abandoned"]);
  return { response: new Response(null, { status: 200 }), state: next, event: "denied" };
}

/**
 * Answers a hub's GET on the callback. `state` is the subscription your route found for
 * that callback, or null. A denial naming the topic is always accepted and ends the
 * subscription. A check of a change that was not asked for gets a 404. Save a changed
 * state before sending the response; if saving fails, answer with a server error instead.
 */
export function handleVerification(request: Request, state: Subscription | null, now: Date): VerificationOutcome {
  requireDate(now);
  if (state === null) return refused(null);
  requireSubscription(state);
  const query = new URL(request.url).searchParams;
  if (request.method !== "GET" || onlyValue(query, "hub.topic") !== state.topic) return refused(state);

  const mode = onlyValue(query, "hub.mode");
  if (mode === "denied") return recordDenial(state);
  const challenge = onlyValue(query, "hub.challenge");
  if (challenge === undefined || !CHALLENGE.test(challenge)) return refused(state);
  if (mode === "subscribe") return confirmSubscribe(state, query, challenge, now);
  if (mode === "unsubscribe") return confirmUnsubscribe(state, challenge);
  return refused(state);
}
