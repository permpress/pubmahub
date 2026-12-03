import { chooseEncoding, decodeChunks } from "./encoding.ts";
import { JSON_LIMIT, readJsonFeed } from "./json-feed.ts";
import { readFeedXml, type Reading } from "./xml-feed.ts";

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

/** Reads a document as a feed, choosing its encoding and format. */
export function readDocument({ bytes, headers, url }: DocumentInput, maxItems: number): Reading {
  const encoding = chooseEncoding(bytes, headers);
  let reading: Reading;
  if (startsLikeJson(bytes, encoding.label)) {
    if (bytes.length > JSON_LIMIT) return { ok: false, error: `JSON feeds over ${JSON_LIMIT} bytes are not read` };
    reading = readJsonFeed(new TextDecoder(encoding.label).decode(bytes), url, maxItems);
  } else reading = readFeedXml(decodeChunks(bytes, encoding.label), url, maxItems);
  if (reading.ok) reading.warnings.unshift(...encoding.warnings);
  return reading;
}

/** The whole document as text, for pages that are not feeds. */
export function decodeDocument({ bytes, headers }: DocumentInput): string {
  return [...decodeChunks(bytes, chooseEncoding(bytes, headers).label)].join("");
}
