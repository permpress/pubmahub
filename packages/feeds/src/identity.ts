// Gives each item an identifier that holds within one feed, and fingerprints that
// let a caller recognise an item whose identifier changed.

import type { Draft, IdSource, Item } from "./types.ts";

const ID_LIMIT = 2048;

async function sha256(parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// No Unicode normalisation: on long runs of combining marks it takes quadratic time.
const normal = (value: string | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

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
 * Orders a group sharing an identifier; the first keeps it as written. That is the
 * earliest published, or, where any is undated, the last in the document, so that a
 * new arrival at the top does not rename an item already seen.
 */
function seniority(group: Item[]): Item[] {
  const lastFirst = [...group].reverse();
  if (!group.every((item) => item.published !== undefined)) return lastFirst;
  return lastFirst.sort((a, b) => a.published!.localeCompare(b.published!));
}

/**
 * Identifies the drafts in feed order. Items sharing an identifier are told apart by
 * their fingerprints. Items alike in every field are repeats, and are dropped.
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
  // A publisher may write an identifier that looks like one made here.
  const taken = new Set(groups.keys());
  const counts = new Map<string, number>();
  const rename = (item: Item) => {
    const stem = `${item.id}#${item.fingerprints[0]!.slice(3, 19)}`;
    let count = counts.get(stem) ?? 1;
    let id = count === 1 ? stem : `${stem}-${count}`;
    while (taken.has(id)) id = `${stem}-${++count}`;
    counts.set(stem, count + 1);
    taken.add(id);
    item.id = id;
  };
  const dropped = new Set<Item>();
  let shared = 0;
  for (const group of groups.values()) {
    if (group.length === 1) continue;
    const seen = new Set<string>();
    for (const item of seniority(group)) {
      const everything = await sha256([JSON.stringify({ ...item, id: undefined })]);
      if (seen.has(everything)) dropped.add(item);
      else {
        if (seen.size > 0) {
          rename(item);
          shared++;
        }
        seen.add(everything);
      }
    }
  }
  const warnings: string[] = [];
  if (shared > 0) warnings.push(`${shared} items shared an identifier with another and were told apart by content`);
  if (dropped.size > 0) warnings.push(`${dropped.size} repeated items were dropped`);
  return { items: items.filter((item) => !dropped.has(item)), warnings };
}
