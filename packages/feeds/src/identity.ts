// Gives each item an identifier that holds within one feed, and fingerprints that
// let a caller recognise an item whose identifier changed.

import type { Draft, IdSource, Item } from "./types.ts";

const ID_LIMIT = 2048;

async function sha256(parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const normal = (value: string | undefined) => (value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();

const body = (draft: Draft) =>
  draft.contentHtml?.untrustedHtml ?? draft.summary?.untrustedHtml ?? draft.contentText ?? draft.summaryText;

/** Version 1: title, address, publication date, first enclosure, and content, with spacing evened out. */
async function fingerprint(draft: Draft): Promise<string> {
  return sha256([normal(draft.title), draft.url ?? "", draft.published ?? "", draft.enclosures[0]?.url ?? "", normal(body(draft))]);
}

async function choose(draft: Draft): Promise<{ id: string; idSource: IdSource }> {
  const found = draft.given
    ? { id: draft.given.id, idSource: draft.given.source }
    : draft.enclosures[0]
      ? { id: draft.enclosures[0].url, idSource: "enclosure" as const }
      : draft.url
        ? { id: draft.url, idSource: "url" as const }
        : { id: `sha256:${await sha256([normal(draft.title), draft.published ?? "", normal(body(draft))])}`, idSource: "hash" as const };
  return found.id.length > ID_LIMIT ? { ...found, id: `sha256:${await sha256([found.id])}` } : found;
}

/**
 * Identifies the drafts in feed order. Items sharing an identifier are told apart by
 * their fingerprints; the earliest published keeps the identifier as written, so a new
 * arrival does not rename an old one. Exact repeats are dropped.
 */
export async function identify(drafts: Draft[]): Promise<{ items: Item[]; warnings: string[] }> {
  const items: Item[] = [];
  for (const draft of drafts) {
    const { given: _given, ...fields } = draft;
    items.push({ ...fields, ...(await choose(draft)), fingerprints: [`v1:${await fingerprint(draft)}`] });
  }
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const group = groups.get(item.id);
    if (group) group.push(item);
    else groups.set(item.id, [item]);
  }
  const dropped = new Set<Item>();
  let shared = 0;
  let repeated = 0;
  for (const [id, group] of groups) {
    if (group.length === 1) continue;
    // Oldest first; undated items count as oldest, and later in the feed as older.
    const oldestFirst = [...group].reverse().sort((a, b) => (a.published ?? "").localeCompare(b.published ?? ""));
    const seen = new Set<string>();
    for (const item of oldestFirst) {
      const mark = item.fingerprints[0]!;
      if (seen.has(mark)) {
        dropped.add(item);
        repeated++;
        continue;
      }
      if (seen.size > 0) {
        item.id = `${id}#${mark.slice(3, 19)}`;
        shared++;
      }
      seen.add(mark);
    }
  }
  const warnings: string[] = [];
  if (shared > 0) warnings.push(`${shared} items shared an identifier with another and were told apart by content`);
  if (repeated > 0) warnings.push(`${repeated} repeated items were dropped`);
  return { items: items.filter((item) => !dropped.has(item)), warnings };
}
