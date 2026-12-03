import { safeFetch, type Net } from "@pubmahub/safe-fetch";
import { decodeDocument, readDocument, type DocumentInput } from "./document.ts";
import { headLinks } from "./html-head.ts";
import { parseLinkHeader } from "./link-header.ts";
import type { DeclaredLink } from "./link.ts";
import { MOST } from "./mapping.ts";
import type { FeedInfo } from "./types.ts";
import { requireWebAddress, webAddress } from "./values.ts";

export interface HubDiscovery {
  /** The topic address to subscribe to, when the publisher names one. */
  self?: string;
  hubs: string[];
  /** Where the hubs were found. */
  source: "header" | "document" | "none";
}

export type FeedFamily = "rss" | "atom" | "json";

export interface FoundFeed {
  url: string;
  title?: string;
  family: FeedFamily;
}

export type FeedDiscovery = { ok: true; feeds: FoundFeed[] } | { ok: false; error: string };

const MOST_FEEDS = 20;
const ACCEPT = "text/html, application/rss+xml, application/atom+xml, application/feed+json, */*;q=0.1";
const FAMILY_BY_TYPE: ReadonlyMap<string, FeedFamily> = new Map([
  ["application/rss+xml", "rss"],
  ["application/atom+xml", "atom"],
  ["application/feed+json", "json"],
]);

/** The topic address and hubs found in one place. */
interface HubLinks {
  self: string | undefined;
  hubs: string[];
}

function hubLinksFrom(links: DeclaredLink[], base: string): HubLinks {
  const addresses = (rel: string) => {
    const named = links.filter((link) => link.rels.includes(rel));
    // Already absolute: this drops javascript:, ftp: and other schemes.
    return named.flatMap((link) => webAddress(link.url, base) ?? []);
  };
  return { self: addresses("self")[0], hubs: [...new Set(addresses("hub"))].slice(0, MOST.hubs) };
}

function hubLinksInDocument(input: DocumentInput): HubLinks {
  // Items are skipped, not counted, so that links after them are still seen.
  const reading = readDocument(input, "skip");
  if (reading.ok) return { self: reading.feed.selfUrl, hubs: reading.feed.hubUrls };
  // Anything that does not read as a feed may be a web page.
  return hubLinksFrom(headLinks(decodeDocument(input), input.url), input.url);
}

function toDiscovery({ self, hubs }: HubLinks, searched: "header" | "document"): HubDiscovery {
  const source = hubs.length > 0 ? searched : "none";
  return { ...(self ? { self } : {}), hubs, source };
}

/** Chooses between the links of the header and of the document, which is read only if needed. */
export function chooseHubs(headers: Headers, url: string, readDocumentLinks: () => HubLinks): HubDiscovery {
  const fromHeader = hubLinksFrom(parseLinkHeader(headers.get("link") ?? "", url), url);
  if (fromHeader.hubs.length > 0) return toDiscovery(fromHeader, "header");
  const fromDocument = readDocumentLinks();
  return toDiscovery({ self: fromDocument.self ?? fromHeader.self, hubs: fromDocument.hubs }, "document");
}

/**
 * The WebSub hubs and topic address of a fetched feed or page. A `Link` header that names
 * a hub wins over the document, and then the topic address comes from the header too.
 * Otherwise hubs and topic come from the document, with the header's topic as a fallback.
 * Throws a TypeError if `url` is not an absolute http or https address.
 */
export function discoverHubs(input: DocumentInput & { headers: Headers }): HubDiscovery {
  const url = requireWebAddress(input.url);
  return chooseHubs(input.headers, url, () => hubLinksInDocument({ ...input, url }));
}

function familyOf(format: FeedInfo["format"]): FeedFamily {
  return format === "atom" || format === "json" ? format : "rss";
}

function toFoundFeed(url: string, family: FeedFamily, title: string | undefined): FoundFeed {
  return { url, family, ...(title ? { title: title.slice(0, MOST.title) } : {}) };
}

function linkedFeeds(html: string, pageUrl: string): FoundFeed[] {
  const feeds = new Map<string, FoundFeed>();
  for (const link of headLinks(html, pageUrl)) {
    const family = FAMILY_BY_TYPE.get(link.type);
    const url = webAddress(link.url, pageUrl);
    const isOffered = link.rels.includes("alternate") || link.rels.includes("feed");
    if (!family || !url || !isOffered || feeds.has(url)) continue;
    feeds.set(url, toFoundFeed(url, family, link.title));
  }
  return [...feeds.values()].slice(0, MOST_FEEDS);
}

/**
 * Fetches `siteUrl` with `safeFetch`, within the limits of `net`, and returns the feed at
 * that address, or else the feeds its page links from the head. A failed request, a status
 * outside 2xx, or JSON that cannot be read as a feed is an error, so that none of them is
 * mistaken for a site without feeds.
 */
export async function discoverFeeds(siteUrl: string, net: Net): Promise<FeedDiscovery> {
  const response = await safeFetch({ url: siteUrl, headers: { accept: ACCEPT } }, net);
  if (!response.ok) return { ok: false, error: `could not fetch ${response.url}: ${response.reason}` };
  if (response.status < 200 || response.status >= 300) return { ok: false, error: `${response.url} answered ${response.status}` };
  const input = { bytes: response.bytes, headers: response.headers, url: response.url };
  const reading = readDocument(input, "skip");
  if (reading.ok) return { ok: true, feeds: [toFoundFeed(response.url, familyOf(reading.feed.format), reading.feed.title)] };
  if (reading.syntax === "json") return { ok: false, error: `${response.url}: ${reading.error}` };
  return { ok: true, feeds: linkedFeeds(decodeDocument(input), response.url) };
}
