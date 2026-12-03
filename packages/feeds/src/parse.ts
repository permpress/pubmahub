import { readDocument, type DocumentInput } from "./document.ts";
import { identify } from "./identity.ts";
import type { ParseResult } from "./types.ts";
import { requireWebAddress } from "./values.ts";

export const DEFAULT_MAX_ITEMS = 500;

export interface ParseInput extends DocumentInput {
  maxItems?: number;
}

export interface ParsedDocument {
  result: ParseResult;
  /** False when a limit or a fault stopped reading, so later feed links were not seen. */
  readToEnd: boolean;
  /** True when the document was cut off or badly formed, so items may be missing. */
  damaged: boolean;
}

export function requireItemLimit(maxItems: number): void {
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) throw new TypeError(`maxItems must be a whole number, zero or more: ${maxItems}`);
}

/** Parses an RSS, Atom, or JSON Feed document. Bad input is reported, not thrown. */
export async function parseFeed(input: ParseInput): Promise<ParseResult> {
  return (await parseDocument(input)).result;
}

/** As `parseFeed`, and also says how much of the document was read. */
export async function parseDocument(input: ParseInput): Promise<ParsedDocument> {
  const url = requireWebAddress(input.url);
  const maxItems = input.maxItems ?? DEFAULT_MAX_ITEMS;
  requireItemLimit(maxItems);
  const reading = readDocument({ ...input, url }, maxItems);
  if (!reading.ok) return { result: { ok: false, error: reading.error }, readToEnd: false, damaged: false };
  const identified = await identify(reading.drafts);
  const warnings = [...reading.warnings, ...identified.warnings];
  return { result: { ok: true, feed: reading.feed, items: identified.items, warnings }, readToEnd: reading.readToEnd, damaged: reading.damaged };
}
