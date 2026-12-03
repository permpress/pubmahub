import { readDocument, type DocumentInput } from "./document.ts";
import { identify } from "./identity.ts";
import type { ParseResult } from "./types.ts";
import { requireWebAddress } from "./values.ts";

export const DEFAULT_MAX_ITEMS = 500;

export interface ParseInput extends DocumentInput {
  maxItems?: number;
}

/** Parses an RSS, Atom, or JSON Feed document. Bad input is reported, not thrown. */
export async function parseFeed(input: ParseInput): Promise<ParseResult> {
  const url = requireWebAddress(input.url);
  const maxItems = input.maxItems ?? DEFAULT_MAX_ITEMS;
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) throw new TypeError("maxItems must be a whole number, zero or more");
  const reading = readDocument({ ...input, url }, maxItems);
  if (!reading.ok) return reading;
  const identified = await identify(reading.drafts);
  return { ok: true, feed: reading.feed, items: identified.items, warnings: [...reading.warnings, ...identified.warnings] };
}
