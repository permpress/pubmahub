import { Parser } from "htmlparser2";
import { relationTypes, type DeclaredLink } from "./link.ts";

export interface HeadLink extends DeclaredLink {
  /** The media type, lowercased and without parameters. */
  type: string;
  title?: string;
}

const HEAD_ELEMENTS = new Set(["html", "head", "title", "base", "link", "meta", "script", "style", "noscript", "template"]);
/** What these hold is not part of the page, so any element may appear and no link counts. */
const INERT_ELEMENTS = new Set(["noscript", "template"]);
/** Each end tag searches the open elements, so unbounded nesting costs quadratic time. */
const DEPTH_LIMIT = 50; // reading ends here
/** Every link may copy the base address, so both their number and its length are bounded. */
const LINK_LIMIT = 500;
const ADDRESS_LIMIT = 2048;

/** `href` resolved against `base`, or undefined when it is unreadable or overlong. */
function resolveAddress(href: string, base: string): string | undefined {
  if (href.length > ADDRESS_LIMIT) return undefined;
  const url = URL.parse(href, base)?.href;
  return url !== undefined && url.length <= ADDRESS_LIMIT ? url : undefined;
}

/** The `<link>` elements in the head of an HTML page, resolved against its address or `<base>`. */
export function headLinks(html: string, pageUrl: string): HeadLink[] {
  const links: HeadLink[] = [];
  let base: string | undefined;
  let depth = 0;
  let inertDepth = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        depth += 1;
        if (depth > DEPTH_LIMIT) return parser.pause();
        if (INERT_ELEMENTS.has(name)) inertDepth += 1;
        if (inertDepth > 0) return;
        // Any other element starts the body, whether or not the page says so.
        if (!HEAD_ELEMENTS.has(name)) return parser.pause();
        const href = attributes["href"]?.trim();
        if (!href) return;
        if (name === "base") base ??= resolveAddress(href, pageUrl);
        if (name !== "link") return;
        if (links.length >= LINK_LIMIT) return parser.pause();
        const url = resolveAddress(href, base ?? pageUrl);
        if (!url) return;
        const rels = relationTypes(attributes["rel"] ?? "");
        const type = (attributes["type"] ?? "").split(";")[0]!.trim().toLowerCase();
        const title = attributes["title"]?.trim();
        links.push({ url, rels, type, ...(title ? { title } : {}) });
      },
      onclosetag(name) {
        depth -= 1;
        if (INERT_ELEMENTS.has(name)) inertDepth -= 1;
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  return links;
}
