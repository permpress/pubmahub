/** What the hub confirmed. Times are ISO 8601. */
export interface Lease {
  secret?: string;
  /** When the hub confirmed the request that started this lease. A later unasked check keeps it. */
  confirmedAt: string;
  expiresAt: string;
}

/** A secret that is no longer active or asked for, which the hub may still sign with. */
export interface AbandonedSecret {
  secret: string;
  until: string;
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
  /** The secret the last confirmation replaced. */
  replaced?: AbandonedSecret;
  /** Secrets asked for in requests that were dropped. */
  abandoned?: AbandonedSecret[];
  /** Set once you ask to unsubscribe, so that nothing renews it while the hub has not agreed. */
  leaving?: true;
  /** Subscribe requests that failed or went unanswered since the last confirmation. */
  setbacks?: { count: number; retryAt: string };
  ended?: "denied" | "unsubscribed";
}

/** The next revision of `state`, with `changes` applied and the named parts removed. */
export function revise(
  state: Subscription,
  changes: Partial<Subscription>,
  removed: readonly ("active" | "pending" | "replaced" | "abandoned" | "leaving" | "setbacks" | "ended")[] = [],
): Subscription {
  const next = { ...state, ...changes, rev: state.rev + 1 };
  for (const part of removed) delete next[part];
  return next;
}

/** More than this many changes in flight at once is not a real subscription. */
const MOST_ABANDONED = 4;

/** The abandoned secrets of `state` with one more, keeping those that count longest. */
export function abandon(state: Subscription, secret: string, until: string): AbandonedSecret[] {
  const others = (state.abandoned ?? []).filter((other) => other.secret !== secret);
  const all = [{ secret, until }, ...others];
  return all.sort((a, b) => Date.parse(b.until) - Date.parse(a.until)).slice(0, MOST_ABANDONED);
}

/** Longer than the ten days the specification suggests for a lease. */
const UNANSWERED_SECRET_MS = 30 * 24 * 3_600_000;

/**
 * The abandoned secrets to keep when a pending change is dropped or overwritten: the hub may have received
 * it, so its secret may yet be used.
 */
export function abandonPending(state: Subscription): { abandoned?: AbandonedSecret[] } {
  const { pending } = state;
  if (!pending?.secret) return {};
  const until = new Date(Date.parse(pending.requestedAt) + UNANSWERED_SECRET_MS).toISOString();
  return { abandoned: abandon(state, pending.secret, until) };
}

const FIRST_WAIT_MS = 5 * 60_000;
const LONGEST_WAIT_MS = 24 * 3_600_000;
const SHORTEST_CAP_MS = 60_000;

/**
 * When to try subscribing again: the wait doubles with each setback, up to a day, and for
 * a short lease up to an eighth of it, so that a few attempts fit before it lapses.
 */
function setbackAfter(state: Subscription, requestedAt: string): NonNullable<Subscription["setbacks"]> {
  const count = (state.setbacks?.count ?? 0) + 1;
  const leaseMs = state.active ? Date.parse(state.active.expiresAt) - Date.parse(state.active.confirmedAt) : Number.POSITIVE_INFINITY;
  const cap = Math.min(LONGEST_WAIT_MS, Math.max(SHORTEST_CAP_MS, leaseMs / 8));
  const waitMs = Math.min(cap, FIRST_WAIT_MS * 2 ** (count - 1));
  return { count, retryAt: new Date(Date.parse(requestedAt) + waitMs).toISOString() };
}

/**
 * Gives up on the pending change. Its secret stays acceptable, in case the hub took it,
 * and a failed subscribe delays the next renewal.
 */
export function dropPending(state: Subscription): Subscription {
  const { pending } = state;
  const setback = pending?.mode === "subscribe" ? { setbacks: setbackAfter(state, pending.requestedAt) } : {};
  return revise(state, { ...abandonPending(state), ...setback }, ["pending"]);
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
    ["active", isAbsentOr(state.active, (it) => isTime(it["confirmedAt"]) && isTime(it["expiresAt"]) && isOptionalText(it["secret"]))],
    ["pending", isAbsentOr(state.pending, (it) => (it["mode"] === "subscribe" || it["mode"] === "unsubscribe") && isTime(it["requestedAt"]) && isOptionalText(it["secret"]))],
    ["replaced", isAbsentOr(state.replaced, (it) => isText(it["secret"]) && isTime(it["until"]))],
    ["abandoned", state.abandoned === undefined || (Array.isArray(state.abandoned) && state.abandoned.every((one) => isText(one?.secret) && isTime(one?.until)))],
    ["leaving", state.leaving === undefined || state.leaving === true],
    ["setbacks", isAbsentOr(state.setbacks, (it) => Number.isSafeInteger(it["count"]) && (it["count"] as number) > 0 && isTime(it["retryAt"]))],
    ["ended", state.ended === undefined || state.ended === "denied" || state.ended === "unsubscribed"],
  ];
  const broken = parts.find(([, isSound]) => !isSound);
  if (broken) throw new TypeError(`the subscription's ${broken[0]} part is malformed`);
}

export function requireDate(now: Date): void {
  if (Number.isNaN(now.getTime())) throw new TypeError("now is not a date");
}
