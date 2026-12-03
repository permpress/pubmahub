// Reads an RSS or Atom document, keeping only one item's tree at a time.

import { atomEntry, atomFeed, rssFeed, rssItem } from "./mapping.ts";
import { first, type Node } from "./tree.ts";
import type { Author, Draft, FeedInfo } from "./types.ts";
import { readXml, XmlError, type XmlElement } from "./xml.ts";

const MAX_DEPTH = 100;
/** Characters of text and markup kept across the whole feed, to bound memory. */
export const KEPT_LIMIT = 8_000_000;
const ELEMENT_COST = 64;

type Kind = "rss" | "rdf" | "atom";

export type Reading =
  | { ok: true; feed: FeedInfo; drafts: Draft[]; warnings: string[] }
  | { ok: false; error: string };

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
  // RSS 0.90 also used RDF; only RSS 1.0 has this namespace key with rdf:about items.
  return channelNs === "rss1" ? "rss1" : "rss0.9";
}

function isItem(kind: Kind, element: XmlElement, depth: number): boolean {
  if (kind === "atom") return depth === 1 && element.name === "entry" && (element.ns === "atom" || element.ns === "");
  if (element.name !== "item" || (element.ns !== "" && element.ns !== "rss1")) return false;
  // Items sit in the channel, or beside it in RDF and in some broken feeds.
  return depth === 1 || depth === 2;
}

export function readFeedXml(chunks: Iterable<string>, url: string, maxItems: number): Reading {
  const drafts: Draft[] = [];
  const warnings: string[] = [];
  /** The open elements; a node is undefined where nothing is kept. */
  const path: (Node | undefined)[] = [];
  let kind: Kind | undefined;
  let root: Node | undefined;
  let channel: Node | undefined;
  let item: { node: Node; depth: number } | undefined;
  let authors: Author[] | undefined;
  let kept = 0;

  const keep = (cost: number): "stop" | undefined => {
    kept += cost;
    if (kept <= KEPT_LIMIT) return undefined;
    warnings.push("the feed holds more text than is kept; later content was left out");
    return "stop";
  };
  const finishItem = (node: Node) => {
    if (kind !== "atom") return void drafts.push(rssItem(node, url));
    // Feed authors normally precede the entries that inherit them.
    authors ??= atomFeed(root!).authors;
    drafts.push(atomEntry(node, url, authors));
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
          if (drafts.length >= maxItems) {
            warnings.push(`only the first ${maxItems} items were read`);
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
      close() {
        path.pop();
        if (item && path.length === item.depth) {
          finishItem(item.node);
          item = undefined;
        }
      },
    });
    if (!root) return { ok: false, error: "not a feed: there is no root element" };
    warnings.push(...outcome.warnings.map((warning) => `damaged: ${warning}`));
  } catch (error) {
    if (error instanceof NotAFeed || error instanceof XmlError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }

  if (kind === "atom") return { ok: true, feed: atomFeed(root).info, drafts, warnings };
  const details = channel ?? root;
  const format = formatOf(kind!, root.element, details.element.ns);
  return { ok: true, feed: rssFeed(format, details, kind === "rdf" ? first(root, ["", "rss1"], "image") : undefined), drafts, warnings };
}
