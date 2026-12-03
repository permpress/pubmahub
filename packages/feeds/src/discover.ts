import { safeFetch, type Net } from "@pubmahub/safe-fetch";
import { decodeDocument, readDocument, type DocumentInput } from "./document.ts";
import { headLinks } from "./html-head.ts";
import { parseLinkHeader, type Link } from "./link-header.ts";
import { MOST } from "./mapping.ts";
import { DEFAULT_MAX_ITEMS } from "./parse.ts";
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
  format: FeedFamily;
}

export type FeedDiscovery = { ok: true; feeds: FoundFeed[] } | { ok: false; error: string };

const MOST_FEEDS = 20;
const ACCEPT = "text/html, application/rss+xml, application/atom+xml, application/feed+json, */*;q=0.1";
const FEED_TYPES: ReadonlyMap<string, FeedFamily> = new Map([
  ["application/rss+xml", "rss"],
  ["application/atom+xml", "atom"],
  ["application/feed+json", "json"],
]);

interface Advertised {
  self: string | undefined;
  hubs: string[];
}

function advertised(links: Link[], base: string): Advertised {
  const addresses = (rel: string) => links.filter((link) => link.rels.includes(rel)).flatMap((link) => webAddress(link.url, base) ?? []);
  return { self: addresses("self")[0], hubs: [...new Set(addresses("hub"))].slice(0, MOST.hubs) };
}

function advertisedInDocument(input: DocumentInput): Advertised {
  const reading = readDocument(input, DEFAULT_MAX_ITEMS);
  if (reading.ok) return { self: reading.feed.selfUrl, hubs: reading.feed.hubUrls };
  return advertised(headLinks(decodeDocument(input), input.url), input.url);
}

function result(found: Advertised, source: HubDiscovery["source"]): HubDiscovery {
  return { ...(found.self ? { self: found.self } : {}), hubs: found.hubs, source: found.hubs.length ? source : "none" };
}

/**
 * The WebSub hubs and topic address of a fetched feed or page. A `Link` header that names
 * a hub wins over the document, and then the topic address comes from the header too.
 */
export function discoverHubs(input: DocumentInput & { headers: Headers }): HubDiscovery {
  const url = requireWebAddress(input.url);
  const header = advertised(parseLinkHeader(input.headers.get("link") ?? "", url), url);
  if (header.hubs.length) return result(header, "header");
  const document = advertisedInDocument({ ...input, url });
  return result({ self: document.self ?? header.self, hubs: document.hubs }, "document");
}

function familyOf(format: FeedInfo["format"]): FeedFamily {
  return format === "atom" || format === "json" ? format : "rss";
}

function linkedFeeds(html: string, pageUrl: string): FoundFeed[] {
  const found = new Map<string, FoundFeed>();
  for (const link of headLinks(html, pageUrl)) {
    const format = FEED_TYPES.get(link.type);
    const url = webAddress(link.url, pageUrl);
    const isOffered = link.rels.includes("alternate") || link.rels.includes("feed");
    if (!format || !url || !isOffered || found.has(url)) continue;
    found.set(url, { url, format, ...(link.title ? { title: link.title.slice(0, MOST.name) } : {}) });
  }
  return [...found.values()].slice(0, MOST_FEEDS);
}

/**
 * The feeds at `siteUrl`: the address itself if it is a feed, otherwise those its page
 * links from the head. A request that fails is an error, so it is not mistaken for none.
 */
export async function discoverFeeds(siteUrl: string, net: Net): Promise<FeedDiscovery> {
  const response = await safeFetch({ url: siteUrl, headers: { accept: ACCEPT } }, net);
  if (!response.ok) return { ok: false, error: `could not fetch ${response.url}: ${response.reason}` };
  if (response.status < 200 || response.status >= 300) return { ok: false, error: `${response.url} answered ${response.status}` };
  const input = { bytes: response.bytes, headers: response.headers, url: response.url };
  const reading = readDocument(input, 0);
  if (!reading.ok) return { ok: true, feeds: linkedFeeds(decodeDocument(input), response.url) };
  const { title, format } = reading.feed;
  return { ok: true, feeds: [{ url: response.url, format: familyOf(format), ...(title ? { title } : {}) }] };
}
