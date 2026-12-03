// Nothing here sets a timer: call these when your scheduler looks at a subscription.

import { dropPending, requireDate, requireSubscription, type Subscription } from "./subscription.ts";

/** A hub that has not checked within this long is not going to. */
export const PENDING_TIMEOUT_MS = 24 * 3_600_000;

/**
 * True from halfway through the confirmed lease, including after it has lapsed. False
 * while a change is pending, while a failed attempt is waiting its turn, and for a
 * subscription that was never confirmed, that you are leaving, or that has ended.
 */
export function needsRenewal(state: Subscription, now: Date): boolean {
  requireDate(now);
  requireSubscription(state);
  const { active, pending, leaving, setbacks, ended } = state;
  if (ended || leaving || pending || !active) return false;
  if (setbacks && now.getTime() < Date.parse(setbacks.retryAt)) return false;
  const confirmed = Date.parse(active.confirmedAt);
  const halfway = confirmed + (Date.parse(active.expiresAt) - confirmed) / 2;
  return now.getTime() >= halfway;
}

/**
 * Gives up on a change the hub never checked. What is active stays. Returns the same
 * state when nothing is due; otherwise save the new one.
 */
export function expirePending(state: Subscription, now: Date): Subscription {
  requireDate(now);
  requireSubscription(state);
  const { pending } = state;
  if (!pending || now.getTime() - Date.parse(pending.requestedAt) < PENDING_TIMEOUT_MS) return state;
  return dropPending(state);
}
