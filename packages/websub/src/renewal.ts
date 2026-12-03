// Nothing here keeps time: call these when your scheduler looks at a subscription.

import { abandonPending, requireDate, requireSubscription, revise, type Subscription } from "./subscription.ts";

/** A hub that has not checked within this long is not going to. */
export const PENDING_TIMEOUT_MS = 24 * 3_600_000;

/**
 * True once half of the confirmed lease has passed, or all of it, and nothing is already
 * asked for. False for a subscription that was never confirmed or has ended.
 */
export function needsRenewal(state: Subscription, now: Date): boolean {
  requireDate(now);
  requireSubscription(state);
  const { active, pending, ended } = state;
  if (ended || pending || !active) return false;
  const confirmed = Date.parse(active.confirmedAt);
  const halfway = confirmed + (Date.parse(active.expiresAt) - confirmed) / 2;
  return now.getTime() >= halfway;
}

/**
 * Gives up on a change the hub never checked. What is active stays, and a secret that was
 * asked for stays acceptable for a time, in case the hub did take it. Returns the same
 * state when nothing is due; otherwise save the new one.
 */
export function expirePending(state: Subscription, now: Date): Subscription {
  requireDate(now);
  requireSubscription(state);
  const { pending } = state;
  if (!pending || now.getTime() - Date.parse(pending.requestedAt) < PENDING_TIMEOUT_MS) return state;
  return revise(state, abandonPending(state), ["pending"]);
}
