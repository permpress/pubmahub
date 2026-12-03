// One polite fetch of a feed. Nothing here keeps time or stores anything: the caller
// holds a plain JSON state and decides when to call again.

import { safeFetch, type FetchResult, type Net } from "@pubmahub/safe-fetch";
import { sha256Hex } from "./digest.ts";
import { chooseHubs, discoverHubs, type HubDiscovery } from "./discover.ts";
import { parseDocument } from "./parse.ts";
import type { FeedInfo, Item } from "./types.ts";
import { requireWebAddress } from "./values.ts";

export interface PollState {
  v: 1;
  /** Grows with every poll. Save a new state only over the revision it came from. */
  rev: number;
  url: string;
  etag?: string;
  lastModified?: string;
  /** Digest of the last body that was read, for servers that send no validators. */
  bodyHash?: string;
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
  warnings: string[];
  /** Set only when every redirect on the way was permanent. */
  movedPermanentlyTo?: string;
} & (
  | { outcome: "updated"; feed: FeedInfo; items: Item[]; discovery: HubDiscovery }
  | { outcome: "unchanged" }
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
/** Failures double the wait up to this. */
const LONGEST_BACKOFF_MS = 24 * HOUR_MS;
/** A server may ask for longer than the backoff, but not for forever. */
const LONGEST_RETRY_AFTER_MS = 7 * 24 * HOUR_MS;
/** Longer validators are not kept: no real server needs them. */
const VALIDATOR_LIMIT = 1024;
const PERMANENT = new Set([301, 308]);
const ACCEPT = "application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, */*;q=0.1";

/** The state for a feed never polled, due at `now`. Throws a TypeError for a non-web address. */
export function newPollState(url: string, now: Date): PollState {
  return { v: 1, rev: 0, url: requireWebAddress(url), failures: 0, nextPollAt: now.toISOString() };
}

function requestHeaders(state: PollState): Record<string, string> {
  return {
    accept: ACCEPT,
    ...(state.etag ? { "if-none-match": state.etag } : {}),
    ...(state.lastModified ? { "if-modified-since": state.lastModified } : {}),
  };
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
  const delayMs = Math.max(backoffMs, Math.min(askedMs, LONGEST_RETRY_AFTER_MS));
  return { ...state, rev: state.rev + 1, failures, nextPollAt: after(now, delayMs) };
}

/** The wait a Retry-After header asks for, given in seconds or as a date. */
function retryAfterMs(headers: Headers, now: Date): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const until = Date.parse(value);
  return Number.isNaN(until) ? undefined : Math.max(0, until - now.getTime());
}

function permanentMove({ redirects, url }: Answer): { movedPermanentlyTo?: string } {
  const isPermanent = redirects.length > 0 && redirects.every((redirect) => PERMANENT.has(redirect.status));
  return isPermanent ? { movedPermanentlyTo: url } : {};
}

function withValidators(state: PollState, headers: Headers): PollState {
  const { etag: _etag, lastModified: _lastModified, ...rest } = state;
  const kept = (name: string) => {
    const value = headers.get(name);
    return value && value.length <= VALIDATOR_LIMIT ? value : undefined;
  };
  const etag = kept("etag");
  const lastModified = kept("last-modified");
  return { ...rest, ...(etag ? { etag } : {}), ...(lastModified ? { lastModified } : {}) };
}

/** Decides what a body with a good status means. */
async function readBody(answer: Answer, visit: Visit, maxItems: number | undefined): Promise<PollResult> {
  const bodyHash = await sha256Hex(answer.bytes);
  const read = { ...visit, state: withValidators(visit.state, answer.headers) };
  const next = { ...succeeded(read), bodyHash };
  const moved = permanentMove(answer);
  if (bodyHash === visit.state.bodyHash) return { outcome: "unchanged", state: next, warnings: [], ...moved };

  const input = { bytes: answer.bytes, headers: answer.headers, url: answer.url };
  const { result, readToEnd } = await parseDocument({ ...input, ...(maxItems === undefined ? {} : { maxItems }) });
  if (!result.ok) return { outcome: "failed", error: result.error, state: backedOff(visit), warnings: [], ...moved };

  const { feed, items, warnings } = result;
  const fromFeed = () => ({ self: feed.selfUrl, hubs: feed.hubUrls });
  // Links after the last item read are only seen by reading the document again.
  const discovery = readToEnd ? chooseHubs(answer.headers, answer.url, fromFeed) : discoverHubs(input);
  return { outcome: "updated", feed, items, discovery, state: next, warnings, ...moved };
}

/**
 * Fetches the feed in `state` once and returns what changed with the state to save. Save
 * the items before the state: otherwise a crash between them hides the items behind a 304.
 * Network and feed faults are outcomes. A caller's mistake throws a TypeError.
 */
export async function pollFeed(state: PollState, net: Net, now: Date, options: PollOptions = {}): Promise<PollResult> {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  if (state.v !== 1) throw new TypeError(`unknown poll state version: ${String(state.v)}`);
  if (Number.isNaN(now.getTime())) throw new TypeError("now is not a date");
  if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0 || intervalMs > LONGEST_RETRY_AFTER_MS) {
    throw new TypeError("intervalMs must be a whole number of milliseconds, up to seven days");
  }

  const visit = { state, now, intervalMs };
  const answer = await safeFetch({ url: state.url, headers: requestHeaders(state) }, net);
  if (!answer.ok) {
    const outcome = answer.reason === "blocked" ? "blocked" : "failed";
    return { outcome, error: `could not fetch ${answer.url}: ${answer.reason}`, state: backedOff(visit), warnings: [] };
  }

  const { status } = answer;
  if (status === 200 || status === 203) return readBody(answer, visit, options.maxItems);
  if (status === 304) return { outcome: "unchanged", state: succeeded(visit), warnings: [], ...permanentMove(answer) };
  // A caller should stop polling; one that does not is asked to wait as long as we allow.
  if (status === 410) return { outcome: "gone", state: backedOff(visit, LONGEST_RETRY_AFTER_MS), warnings: [] };

  const askedMs = retryAfterMs(answer.headers, now);
  const isRateLimit = status === 429 || (status === 503 && askedMs !== undefined);
  const outcome = isRateLimit ? "rate-limited" : "failed";
  return { outcome, error: `${answer.url} answered ${status}`, state: backedOff(visit, askedMs), warnings: [] };
}
