/** One subscription, as plain JSON that the caller stores under its callback. */
export interface Subscription {
  v: 1;
  /** Grows with every change. Save a new state only over the revision it came from. */
  rev: number;
  /** The unguessable last part of the callback address. */
  callbackId: string;
  callback: string;
  topic: string;
  hub: string;
  /** What the hub has confirmed. */
  active?: { secret?: string; expiresAt: string };
  /** What was asked for and not yet confirmed. */
  pending?: { mode: "subscribe" | "unsubscribe"; secret?: string; requestedAt: string };
  ended?: "denied" | "unsubscribed";
}

/** The next revision of `state`, with `changes` applied and the named parts removed. */
export function revise(
  state: Subscription,
  changes: Partial<Subscription>,
  removed: readonly ("active" | "pending" | "ended")[] = [],
): Subscription {
  const next = { ...state, ...changes, rev: state.rev + 1 };
  for (const part of removed) delete next[part];
  return next;
}

/** The normalised address, or a TypeError naming which one was wrong. */
export function requireWebAddress(value: string, what: string): string {
  const url = URL.parse(value);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new TypeError(`${what} must be an absolute http or https address: ${value.slice(0, 100)}`);
  }
  return url.href;
}

/** Stored state comes back from the caller's database, so its shape is checked. */
export function requireSubscription(state: Subscription): void {
  if (state.v !== 1) throw new TypeError(`unknown subscription version: ${String(state.v)}`);
  if (!Number.isSafeInteger(state.rev) || state.rev < 0) throw new TypeError("rev must be a whole number, zero or more");
  if (![state.callbackId, state.callback, state.topic, state.hub].every((value) => typeof value === "string" && value !== "")) {
    throw new TypeError("the subscription is missing its callback, topic, or hub");
  }
}

export function requireDate(now: Date): void {
  if (Number.isNaN(now.getTime())) throw new TypeError("now is not a date");
}
