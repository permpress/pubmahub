// Reads an RSS or Atom document, keeping only one item's tree at a time.

import { resultBudget, RESULT_WARNING } from "./budget.ts";
import { atomEntry, atomFeed, RSS, rssFeed, rssItem } from "./mapping.ts";
import { first, type Node } from "./tree.ts";
import type { Draft, FeedInfo } from "./types.ts";
import { readXml, XmlError, type XmlElement } from "./xml.ts";

const MAX_DEPTH = 100;
/** Characters of text and markup kept across the whole feed, to bound memory. */
export const KEPT_LIMIT = 8_000_000;
const ELEMENT_COST = 64;

type Kind = "rss" | "rdf" | "atom";

export type Reading =
  | { ok: true; feed: FeedInfo; drafts: Draft[]; warnings: string[]; readToEnd: boolean; damaged: boolean }
  | { ok: false; error: string };

/**
 * How many items to map, reading no further than that, or "skip" to pass over every item
 * and read the feed's details to the end.
 */
export type ItemLimit = number | "skip";

class NotAFeed extends Error {}

function kindOf(root: XmlElement): Kind {
  if (root.name === "rss" && root.ns === "") return "rss";
  if (root.name === "RDF" && root.ns === "rdf") return "rdf";
  if (root.name === "feed" && (root.ns === "atom" || root.ns === "")) return "atom";
  throw new NotAFeed(`not a feed: the root element is <${root.tag.slice(0, 40)}>`);
}

function formatOf(kind: Kind, root: XmlElement, channelNs: string): FeedInfo["format"] {
  if (kind === "atom") return "atom";
  if (kind === "rss") return root.attributes.get("version")?.startsWith("0.9") ? "rss0.9" : "rss2";
  // RSS 0.90 also used RDF, under its own namespace.
  return channelNs === "rss1" ? "rss1" : "rss0.9";
}

function isItem(kind: Kind, element: XmlElement, depth: number): boolean {
  if (kind === "atom") return depth === 1 && element.name === "entry" && (element.ns === "atom" || element.ns === "");
  if (element.name !== "item" || !RSS.includes(element.ns)) return false;
  // Items sit in the channel, or beside it in RDF and in some broken feeds.
  return depth === 1 || depth === 2;
}

export function readFeedXml(chunks: Iterable<string>, url: string, itemLimit: ItemLimit): Reading {
  const drafts: Draft[] = [];
  const warnings: string[] = [];
  let readToEnd: boolean;
  let damaged: boolean;
  /** The open elements; a node is undefined where nothing is kept. */
  const path: (Node | undefined)[] = [];
  let kind: Kind | undefined;
  let root: Node | undefined;
  let channel: Node | undefined;
  let item: { node: Node; depth: number } | undefined;
  let kept = 0;

  const keep = (cost: number): "stop" | undefined => {
    kept += cost;
    if (kept <= KEPT_LIMIT) return undefined;
    warnings.push("the feed holds more text than is kept; later content was left out");
    return "stop";
  };
  const fits = resultBudget();
  const finishItem = (node: Node): "stop" | undefined => {
    const draft = kind === "atom" ? atomEntry(node, url) : rssItem(node, url);
    if (!fits(draft)) {
      warnings.push(RESULT_WARNING);
      return "stop";
    }
    drafts.push(draft);
    return undefined;
  };

  try {
    const outcome = readXml(chunks, { baseUrl: url, maxDepth: MAX_DEPTH }, {
      open(element) {
        const depth = path.length;
        const node: Node = { element, children: [] };
        if (depth === 0) {
          // Anything after the first root is ignored.
          if (root) return void path.push(undefined);
          kind = kindOf(element);
          root = node;
          path.push(node);
          return undefined;
        }
        if (!item && isItem(kind!, element, depth)) {
          // Nothing under an element that is not kept is kept either.
          if (itemLimit === "skip") return void path.push(undefined);
          if (drafts.length >= itemLimit) {
            warnings.push(`only the first ${itemLimit} items were read`);
            return "stop";
          }
          item = { node, depth };
          path.push(node);
        } else {
          const parent = path.at(-1);
          parent?.children.push(node);
          path.push(parent ? node : undefined);
          if (!item && depth === 1 && element.name === "channel") channel ??= node;
        }
        // Only what is kept counts against KEPT_LIMIT.
        if (!path.at(-1)) return undefined;
        let cost = ELEMENT_COST;
        for (const [name, value] of element.attributes) cost += name.length + value.length;
        return keep(cost);
      },
      text(text) {
        const parent = path.at(-1);
        // Space between the elements of the root and channel means nothing.
        if (!parent || (!item && (parent === root || parent === channel))) return undefined;
        const last = parent.children.length - 1;
        if (typeof parent.children[last] === "string") parent.children[last] += text;
        else parent.children.push(text);
        return keep(text.length);
      },
      close(_element, isCutOff) {
        path.pop();
        if (!item || path.length !== item.depth) return undefined;
        const finished = item.node;
        item = undefined;
        // Half an item could carry half an identifier, and be stored as a different item.
        if (isCutOff) return void warnings.push("the last item was cut off and left out");
        return finishItem(finished);
      },
    });
    if (!root) return { ok: false, error: "not a feed: there is no root element" };
    warnings.push(...outcome.warnings.map((warning) => `damaged: ${warning}`));
    readToEnd = !outcome.stopped;
    damaged = outcome.damaged;
  } catch (error) {
    if (!(error instanceof NotAFeed || error instanceof XmlError)) throw error;
    // When only the feed's details are wanted, what was read before the fault still counts.
    if (itemLimit !== "skip" || !root) return { ok: false, error: error.message };
    warnings.push(`damaged: ${error.message}`);
    readToEnd = false;
    damaged = true;
  }

  if (kind === "atom") {
    const { info, authors } = atomFeed(root);
    // Entries without their own authors take the feed's, wherever the feed names them.
    const credited = drafts.map((draft) => (draft.authors.length ? draft : { ...draft, authors }));
    const fitsCredited = resultBudget();
    const over = credited.findIndex((draft) => !fitsCredited(draft));
    if (over >= 0) warnings.push(RESULT_WARNING);
    return { ok: true, feed: info, drafts: over < 0 ? credited : credited.slice(0, over), warnings, readToEnd, damaged };
  }
  const details = channel ?? root;
  const format = formatOf(kind!, root.element, details.element.ns);
  return { ok: true, feed: rssFeed(format, details, kind === "rdf" ? first(root, RSS, "image") : undefined), drafts, warnings, readToEnd, damaged };
}
