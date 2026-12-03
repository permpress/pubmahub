// JSON Feed (https://jsonfeed.org). Every field is checked: the document is a stranger's.

import { resultBudget, RESULT_WARNING } from "./budget.ts";
import { MOST } from "./mapping.ts";
import type { Author, Draft, Enclosure, FeedInfo } from "./types.ts";
import { clean, isoDate, present, webAddress } from "./values.ts";
import type { Reading } from "./xml-feed.ts";

/** Parsing JSON holds all of it at once, so larger documents are refused. */
export const JSON_LIMIT = 5_000_000;

type Record_ = Record<string, unknown>;

const record = (value: unknown): Record_ => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record_) : {});
/** At most `most` entries, so that nothing is mapped only to be thrown away. */
const list = (value: unknown, most: number): Record_[] => (Array.isArray(value) ? value.slice(0, most).map(record) : []);
const string = (value: unknown) => (typeof value === "string" ? clean(value) : undefined);
const positive = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);

function authorsOf(source: Record_, base: string): Author[] {
  const listed = Array.isArray(source["authors"]) ? list(source["authors"], MOST.authors) : source["author"] ? [record(source["author"])] : [];
  return listed.flatMap((author) => {
    const found = present<Author>({ name: string(author["name"])?.slice(0, MOST.name), url: webAddress(string(author["url"]), base) });
    return found.name || found.url ? [found] : [];
  });
}

/** A whole number too large to survive parsing would merge different items. */
const unreadable = (id: unknown) =>
  typeof id === "number" && (!Number.isFinite(id) || (Number.isInteger(id) && !Number.isSafeInteger(id)));

function draft(item: Record_, base: string, feedAuthors: Author[]): Draft {
  const url = webAddress(string(item["url"]), base);
  const rawId = item["id"];
  const id = unreadable(rawId) ? undefined : typeof rawId === "number" ? String(rawId) : string(rawId);
  const html = string(item["content_html"]);
  const authors = authorsOf(item, base);
  const enclosures: Enclosure[] = list(item["attachments"], MOST.enclosures).flatMap((attachment) => {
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
  const hubs = list(document["hubs"], MOST.hubs)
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
  const total = Array.isArray(document["items"]) ? document["items"].length : 0;
  const items = list(document["items"], maxItems);
  const warnings = total > maxItems ? [`only the first ${maxItems} items were read`] : [];
  if (items.some((item) => unreadable(item["id"]))) warnings.push("identifiers too large to read as numbers were ignored");
  const feedAuthors = authorsOf(document, url);
  const fits = resultBudget();
  const drafts: Draft[] = [];
  for (const item of items) {
    const mapped = draft(item, url, feedAuthors);
    if (!fits(mapped)) {
      warnings.push(RESULT_WARNING);
      break;
    }
    drafts.push(mapped);
  }
  // The whole document was parsed, so every detail was seen.
  return { ok: true, feed, drafts, warnings, readToEnd: true, damaged: false };
}
