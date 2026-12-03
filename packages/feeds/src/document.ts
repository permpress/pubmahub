import { chooseEncoding, decodeChunks } from "./encoding.ts";
import { JSON_LIMIT, readJsonFeed } from "./json-feed.ts";
import { readFeedXml, type ItemLimit, type Reading } from "./xml-feed.ts";

export interface DocumentInput {
  bytes: Uint8Array;
  /** The response headers, for the declared character set. */
  headers?: Headers;
  /** Where the bytes came from; relative addresses resolve against it. */
  url: string;
}

function startsLikeJson(bytes: Uint8Array, label: string): boolean {
  const start = new TextDecoder(label).decode(bytes.subarray(0, 512), { stream: true });
  return start.trimStart().startsWith("{");
}

export type DocumentReading = Reading & { syntax: "json" | "markup" };

function readJson(bytes: Uint8Array, label: string, url: string, itemLimit: ItemLimit): Reading {
  if (bytes.length > JSON_LIMIT) return { ok: false, error: `JSON feeds over ${JSON_LIMIT} bytes are not read` };
  // JSON is parsed whole, so skipping items and taking none show the same feed details.
  return readJsonFeed(new TextDecoder(label).decode(bytes), url, itemLimit === "skip" ? 0 : itemLimit);
}

/** Reads a document as a feed, choosing its encoding and format. */
export function readDocument({ bytes, headers, url }: DocumentInput, itemLimit: ItemLimit): DocumentReading {
  const encoding = chooseEncoding(bytes, headers);
  // A guess from the first character: a "{" means JSON.
  const syntax = startsLikeJson(bytes, encoding.label) ? "json" : "markup";
  const reading = syntax === "json" ? readJson(bytes, encoding.label, url, itemLimit) : readFeedXml(decodeChunks(bytes, encoding.label), url, itemLimit);
  if (reading.ok) reading.warnings.unshift(...encoding.warnings);
  return { ...reading, syntax };
}

/** The whole document as text, for pages that are not feeds. */
export function decodeDocument({ bytes, headers }: DocumentInput): string {
  return [...decodeChunks(bytes, chooseEncoding(bytes, headers).label)].join("");
}
