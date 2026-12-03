// JSON Feed (https://jsonfeed.org). Every field is checked: the document is a stranger's.

import type { Author, Draft, Enclosure, FeedInfo } from "./types.ts";
import { clean, isoDate, present, webAddress } from "./values.ts";
import type { Reading } from "./xml-feed.ts";

/** Parsing JSON holds all of it at once, so larger documents are refused. */
export const JSON_LIMIT = 10_000_000;

type Record_ = Record<string, unknown>;

const record = (value: unknown): Record_ => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record_) : {});
const list = (value: unknown): Record_[] => (Array.isArray(value) ? value.map(record) : []);
const string = (value: unknown) => (typeof value === "string" ? clean(value) : undefined);
const positive = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);

function authorsOf(source: Record_, base: string): Author[] {
  const listed = Array.isArray(source["authors"]) ? list(source["authors"]) : source["author"] ? [record(source["author"])] : [];
  return listed.flatMap((author) => {
    const found = present({ name: string(author["name"]), url: webAddress(string(author["url"]), base) });
    return found.name || found.url ? [found] : [];
  });
}

function draft(item: Record_, base: string, feedAuthors: Author[]): Draft {
  const url = webAddress(string(item["url"]), base);
  const rawId = item["id"];
  const id = typeof rawId === "number" ? String(rawId) : string(rawId);
  const html = string(item["content_html"]);
  const authors = authorsOf(item, base);
  const enclosures: Enclosure[] = list(item["attachments"]).flatMap((attachment) => {
    const address = webAddress(string(attachment["url"]), base);
    return address
      ? [present({ url: address, type: string(attachment["mime_type"]), length: positive(attachment["size_in_bytes"]), durationSeconds: positive(attachment["duration_in_seconds"]) })]
      : [];
  });
  return present<Draft>({
    given: id ? { id, source: "json-id" } : undefined,
    url,
    title: string(item["title"]),
    authors: authors.length ? authors : feedAuthors,
    published: isoDate(string(item["date_published"])),
    updated: isoDate(string(item["date_modified"])),
    summaryText: string(item["summary"]),
    contentText: string(item["content_text"]),
    contentHtml: html === undefined ? undefined : { untrustedHtml: html },
    contentBaseUrl: url ?? base,
    enclosures,
  });
}

export function readJsonFeed(text: string, url: string, maxItems: number): Reading {
  let document: Record_;
  try {
    document = record(JSON.parse(text));
  } catch {
    return { ok: false, error: "not a feed: the JSON does not parse" };
  }
  if (!string(document["version"])?.startsWith("https://jsonfeed.org/version/")) {
    return { ok: false, error: "not a feed: the JSON does not declare a JSON Feed version" };
  }
  const address = (key: string) => webAddress(string(document[key]), url);
  const hubs = list(document["hubs"])
    .filter((hub) => /^(websub|pubsubhubbub)$/i.test(string(hub["type"]) ?? ""))
    .flatMap((hub) => webAddress(string(hub["url"]), url) ?? []);
  const feed = present<FeedInfo>({
    format: "json",
    title: string(document["title"]),
    description: string(document["description"]),
    language: string(document["language"]),
    siteUrl: address("home_page_url"),
    iconUrl: address("icon") ?? address("favicon"),
    selfUrl: address("feed_url"),
    hubUrls: [...new Set(hubs)],
  });
  const items = list(document["items"]);
  const warnings = items.length > maxItems ? [`only the first ${maxItems} items were read`] : [];
  const feedAuthors = authorsOf(document, url);
  return { ok: true, feed, drafts: items.slice(0, maxItems).map((item) => draft(item, url, feedAuthors)), warnings };
}
