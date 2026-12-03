// One polite fetch of a feed. Nothing here keeps time or stores anything: the caller
// holds a plain JSON state and decides when to call again.

import { safeFetch, type FetchResult, type Net, type OutboundRequest } from "@pubmahub/safe-fetch";
import { sha256Hex } from "./digest.ts";
import { chooseHubs, discoverHubs, type HubDiscovery } from "./discover.ts";
import { parseDocument, requireItemLimit } from "./parse.ts";
import type { FeedInfo, Item } from "./types.ts";
import { requireWebAddress } from "./values.ts";

export interface PollState {
  v: 1;
  /** Grows with every poll. Save a new state only over the revision it came from. */
  rev: number;
  url: string;
  etag?: string;
  lastModified?: string;
  /** The address that sent the validators, which a redirect may make differ from `url`. */
  validatorsUrl?: string;
  /** Digest of the last body read whole, for servers that send no validators. */
  bodyHash?: string;
  /** Digest of a damaged body already reported, until a whole one replaces it. */
  damagedHash?: string;
  /** Polls in a row that got no usable answer. */
  failures: number;
  /** ISO 8601. */
  nextPollAt: string;
}

export interface PollOptions {
  maxItems?: number;
  /** How long to wait after a good answer. */
  intervalMs?: number;
}

export type PollResult = {
  state: PollState;
  /** Set when the server answered and every redirect on the way was permanent. */
  movedPermanentlyTo?: string;
} & (
  /** The body changed. Its items may still be ones already seen. */
  | { outcome: "updated"; feed: FeedInfo; items: Item[]; discovery: HubDiscovery; warnings: string[] }
  /** The server said so, or sent the same body again. */
  | { outcome: "unchanged" }
  /** The server says the feed is gone for good. */
  | { outcome: "gone" }
  | { outcome: "failed" | "rate-limited" | "blocked"; error: string }
);

type Answer = Extract<FetchResult, { ok: true }>;

/** What stays the same while one poll is decided. */
interface Visit {
  state: PollState;
  now: Date;
  intervalMs: number;
}

const HOUR_MS = 3_600_000;
export const DEFAULT_INTERVAL_MS = HOUR_MS;
/** Failures double the wait up to this, or stay at the interval if that is longer. */
const LONGEST_BACKOFF_MS = 24 * HOUR_MS;
/** No wait is longer: not one a server asks for, nor the caller's interval. A gone feed gets all of it. */
const LONGEST_WAIT_MS = 7 * 24 * HOUR_MS;
/** The last instant a Date holds, less the longest wait. */
const LATEST_NOW_MS = 8.64e15 - LONGEST_WAIT_MS;
/** Longer validators are not kept: no real server needs them. */
const VALIDATOR_LIMIT = 1024;
const PERMANENT_REDIRECTS = new Set([301, 308]);
// The one date form HTTP still sends: "Sun, 06 Nov 1994 08:49:37 GMT".
const HTTP_DATE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const ACCEPT = "application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, */*;q=0.1";

function requireUsableTime(now: Date): void {
  const time = now.getTime();
  if (Number.isNaN(time) || Math.abs(time) > LATEST_NOW_MS) throw new TypeError(`now is not a usable date: ${String(time)}`);
}

/** Stored state comes back from the caller's database, so its shape is checked. */
function requireState(state: PollState): void {
  const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
  const isOptionalText = (value: unknown) => value === undefined || typeof value === "string";
  if (state.v !== 1) throw new TypeError(`unknown poll state version: ${String(state.v)}`);
  if (!isCount(state.rev) || !isCount(state.failures)) throw new TypeError("rev and failures must be whole numbers, zero or more");
  if (![state.etag, state.lastModified, state.validatorsUrl, state.bodyHash, state.damagedHash].every(isOptionalText)) {
    throw new TypeError("validators and the digest must be text");
  }
  requireWebAddress(String(state.url));
}

/** The state for a feed never polled, due at `now`. Throws a TypeError for a non-web address. */
export function newPollState(url: string, now: Date): PollState {
  requireUsableTime(now);
  return { v: 1, rev: 0, url: requireWebAddress(url), failures: 0, nextPollAt: now.toISOString() };
}

function isConditional(state: PollState): boolean {
  return state.etag !== undefined || state.lastModified !== undefined;
}

function feedRequest(state: PollState): OutboundRequest {
  const headers = {
    accept: ACCEPT,
    ...(state.etag ? { "if-none-match": state.etag } : {}),
    ...(state.lastModified ? { "if-modified-since": state.lastModified } : {}),
  };
  return { url: state.url, headers };
}

function withoutValidators(state: PollState): PollState {
  const { etag: _etag, lastModified: _lastModified, validatorsUrl: _validatorsUrl, ...rest } = state;
  return rest;
}

/** Swaps the stored validators for this answer's. One it lacks is forgotten. */
function replaceValidators(state: PollState, answer: Answer): PollState {
  const keepable = (name: string) => {
    const value = answer.headers.get(name);
    return value && value.length <= VALIDATOR_LIMIT ? value : undefined;
  };
  const etag = keepable("etag");
  const lastModified = keepable("last-modified");
  const kept = { ...(etag ? { etag } : {}), ...(lastModified ? { lastModified } : {}) };
  const source = etag || lastModified ? { validatorsUrl: answer.url } : {};
  return { ...withoutValidators(state), ...kept, ...source };
}

function after(now: Date, delayMs: number): string {
  return new Date(now.getTime() + delayMs).toISOString();
}

/** The state after a good answer. */
function succeeded({ state, now, intervalMs }: Visit): PollState {
  return { ...state, rev: state.rev + 1, failures: 0, nextPollAt: after(now, intervalMs) };
}

/** The state after no usable answer. Validators and digest stay, so nothing is skipped later. */
function backedOff({ state, now, intervalMs }: Visit, askedMs = 0): PollState {
  const failures = state.failures + 1;
  const backoffMs = Math.min(intervalMs * 2 ** (failures - 1), Math.max(intervalMs, LONGEST_BACKOFF_MS));
  const delayMs = Math.max(backoffMs, Math.min(askedMs, LONGEST_WAIT_MS));
  return { ...state, rev: state.rev + 1, failures, nextPollAt: after(now, delayMs) };
}

/** The wait a Retry-After header asks for, given in seconds or as a date. */
function retryAfterMs(headers: Headers, now: Date): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const until = HTTP_DATE.test(value) ? Date.parse(value) : Number.NaN;
  return Number.isNaN(until) ? undefined : Math.max(0, until - now.getTime());
}

function permanentMove({ redirects, url }: Answer): { movedPermanentlyTo?: string } {
  const isPermanent = redirects.length > 0 && redirects.every((redirect) => PERMANENT_REDIRECTS.has(redirect.status));
  return isPermanent ? { movedPermanentlyTo: url } : {};
}

/** Decides what a body with a good status means. */
async function readBody(answer: Answer, visit: Visit, maxItems: number | undefined): Promise<PollResult> {
  const bodyHash = await sha256Hex(answer.bytes);
  const { damagedHash: _damagedHash, ...answered } = replaceValidators(succeeded(visit), answer);
  const whole = { ...answered, bodyHash };
  // Items may be missing from a damaged body, so no validator may stop it being fetched again.
  const partial = { ...withoutValidators(succeeded(visit)), damagedHash: bodyHash };
  const moved = permanentMove(answer);
  if (bodyHash === visit.state.bodyHash) return { outcome: "unchanged", state: whole, ...moved };
  if (bodyHash === visit.state.damagedHash) return { outcome: "unchanged", state: partial, ...moved };

  const input = { bytes: answer.bytes, headers: answer.headers, url: answer.url };
  const { result, readToEnd, damaged } = await parseDocument({ ...input, ...(maxItems === undefined ? {} : { maxItems }) });
  if (!result.ok) return { outcome: "failed", error: result.error, state: backedOff(visit), ...moved };

  const { feed, items, warnings } = result;
  const linksInFeed = () => ({ self: feed.selfUrl, hubs: feed.hubUrls });
  // Links after the last item read are only seen by reading the document again.
  const discovery = readToEnd ? chooseHubs(answer.headers, answer.url, linksInFeed) : discoverHubs(input);
  const state = damaged ? partial : whole;
  return { outcome: "updated", feed, items, discovery, state, warnings, ...moved };
}

async function decide(answer: Answer, visit: Visit, wasConditional: boolean, maxItems: number | undefined): Promise<PollResult> {
  const { status } = answer;
  const moved = permanentMove(answer);
  if (status === 200 || status === 203) return readBody(answer, visit, maxItems);
  if (status === 304 && wasConditional) return { outcome: "unchanged", state: succeeded(visit), ...moved };
  // A caller should stop polling; one that does not is asked to wait as long as we allow.
  if (status === 410) return { outcome: "gone", state: backedOff(visit, LONGEST_WAIT_MS), ...moved };

  const askedMs = status === 429 || status === 503 ? retryAfterMs(answer.headers, visit.now) : undefined;
  const isRateLimit = status === 429 || askedMs !== undefined;
  const outcome = isRateLimit ? "rate-limited" : "failed";
  return { outcome, error: `${answer.url} answered ${status}`, state: backedOff(visit, askedMs), ...moved };
}

function couldNotFetch(failure: Extract<FetchResult, { ok: false }>, visit: Visit): PollResult {
  const outcome = failure.reason === "blocked" ? "blocked" : "failed";
  return { outcome, error: `could not fetch ${failure.url}: ${failure.reason}`, state: backedOff(visit) };
}

/**
 * Fetches the feed in `state` once and returns what changed with the state to save. Save
 * the items before the state: otherwise a crash between them hides the items behind a 304.
 * Network and feed faults are outcomes. A caller's mistake throws a TypeError.
 */
export async function pollFeed(state: PollState, net: Net, now: Date, options: PollOptions = {}): Promise<PollResult> {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  requireState(state);
  requireUsableTime(now);
  if (options.maxItems !== undefined) requireItemLimit(options.maxItems);
  if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0 || intervalMs > LONGEST_WAIT_MS) {
    throw new TypeError(`intervalMs must be a whole number of milliseconds, up to seven days: ${intervalMs}`);
  }

  const visit = { state, now, intervalMs };
  const answer = await safeFetch(feedRequest(state), net);
  if (!answer.ok) return couldNotFetch(answer, visit);
  // A 304 speaks for the address that sent the validators. After a redirect elsewhere,
  // it may hide a different feed, so that one is asked for again, without conditions.
  const isSettled = answer.status !== 304 || !isConditional(state) || answer.url === state.validatorsUrl;
  if (isSettled) return decide(answer, visit, isConditional(state), options.maxItems);
  const unconditional = { ...visit, state: withoutValidators(state) };
  const again = await safeFetch(feedRequest(unconditional.state), net);
  if (!again.ok) return couldNotFetch(again, unconditional);
  return decide(again, unconditional, false, options.maxItems);
}
