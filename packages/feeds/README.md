# @pubmahub/feeds

Parses RSS 0.9x, 1.0, and 2.0, Atom, and JSON Feed, podcasts included, on Node 24 and Cloudflare Workers. It also finds the feeds a page links to and the WebSub hubs a publisher names. It polls a feed politely.

```sh
npm install @pubmahub/feeds @pubmahub/safe-fetch
```

Install `@pubmahub/safe-fetch` too: it supplies the transport in the `net` that `discoverFeeds` and `pollFeed` take. `feeds` accepts newer compatible releases of it (patches, while it is below 1.0), so a fix there reaches you without a new `feeds` release.

```ts
import { parseFeed } from "@pubmahub/feeds";

const result = await parseFeed({ bytes, headers: response.headers, url: response.url });
if (!result.ok) console.log(result.error);
else for (const item of result.items) console.log(item.id, item.title);
```

Bad input is reported in the result. A `url` that is not an absolute web address, or a negative `maxItems`, throws.

## Where it runs

| Runtime | Support |
|---|---|
| Node 24 | Supported |
| Cloudflare Workers | Supported |
| Bun | Tried: 1.4.4 on macOS |
| Browsers | Tried in Chrome. `discoverFeeds` and `pollFeed` need a transport that you write, without address checks, and cross-origin rules apply |

"Supported" runtimes are tested on every change. "Tried" means checked once by hand, in December 2026. Node releases after 24, Deno, other browsers, and Bun on Linux or Windows have not been tried.

With pnpm or Bun, use `pnpm add` or `bun add` in place of `npm install`.

## Find feeds and hubs

```ts
import { discoverFeeds, discoverHubs } from "@pubmahub/feeds";

const found = await discoverFeeds("https://example.com/", net); // net as for safeFetch
if (found.ok) console.log(found.feeds);

const { hubs, self, source } = discoverHubs({ bytes, headers: response.headers, url: response.url });
```

`discoverFeeds` fetches the address with `@pubmahub/safe-fetch`. If the address is a feed, you get that feed. Otherwise you get up to 20 feeds linked from the page's head. Each has a `family`: `rss`, `atom`, or `json`. A failed request, a status outside 2xx, or JSON that cannot be read as a feed returns `ok: false`, so you can tell it from a page without feeds.

`discoverHubs` reads a response you already have. If the `Link` header names a hub, its hubs and topic address are used. Otherwise they come from the feed, or from the head of an HTML page, with the header's topic address as a fallback.

`discoverHubs` throws if `url` is not an absolute web address.

Both functions read pages within these limits:

- only links in the head, outside `noscript` and `template`;
- at most 50 levels of nesting and 500 links;
- UTF-8, unless the headers or a byte order mark say otherwise.

Neither guesses common paths such as `/feed`.

## Poll a feed

```ts
import { newPollState, pollFeed } from "@pubmahub/feeds";

const state = (await load(url)) ?? newPollState(url, new Date());
const result = await pollFeed(state, net, new Date()); // net as for safeFetch
if (result.outcome === "updated") await saveItems(result.items);
await saveState(result.state, { onlyIfRevisionIs: state.rev });
```

`load`, `saveItems`, and `saveState` stand for your own storage. The state is plain JSON, and `pollFeed` neither schedules nor stores anything.

**Save the items before the state.** Otherwise a crash between the two hides those items behind the next 304. Save the state only over the revision it came from, so that repeated or late work cannot undo newer work.

| `outcome` | Meaning | Next wait |
|---|---|---|
| `updated` | A changed body: `feed`, `items`, `warnings`, and the hubs in `discovery` | The interval |
| `unchanged` | A 304 to a conditional request, or a body already reported | The interval |
| `failed` | No usable answer; see `error` | Doubles with each failure, up to a day or your longer interval |
| `rate-limited` | A 429, or a 503 that says when to return | The longer of the backoff and `Retry-After`, up to seven days |
| `blocked` | The address was refused | As for `failed` |
| `gone` | A 410: stop polling | Seven days |

The interval is one hour unless you pass `intervalMs`, up to seven days. `nextPollAt` in the state is advice: `pollFeed` fetches whenever you call it. Hubs are reported only with `updated`.

`movedPermanentlyTo` is set when the server answered and every redirect was a 301 or 308. The state keeps the old address until you change it.

Two cases cost more fetching, so that items are not missed:

- **A 304 after a redirect to a new address** may hide another feed, so `pollFeed` asks that address again without conditions.
- **A damaged body** saves no validators, so later polls fetch it whole. Its items are returned once, without any item the document was cut off inside.

A changed body often repeats items. Compare their identifiers with what you stored.

## Treat everything as untrusted

- `summary` and `contentHtml` hold the publisher's HTML, unsanitised, in an `UntrustedHtml` object. Sanitise it before showing it. Resolve its relative addresses against `contentBaseUrl`.
- Titles, names, and the `Text` fields are plain text. Escape them like any other input.
- Every address field is `http` or `https`; other schemes are dropped.
- Custom XML entities are never expanded. Entities such as `&nbsp;` stay as written in XML plain text.

## Identity holds within one feed

| Order | `idSource` | Taken from |
|---|---|---|
| 1 | `guid`, `atom-id`, `json-id`, `rdf-about` | The publisher's identifier |
| 2 | `enclosure` | The first enclosure's address |
| 3 | `url` | The item's address |
| 4 | `hash` | A digest of title, publication date, and content |

When different items share an identifier, the earliest published keeps it, or the last in the document if any is undated. The others gain `#` and part of their fingerprint. Items alike in every field are dropped. Both are reported in `warnings`. Identifiers over 2,048 characters are replaced by a digest.

A `v1` fingerprint is a SHA-256 digest of title, address, publication date, first enclosure address, and content, with runs of space collapsed. It applies no Unicode normalisation. Any other edit leaves it unchanged; editing one of these changes it.

## Dates without a zone are UTC

Dates are returned as ISO 8601. A date that cannot be read is left out.

## Limits

| Limit | Value |
|---|---|
| Items | `maxItems`, 500 by default; the first in the document |
| Text and markup kept from XML | 8 million characters |
| XML nesting | 100 elements |
| JSON Feed size | 5 million bytes |
| All items together | 16 million characters as JSON; later items are left out with a warning |
| Per item | 20 authors and 100 enclosures; 20 hubs per feed |

Pass bytes you have already capped, for example with `@pubmahub/safe-fetch`. In a feed ordered oldest first, the item limit leaves out the newest items.

`warnings` that start with `damaged:` mean the XML was cut off or badly formed, so items may be missing.

## One measurement

On Node 24 on one Mac, in December 2026, a synthetic 30 MB podcast feed of 3,000 episodes took 0.17 seconds of CPU with the default limits. Peak process memory rose from 116 MB before parsing to 169 MB. Workers memory and CPU have not been measured.

## Report a security problem

Use [private vulnerability reporting](https://github.com/permpress/pubmahub/security/advisories/new). Do not open a public issue.

## Licence

MIT.
