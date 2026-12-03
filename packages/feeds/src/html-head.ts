import { Parser } from "htmlparser2";
import type { Link } from "./link-header.ts";

export interface HeadLink extends Link {
  /** The media type, lowercased and without parameters. */
  type: string;
  title?: string;
}

const HEAD_ELEMENTS = new Set(["html", "head", "title", "base", "link", "meta", "script", "style", "noscript", "template"]);
/** Nesting costs the parser quadratic time, and no real head is this large. */
const ELEMENT_LIMIT = 2000;

/** The `<link>` elements in the head of an HTML page, resolved against its address or `<base>`. */
export function headLinks(html: string, pageUrl: string): HeadLink[] {
  const links: HeadLink[] = [];
  let base = pageUrl;
  let hasBase = false;
  let opened = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        // Any other element starts the body, whether or not the page says so.
        if (!HEAD_ELEMENTS.has(name) || ++opened > ELEMENT_LIMIT) return parser.pause();
        const href = attributes["href"]?.trim();
        if (!href) return;
        if (name === "base" && !hasBase) {
          base = URL.parse(href, pageUrl)?.href ?? pageUrl;
          hasBase = true;
        }
        if (name !== "link") return;
        const url = URL.parse(href, base)?.href;
        if (!url) return;
        const rels = (attributes["rel"] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
        const type = (attributes["type"] ?? "").split(";")[0]!.trim().toLowerCase();
        const title = attributes["title"]?.trim();
        links.push({ url, rels, type, ...(title ? { title } : {}) });
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  return links;
}
