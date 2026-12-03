# Build public packages for feeds and WebSub push

- **Status:** In progress (design approved by the owner, 2026-12-03)
- **Date:** 2026-12-03
- **Baseline:** the first commit of this repository
- **Asked for by:** the owner
- **Todos:** in section 4; each is written as a file when the ones before it are close to done

## 1. Goal

This plan builds public TypeScript packages that discover, fetch, parse, and receive pushes for feeds: RSS, Atom, and JSON Feed, podcasts included. They run on Cloudflare Workers and on Node.

It succeeds when an application follows and polls a feed using only these packages and its own storage, and later receives a signed push from a real hub.

## 2. What others do

Review agents read these on 2026-12-03. Nothing was run.

| Source | What it says |
|---|---|
| [WebSub Recommendation](https://www.w3.org/TR/websub/) | Hubs verify intent; a renewal changes nothing until verified; hubs may redirect a subscribe request; a bad signature is ignored |
| [Workers `fetch`](https://developers.cloudflare.com/workers/runtime-apis/fetch/) and [compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) | `global_fetch_strictly_public` changes how same-zone requests are routed, and has no effect locally. No documented guarantee was found that `fetch` blocks private addresses |
| [Workers DNS](https://developers.cloudflare.com/workers/runtime-apis/nodejs/dns/) | Lookups go over DNS-over-HTTPS and count as subrequests |
| [workerd text decoding](https://github.com/cloudflare/workerd/blob/main/src/workerd/api/encoding.c%2B%2B) | The source accepts many legacy encodings, although the web standards page says UTF-8 only |
| [GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) | Installing needs a token, even for public packages |
| [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) and [provenance](https://docs.npmjs.com/generating-provenance-statements) | Publishing from CI needs no stored token; provenance needs a public repository |

The [parser survey](../research/feed-parsers/README.md) recommends htmlparser2 as a tokenizer, with our own feed mapping.

## 3. Decisions

The owner approved them on 2026-12-03.

- **D1. The packages live in this repository,** a pnpm workspace in TypeScript on Node 24.
- **D2. Ship three packages.** `@pubmahub/safe-fetch` guards network requests. `@pubmahub/feeds` parses, discovers, and polls. `@pubmahub/websub` handles push. None imports platform or database code, except the transports in D5.
- **D3. Keep state as versioned plain JSON.** Functions return new state, set no timers, and store nothing. Randomness and hashing make some of them asynchronous or non-repeatable.
- **D4. Assume work repeats and arrives out of order.** State carries a revision, and a caller saves only if it is unchanged. A caller saves items before poll state, so a crash cannot hide them behind a 304.
- **D5. Guard the network, and state the limit.** Check scheme, port, hostname, address literals, and resolved addresses on every redirect hop. The Node transport connects only to a checked address. On Workers, require `global_fetch_strictly_public`, treat lookups as advisory, and probe a deployed Worker. Assume DNS rebinding remains possible there until shown otherwise. The [package README](../../packages/safe-fetch/README.md) lists the rules as built.
- **D6. Identify items within one feed.** Prefer RSS `guid`, Atom or JSON `id`, or RSS 1.0 `rdf:about`; then enclosure address, item address, or a hash of title, date, and content. Record which field was used. Detect duplicate IDs and warn.
- **D7. Version fingerprints.** An item carries one per supported algorithm, so a caller can match old rows while an algorithm changes. The parser todos specify the fields and normalisation.
- **D8. The caller sanitises HTML.** The packages return published HTML wrapped in an `UntrustedHtml` object, with a base address per item. A wrapper cannot be mistaken for a safe string.
- **D9. Parse XML without custom entities.** Decode the predefined and numeric references, tolerate a plain document type line, and cap nesting depth.
- **D10. Allow only permissively licensed dependencies,** checked before each is added.
- **D11. Publish publicly to npm under the MIT licence.**
- **D12. Control what ships.** The workspace root is private. Each package lists its files and has its own README and licence. CI inspects the packed result: no tests, fixtures, or research.
- **D13. A merged version raise is a release** (owner, 2026-12-03). CI publishes it through trusted publishing without approval. A published version cannot be reused. Each package's first version is published by the owner.
- **D14. Follow the specification when subscribing.** Each subscription gets an unguessable callback. A secret goes only to an HTTPS hub. Polling continues, less often, while push is active. Renewals keep the callback, a deliberate departure from a SHOULD, so one record covers a renewal.
- **D15. Leave rssCloud out of the first releases.** Its cost has not been researched.

The hard-to-reverse ones have ADRs (architecture decision records): [0002](../decisions/0002-feed-packages-live-in-one-pnpm-workspace.md), [0003](../decisions/0003-items-are-identified-within-a-feed.md), and [0004](../decisions/0004-packages-are-public-on-npm.md).

### Proposed API

```ts
// @pubmahub/safe-fetch
interface OutboundRequest { url: string; method?: "GET" | "POST";
  headers?: Record<string, string>; body?: string; followRedirects?: boolean }
interface Net { transport: Transport;            // nodeTransport() or workersTransport()
  maxBytes: number; timeoutMs: number; maxRedirects: number; userAgent: string }
type FetchResult =
  | { ok: true; status: number; headers: Headers; bytes: Uint8Array; url: string;
      redirects: { status: number; url: string }[] }
  | { ok: false; reason: "blocked" | "too-large" | "timeout" | "network" | "too-many-redirects"; url: string };
safeFetch(request: OutboundRequest, net: Net): Promise<FetchResult>;   // bytes: text or binary

// @pubmahub/feeds/untrusted  (type only, also for email code)
interface UntrustedHtml { untrustedHtml: string }

// @pubmahub/feeds
interface FeedInfo {
  format: "rss0.9" | "rss1" | "rss2" | "atom" | "json";
  title?: string; description?: string; language?: string; siteUrl?: string; iconUrl?: string;
  selfUrl?: string; hubUrls: string[];
}
interface Item {
  id: string;
  idSource: "guid" | "atom-id" | "json-id" | "rdf-about" | "enclosure" | "url" | "hash";
  fingerprints: `v${number}:${string}`[];
  url?: string; title?: string; authors: { name?: string; url?: string }[];
  published?: string; updated?: string;                    // ISO 8601
  summaryText?: string; contentText?: string;              // plain text, where the feed says so
  summary?: UntrustedHtml; contentHtml?: UntrustedHtml;
  contentBaseUrl: string;                                  // xml:base, else item, else feed address
  enclosures: { url: string; type?: string; length?: number; durationSeconds?: number }[];
}
parseFeed(input: { bytes: Uint8Array; headers?: Headers; url: string; maxItems?: number }):
  Promise<{ ok: true; feed: FeedInfo; items: Item[]; warnings: string[] } | { ok: false; error: string }>;
discoverFeeds(siteUrl: string, net: Net): Promise<
  { ok: true; feeds: { url: string; title?: string; family: "rss" | "atom" | "json" }[] } | { ok: false; error: string }>;
discoverHubs(input: { bytes: Uint8Array; headers: Headers; url: string }):
  { self?: string; hubs: string[]; source: "header" | "document" | "none" };

interface PollState { v: 1; rev: number; url: string; etag?: string; lastModified?: string;
  validatorsUrl?: string; bodyHash?: string; damagedHash?: string;
  failures: number; nextPollAt: string }
newPollState(url: string, now: Date): PollState;
pollFeed(state: PollState, net: Net, now: Date, options?: { maxItems?: number; intervalMs?: number }): Promise<
  { state: PollState; movedPermanentlyTo?: string } & (                       // only when every hop was permanent
  | { outcome: "updated"; feed: FeedInfo; items: Item[]; discovery: HubDiscovery; warnings: string[] }
  | { outcome: "unchanged" | "gone" }
  | { outcome: "failed" | "rate-limited" | "blocked"; error: string })>;

// @pubmahub/websub
interface Subscription {
  v: 1; rev: number; callbackId: string; callback: string; topic: string; hub: string;
  active?: { secret?: string; confirmedAt: string; expiresAt: string };
  pending?: { mode: "subscribe" | "unsubscribe"; secret?: string; requestedAt: string };
  replaced?: { secret: string; until: string };           // by the last confirmation
  abandoned?: { secret: string; until: string }[];        // dropped or timed out
  leaving?: true; setbacks?: { count: number; retryAt: string };
  ended?: "denied" | "unsubscribed";
}
prepareSubscribe(previous: Subscription | null,
  options: { topic: string; hub: string; callbackBase: string; leaseSeconds?: number }, now: Date):
  { state: Subscription; request: OutboundRequest };       // save the state, then send
prepareUnsubscribe(state: Subscription, now: Date): { state: Subscription; request: OutboundRequest };
recordHubResponse(latest: Subscription, sentRev: number, result: FetchResult):
  { state: Subscription; next: "await" | "retry" | "failed"; redirect?: { url: string; permanent: boolean } };
handleVerification(request: Request, state: Subscription | null, now: Date):
  { response: Response; state: Subscription | null;
    event: "verified" | "unsubscribed" | "denied" | "refused" };
handleDelivery(request: Request, state: Subscription | null, now: Date, limits: { maxBytes: number }):
  Promise<{ response: Response; result:
    | { kind: "delivery"; bytes: Uint8Array; contentType: string }
    | { kind: "poll-topic"; reason: "too-large" | "no-secret" }
    | { kind: "rejected"; reason: "method" | "signature" | "unknown" | "not-active" | "expired" } }>;
needsRenewal(state: Subscription, now: Date): boolean;
expirePending(state: Subscription, now: Date): Subscription;
```

The caller picks the subscription from its own callback path. `handleDelivery` may consume the request body and changes no state. If `hub` differs from the previous record, `prepareSubscribe` returns a new one; the caller keeps the old record until it ends.

### Subscription rules

| Event | Behaviour |
|---|---|
| Verification matching the pending topic and mode | Echo the challenge as `application/octet-stream` with `nosniff`; apply the pending change |
| Hub reconfirms an active subscription | Confirm it; take the new lease only if it ends sooner; keep the secret |
| Any other verification | 404 |
| Hub sends a denial | End the subscription |
| Renewal pending | The active secret and lease stay in force; accept either secret until verified |
| No verification arrives in time | `expirePending` drops the pending change and keeps what is active; its secret stays accepted until `until`, in case the hub verified after all |

| Delivery | Response | Result |
|---|---|---|
| Valid signature, SHA-1, 256, 384, or 512 | 2xx | `delivery` |
| Bad or missing signature when a secret is set | 2xx | `rejected`; no content returned |
| No secret (HTTP hub) | 2xx | `poll-topic`: treat as a hint |
| Over `maxBytes` | 2xx | `poll-topic` |
| Not active, with a subscribe pending, including a lapsed lease being renewed | 503 | `rejected`: `not-active` |
| No record, ended, or expired with nothing pending | 410 | `rejected`: `unknown` or `expired` |

### What the packages will not do

- Storage, scheduling, accounts, and read or starred state. The caller fetches a publication once and shares it.
- Email intake and MIME parsing.
- HTML sanitising, remote image proxying, and tracker removal (D8). Callers can fetch images with `safeFetch`.
- Saved-page capture and full-text extraction from article pages.
- A hub, a publication directory, and Podcast Index lookups.

## 4. Order of work

| ID | Todo | Depends on | Proof |
|---|---|---|---|
| [F1](../todos/done/F1-pnpm-workspace.md) (done) | pnpm workspace on Node 24; tests on Node and in a Workers runtime | None | A package passes in both |
| [F2](../todos/done/F2-safe-fetch.md) (done; probed with F10) | `safe-fetch` with both transports (D5) | F1 | Tests for private targets, redirects, binary byte cap, and time; a deployed probe records what Workers reaches |
| [F3](../todos/done/F3-release-safe-fetch.md) (done) | First release: `safe-fetch` alone (D11 to D13) | F2 | It installs from npm; the packed files are checked |
| [F4a](../todos/done/F4a-read-feed-xml.md) (done) | Read feed XML safely: encodings, tokenizer, entity and depth rules (D9) | F1 | Legacy encodings, entity attacks, deep and cut-off documents |
| [F4b](../todos/done/F4b-parse-feeds.md) (done) | `parseFeed` for RSS, Atom, and JSON Feed, with identity (D6, D7) | F4a | Fixtures for each format, broken feeds, and large podcasts |
| [F6](../todos/done/F6-discovery.md) (done) | `discoverFeeds` and `discoverHubs` | F2, F4b | Headers take precedence over links in the document |
| [F5](../todos/done/F5-poll-feed.md) (done) | `pollFeed` | F2, F4b, F6 | Validators, redirects, `Retry-After`, backoff; applying a result twice or late is safe |
| [F7](../todos/done/F7-release-feeds.md) (done) | Release `feeds`; trial from a fresh project | F3, F5, F6 | A fresh project polls a feed with the installed packages |
| [F8](../todos/done/F8-websub-subscribe.md) (done) | `websub` subscribe, unsubscribe, verification, and denial | F2, F6 | Fake hub reaches active; every verification and denial row tested |
| [F9](../todos/done/F9-websub-delivery.md) (done) | Signed delivery and renewal | F4b, F8 | Every delivery row tested; either secret accepted during a renewal; a failed renewal keeps deliveries working |
| [F10](../todos/done/F10-release-websub.md) (done) | Release `websub`; live check against a real hub or websub.rocks | F7, F9 | One signed delivery parsed, or the check marked pending |

The first release of a new package is the owner's to run. The deployed probe and live hub checks need the owner's typed yes in that session. F9 is likely to need splitting.

Each new package is first published by hand, then bound to trusted publishing.

Fixtures are small synthetic files that reproduce faults seen in real feeds. Copying real feed text needs recorded permission.

## 5. Risks and open questions

| Question | Options | Recommended | If unanswered |
|---|---|---|---|
| Accept `lightningcss` (MPL-2.0), a development-only part of the test tooling, as an exception to D10? | Accept; refuse and replace Vitest | Accept | Recorded as unconfirmed |

- **Workers limits.** A research agent read these in Cloudflare's [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Queues](https://developers.cloudflare.com/queues/platform/limits/), and [D1](https://developers.cloudflare.com/d1/platform/limits/) docs on 2026-12-03. They are not verified here.

| Limit, paid Workers plan | What it means for the packages |
|---|---|
| 128 MB memory per isolate, shared by concurrent requests | Size and item caps stay well below it |
| 30 s default CPU for cron and queue work | F4b measures large podcast feeds |
| 6 connections waiting for response headers at once | Discovery and polling cannot assume wide parallel fetching |
| 128 KB per queue message; delivery repeats and is unordered | D4 |
| 2 MB per D1 row | The caller may need to store item HTML elsewhere |

- **Encodings.** Pin a compatibility date and test older encodings, including large Asian-language feeds. The parser todos specify which of byte order mark, header, and XML declaration wins.
- **Unverified requirements.** Confirm each WebSub requirement against the Recommendation while writing F8 and F9.
