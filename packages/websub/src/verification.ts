// The requests a hub sends to the callback to check or refuse a subscription.

import { requireDate, requireSubscription, revise, type Subscription } from "./subscription.ts";

export interface VerificationOutcome {
  /** Send this to the hub, after saving the state. */
  response: Response;
  state: Subscription | null;
  event: "verified" | "unsubscribed" | "denied" | "refused";
}

/** The characters a challenge may hold, and a length no real hub exceeds. */
const CHALLENGE = /^[+\-./0-9=A-Za-z_]{1,1024}$/;
const LEASE = /^[1-9]\d{0,9}$/;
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
function single(query: URLSearchParams, name: string): string | undefined {
  const values = query.getAll(name);
  return values.length === 1 ? values[0] : undefined;
}

function leaseEnd(query: URLSearchParams, now: Date): string | undefined {
  const seconds = single(query, "hub.lease_seconds");
  if (seconds === undefined || !LEASE.test(seconds)) return undefined;
  return new Date(now.getTime() + Math.min(Number(seconds), LONGEST_LEASE_SECONDS) * 1000).toISOString();
}

/** The secret deliveries will be signed with, if this confirmation of a subscription is wanted. */
function confirmable(state: Subscription, now: Date): { secret?: string } | undefined {
  if (state.ended || state.pending?.mode === "unsubscribe") return undefined;
  if (state.pending) return state.pending;
  // A hub may check a running subscription again; one that has lapsed is not revived.
  return state.active && Date.parse(state.active.expiresAt) > now.getTime() ? state.active : undefined;
}

function confirmSubscribe(state: Subscription, query: URLSearchParams, challenge: string, now: Date): VerificationOutcome {
  const wanted = confirmable(state, now);
  const expiresAt = leaseEnd(query, now);
  if (!wanted || !expiresAt) return refused(state);
  const active = { expiresAt, ...(wanted.secret ? { secret: wanted.secret } : {}) };
  return { response: echo(challenge), state: revise(state, { active }, ["pending"]), event: "verified" };
}

function confirmUnsubscribe(state: Subscription, challenge: string): VerificationOutcome {
  // A hub that missed the first confirmation asks again.
  if (state.ended) return { response: echo(challenge), state, event: "unsubscribed" };
  if (state.pending?.mode !== "unsubscribe") return refused(state);
  const ended = revise(state, { ended: "unsubscribed" }, ["active", "pending"]);
  return { response: echo(challenge), state: ended, event: "unsubscribed" };
}

function deny(state: Subscription): VerificationOutcome {
  const next = state.ended === "denied" ? state : revise(state, { ended: "denied" }, ["active", "pending"]);
  return { response: new Response(null, { status: 200 }), state: next, event: "denied" };
}

/**
 * Answers a hub's GET on the callback. `state` is the subscription your route found for
 * that callback, or null. Anything not asked for gets a 404. Save a changed state before
 * sending the response; if saving fails, answer with a server error instead.
 */
export function handleVerification(request: Request, state: Subscription | null, now: Date): VerificationOutcome {
  requireDate(now);
  if (state === null) return refused(null);
  requireSubscription(state);
  const query = new URL(request.url).searchParams;
  if (request.method !== "GET" || single(query, "hub.topic") !== state.topic) return refused(state);

  const mode = single(query, "hub.mode");
  if (mode === "denied") return deny(state);
  const challenge = single(query, "hub.challenge");
  if (challenge === undefined || !CHALLENGE.test(challenge)) return refused(state);
  if (mode === "subscribe") return confirmSubscribe(state, query, challenge, now);
  if (mode === "unsubscribe") return confirmUnsubscribe(state, challenge);
  return refused(state);
}
