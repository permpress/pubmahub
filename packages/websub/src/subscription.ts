/** A secret and until when deliveries signed with it count. Times are ISO 8601. */
export interface Lease {
  secret?: string;
  expiresAt: string;
}

export interface PendingChange {
  mode: "subscribe" | "unsubscribe";
  secret?: string;
  requestedAt: string;
}

/** One subscription, as plain JSON that the caller stores under its `callbackId`. */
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
  active?: Lease;
  /** What was asked for and not yet confirmed. */
  pending?: PendingChange;
  /** A secret that was replaced, which the hub may still be using. */
  abandoned?: { secret: string; until: string };
  ended?: "denied" | "unsubscribed";
}

/** The next revision of `state`, with `changes` applied and the named parts removed. */
export function revise(
  state: Subscription,
  changes: Partial<Subscription>,
  removed: readonly ("active" | "pending" | "abandoned" | "ended")[] = [],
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

type Fields = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isOptionalText = (value: unknown) => value === undefined || isText(value);
const isTime = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));
const isAbsentOr = (value: unknown, matches: (fields: Fields) => boolean) =>
  value === undefined || (typeof value === "object" && value !== null && matches(value as Fields));

/** Stored state comes back from the caller's database, so every part of it is checked. */
export function requireSubscription(state: Subscription): void {
  if (state.v !== 1) throw new TypeError(`unknown subscription version: ${String(state.v)}`);
  // The next revision must still be a number that can be told from this one.
  if (!Number.isSafeInteger(state.rev) || state.rev < 0 || state.rev === Number.MAX_SAFE_INTEGER) {
    throw new TypeError("rev must be a whole number, zero or more");
  }
  if (![state.callbackId, state.callback, state.topic, state.hub].every(isText)) {
    throw new TypeError("the subscription is missing its callbackId, callback, topic, or hub");
  }
  const parts: [string, boolean][] = [
    ["active", isAbsentOr(state.active, (it) => isTime(it["expiresAt"]) && isOptionalText(it["secret"]))],
    ["pending", isAbsentOr(state.pending, (it) => (it["mode"] === "subscribe" || it["mode"] === "unsubscribe") && isTime(it["requestedAt"]) && isOptionalText(it["secret"]))],
    ["abandoned", isAbsentOr(state.abandoned, (it) => isText(it["secret"]) && isTime(it["until"]))],
    ["ended", state.ended === undefined || state.ended === "denied" || state.ended === "unsubscribed"],
  ];
  const broken = parts.find(([, isSound]) => !isSound);
  if (broken) throw new TypeError(`the subscription's ${broken[0]} part is malformed`);
}

export function requireDate(now: Date): void {
  if (Number.isNaN(now.getTime())) throw new TypeError("now is not a date");
}
