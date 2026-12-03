import type { UntrustedHtml } from "./untrusted.ts";

export interface FeedInfo {
  format: "rss0.9" | "rss1" | "rss2" | "atom" | "json";
  title?: string;
  description?: string;
  language?: string;
  siteUrl?: string;
  iconUrl?: string;
  selfUrl?: string;
  hubUrls: string[];
}

export type IdSource = "guid" | "atom-id" | "json-id" | "rdf-about" | "enclosure" | "url" | "hash";

export interface Author {
  name?: string;
  url?: string;
}

export interface Enclosure {
  url: string;
  type?: string;
  length?: number;
  durationSeconds?: number;
}

export interface Item {
  /** Unique within this result. */
  id: string;
  idSource: IdSource;
  /** One per supported algorithm, as "v<number>:<digest>". */
  fingerprints: `v${number}:${string}`[];
  url?: string;
  title?: string;
  authors: Author[];
  /** ISO 8601. */
  published?: string;
  updated?: string;
  /** Plain text, where the feed says it is plain text. */
  summaryText?: string;
  contentText?: string;
  summary?: UntrustedHtml;
  contentHtml?: UntrustedHtml;
  /** The base for relative addresses inside the HTML. */
  contentBaseUrl: string;
  enclosures: Enclosure[];
}

export type ParseResult =
  | { ok: true; feed: FeedInfo; items: Item[]; warnings: string[] }
  | { ok: false; error: string };

/** An item before identity is settled. */
export interface Draft extends Omit<Item, "id" | "idSource" | "fingerprints"> {
  /** The identifier the publisher gave, and where it came from. */
  given?: { id: string; source: IdSource };
}
