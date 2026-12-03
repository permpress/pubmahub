# @pubmahub/feeds

Parses RSS 0.9x, 1.0, and 2.0, Atom, and JSON Feed, podcasts included, on Node 24 and Cloudflare Workers. It also finds the feeds a page links to and the WebSub hubs a publisher names. It is not yet published, and polling is planned.

```ts
import { parseFeed } from "@pubmahub/feeds";

const result = await parseFeed({ bytes, headers: response.headers, url: response.url });
if (!result.ok) console.log(result.error);
else for (const item of result.items) console.log(item.id, item.title);
```

Bad input is reported in the result. A `url` that is not an absolute web address, or a negative `maxItems`, throws.

## Find feeds and hubs

```ts
import { discoverFeeds, discoverHubs } from "@pubmahub/feeds";

const found = await discoverFeeds("https://example.com/", net); // net as for safeFetch
if (found.ok) console.log(found.feeds);

const { hubs, self, source } = discoverHubs({ bytes, headers: response.headers, url: response.url });
```

`discoverFeeds` fetches the address with `@pubmahub/safe-fetch`. A feed at that address is returned itself. Otherwise you get up to 20 feeds that the page's head links, each with its `family`: `rss`, `atom`, or `json`. A failed request, a status outside 2xx, or JSON that cannot be read as a feed returns `ok: false`, so you can tell it from a page without feeds.

`discoverHubs` reads a response you already have. If the `Link` header names a hub, its hubs and topic address are used. Otherwise they come from the feed, or from the head of an HTML page, with the header's topic address as a fallback.

`discoverHubs` throws if `url` is not an absolute web address. Both functions look only at the head of a page, ignore links inside `noscript` and `template`, and stop at 50 levels of nesting or 500 links. Common paths such as `/feed` are not guessed. Page text is decoded as UTF-8 unless the headers or a byte order mark say otherwise.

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
