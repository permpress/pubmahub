import { chooseEncoding, decodeChunks } from "./encoding.ts";
import { identify } from "./identity.ts";
import { JSON_LIMIT, readJsonFeed } from "./json-feed.ts";
import type { ParseResult } from "./types.ts";
import { webAddress } from "./values.ts";
import { readFeedXml, type Reading } from "./xml-feed.ts";

export const DEFAULT_MAX_ITEMS = 500;

export interface ParseInput {
  bytes: Uint8Array;
  /** The response headers, for the declared character set. */
  headers?: Headers;
  /** Where the bytes came from; relative addresses resolve against it. */
  url: string;
  maxItems?: number;
}

function startsLikeJson(bytes: Uint8Array, label: string): boolean {
  const start = new TextDecoder(label).decode(bytes.subarray(0, 512), { stream: true });
  return start.trimStart().startsWith("{");
}

function read({ bytes, headers, url, maxItems }: Required<Omit<ParseInput, "headers">> & Pick<ParseInput, "headers">): Reading {
  const encoding = chooseEncoding(bytes, headers);
  let reading: Reading;
  if (startsLikeJson(bytes, encoding.label)) {
    if (bytes.length > JSON_LIMIT) return { ok: false, error: `JSON feeds over ${JSON_LIMIT} bytes are not read` };
    reading = readJsonFeed(new TextDecoder(encoding.label).decode(bytes), url, maxItems);
  } else reading = readFeedXml(decodeChunks(bytes, encoding.label), url, maxItems);
  if (reading.ok) reading.warnings.unshift(...encoding.warnings);
  return reading;
}

/** Parses an RSS, Atom, or JSON Feed document. Bad input is reported, not thrown. */
export async function parseFeed(input: ParseInput): Promise<ParseResult> {
  const url = webAddress(input.url, "invalid:");
  if (url === undefined) throw new TypeError("url must be an absolute http or https address");
  const maxItems = input.maxItems ?? DEFAULT_MAX_ITEMS;
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) throw new TypeError("maxItems must be a whole number, zero or more");
  const reading = read({ ...input, url, maxItems });
  if (!reading.ok) return reading;
  const identified = await identify(reading.drafts);
  return { ok: true, feed: reading.feed, items: identified.items, warnings: [...reading.warnings, ...identified.warnings] };
}
