// Turns the trees of RSS and Atom documents into feed details and item drafts.

import { elements, first, htmlOf, textOf, type Node } from "./tree.ts";
import type { Author, Draft, Enclosure, FeedInfo } from "./types.ts";
import { clean, isoDate, present, seconds, size, textOfHtml, webAddress } from "./values.ts";

/** RSS elements carry no namespace, or the RSS 1.0 one. */
const RSS = ["", "rss1"] as const;
const ATOM = ["atom", ""] as const;

const plain = (node: Node | undefined) => clean(textOf(node));
const at = (node: Node, ns: string | readonly string[], name: string) => plain(first(node, ns, name));
const attribute = (node: Node, name: string) => node.element.attributes.get(name);

function address(node: Node | undefined, value = textOf(node)): string | undefined {
  return node ? webAddress(value, node.element.base) : undefined;
}

interface Link {
  rel: string;
  type: string;
  url: string;
  node: Node;
}

function atomLinks(node: Node, spaces: string | readonly string[]): Link[] {
  return elements(node, spaces, "link").flatMap((link) => {
    const url = address(link, attribute(link, "href") ?? "");
    if (!url) return [];
    const rel = (attribute(link, "rel") ?? "alternate").trim().toLowerCase();
    return [{ rel: rel.replace("http://www.iana.org/assignments/relation/", ""), type: attribute(link, "type") ?? "", url, node: link }];
  });
}

/** The page a set of links points readers to. */
function alternate(links: Link[]): string | undefined {
  const found = links.filter((link) => link.rel === "alternate");
  return (found.find((link) => link.type.includes("html")) ?? found[0])?.url;
}

function unique<T>(values: T[], key: (value: T) => string): T[] {
  return [...new Map(values.map((value) => [key(value), value] as const).reverse()).values()].reverse();
}

function mediaEnclosures(node: Node): Enclosure[] {
  const holders = [node, ...elements(node, "media", "group")];
  return holders.flatMap((holder) =>
    elements(holder, "media", "content").flatMap((media) => {
      const url = address(media, attribute(media, "url") ?? "");
      return url
        ? [present({ url, type: clean(attribute(media, "type")), length: size(attribute(media, "fileSize")), durationSeconds: seconds(attribute(media, "duration")) })]
        : [];
    }),
  );
}

function enclosuresOf(node: Node, links: Link[]): Enclosure[] {
  const rss = elements(node, RSS, "enclosure").flatMap((enclosure) => {
    const url = address(enclosure, attribute(enclosure, "url") ?? "");
    return url ? [present({ url, type: clean(attribute(enclosure, "type")), length: size(attribute(enclosure, "length")) })] : [];
  });
  const atom = links
    .filter((link) => link.rel === "enclosure")
    .map((link) => present({ url: link.url, type: clean(link.type), length: size(attribute(link.node, "length")) }));
  const all: Enclosure[] = unique([...rss, ...atom, ...mediaEnclosures(node)], (enclosure) => enclosure.url);
  const duration = seconds(at(node, "itunes", "duration"));
  if (duration !== undefined && all[0] && all[0].durationSeconds === undefined) all[0].durationSeconds = duration;
  return all;
}

/** RSS writes authors as "mail@example.com (Name)"; only the name is kept. */
function rssAuthor(text: string): Author {
  return { name: /^\S+@\S+\s+\((.+)\)$/.exec(text)?.[1] ?? text };
}

function rssAuthors(node: Node): Author[] {
  const named = [...elements(node, "dc", "creator"), ...elements(node, RSS, "author"), ...elements(node, "itunes", "author")];
  return unique(named.flatMap((author) => (plain(author) ? [rssAuthor(plain(author)!)] : [])), (author) => author.name!);
}

function atomAuthors(node: Node): Author[] {
  return elements(node, ATOM, "author").flatMap((author) => {
    const found = present({ name: at(author, ATOM, "name"), url: address(first(author, ATOM, "uri") ?? first(author, ATOM, "url")) });
    return found.name || found.url ? [found] : [];
  });
}

type Content = { html: string } | { text: string } | undefined;

/** An Atom text construct, which says itself whether it is text or HTML. */
function construct(node: Node | undefined): Content {
  if (!node) return undefined;
  const type = (attribute(node, "type") ?? "text").trim().toLowerCase();
  let value: Content;
  if (type === "xhtml" || type === "application/xhtml+xml") {
    // The wrapping div is not part of the content.
    const div = first(node, ["xhtml", "atom", ""], "div");
    value = { html: htmlOf(div ?? node) };
  } else if (type === "html" || type === "text/html") value = { html: htmlOf(node) };
  else if (type === "text" || type.startsWith("text/")) value = { text: textOf(node) };
  if (!value) return undefined;
  const body = clean("html" in value ? value.html : value.text);
  if (body === undefined) return undefined;
  return "html" in value ? { html: body } : { text: body };
}

function title(content: Content): string | undefined {
  if (!content) return undefined;
  return clean("html" in content ? textOfHtml(content.html) : content.text);
}

function contentBase(node: Node, source: Node | undefined, url: string | undefined, feedUrl: string): string {
  const declared = source?.element.base ?? node.element.base;
  return declared !== feedUrl ? declared : (url ?? feedUrl);
}

const html = (value: string | undefined) => (value === undefined ? undefined : { untrustedHtml: value });
const markup = (node: Node | undefined) => (node ? clean(htmlOf(node)) : undefined);

export function rssItem(node: Node, feedUrl: string): Draft {
  const links = atomLinks(node, "atom");
  const guid = first(node, "", "guid");
  const guidText = plain(guid);
  const permalink = guid && attribute(guid, "isPermaLink")?.toLowerCase() !== "false" && /^https?:\/\//i.test(guidText ?? "");
  const url = address(first(node, RSS, "link")) ?? alternate(links) ?? (permalink ? address(guid) : undefined);
  const about = clean(attribute(node, "rdf:about"));
  const body = first(node, "content", "encoded");
  const description = first(node, RSS, "description");
  const summary = markup(description) ?? at(node, "itunes", "summary");
  return present<Draft>({
    given: guidText ? { id: guidText, source: "guid" } : about ? { id: about, source: "rdf-about" } : undefined,
    url,
    title: at(node, RSS, "title") ?? at(node, "dc", "title") ?? at(node, "itunes", "title"),
    authors: rssAuthors(node),
    published: isoDate(at(node, RSS, "pubDate")) ?? isoDate(at(node, "dc", "date")) ?? isoDate(at(node, "dcterms", "created")),
    updated: isoDate(at(node, "atom", "updated")) ?? isoDate(at(node, "dcterms", "modified")),
    summary: html(summary),
    contentHtml: html(markup(body)),
    contentBaseUrl: contentBase(node, body ?? description, url, feedUrl),
    enclosures: enclosuresOf(node, links),
  });
}

export function atomEntry(node: Node, feedUrl: string, feedAuthors: Author[]): Draft {
  const links = atomLinks(node, ATOM);
  const url = alternate(links);
  const id = at(node, ATOM, "id");
  const summaryNode = first(node, ATOM, "summary");
  const contentNode = first(node, ATOM, "content");
  const summary = construct(summaryNode);
  const content = construct(contentNode);
  const authors = atomAuthors(node);
  return present<Draft>({
    given: id ? { id, source: "atom-id" } : undefined,
    url,
    title: title(construct(first(node, ATOM, "title"))),
    authors: authors.length ? authors : feedAuthors,
    published: isoDate(at(node, ATOM, "published") ?? at(node, ATOM, "issued")),
    updated: isoDate(at(node, ATOM, "updated") ?? at(node, ATOM, "modified")),
    summaryText: summary && "text" in summary ? summary.text : undefined,
    contentText: content && "text" in content ? content.text : undefined,
    summary: summary && "html" in summary ? html(summary.html) : undefined,
    contentHtml: content && "html" in content ? html(content.html) : undefined,
    contentBaseUrl: contentBase(node, contentNode ?? summaryNode, url, feedUrl),
    enclosures: enclosuresOf(node, links),
  });
}

function itunesImage(node: Node): string | undefined {
  const image = first(node, "itunes", "image");
  return image ? address(image, attribute(image, "href") ?? "") : undefined;
}

export function rssFeed(format: FeedInfo["format"], channel: Node, image: Node | undefined): FeedInfo {
  const links = atomLinks(channel, "atom");
  const picture = image ?? first(channel, RSS, "image");
  return present<FeedInfo>({
    format,
    title: at(channel, RSS, "title") ?? at(channel, "dc", "title"),
    description: at(channel, RSS, "description") ?? at(channel, "itunes", "summary"),
    language: at(channel, RSS, "language") ?? at(channel, "dc", "language"),
    siteUrl: address(first(channel, RSS, "link")),
    iconUrl: (picture ? address(first(picture, RSS, "url")) : undefined) ?? itunesImage(channel),
    selfUrl: links.find((link) => link.rel === "self")?.url,
    hubUrls: [...new Set(links.filter((link) => link.rel === "hub").map((link) => link.url))],
  });
}

export function atomFeed(feed: Node): { info: FeedInfo; authors: Author[] } {
  const links = atomLinks(feed, ATOM);
  const info = present<FeedInfo>({
    format: "atom",
    title: title(construct(first(feed, ATOM, "title"))),
    description: title(construct(first(feed, ATOM, "subtitle") ?? first(feed, ATOM, "tagline"))),
    language: clean(attribute(feed, "xml:lang")),
    siteUrl: alternate(links),
    iconUrl: address(first(feed, ATOM, "icon")) ?? address(first(feed, ATOM, "logo")) ?? itunesImage(feed),
    selfUrl: links.find((link) => link.rel === "self")?.url,
    hubUrls: [...new Set(links.filter((link) => link.rel === "hub").map((link) => link.url))],
  });
  return { info, authors: atomAuthors(feed) };
}
