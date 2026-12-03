// Feeds are matched by short, stable namespace keys whatever prefix a publisher chose.

const KNOWN: ReadonlyArray<readonly [key: string, ...uris: string[]]> = [
  ["atom", "http://www.w3.org/2005/atom", "http://purl.org/atom/ns#"],
  ["rdf", "http://www.w3.org/1999/02/22-rdf-syntax-ns#"],
  ["rss1", "http://purl.org/rss/1.0/"],
  ["rss090", "http://my.netscape.com/rdf/simple/0.9/"],
  ["content", "http://purl.org/rss/1.0/modules/content/"],
  ["dc", "http://purl.org/dc/elements/1.1/"],
  ["dcterms", "http://purl.org/dc/terms/"],
  ["itunes", "http://www.itunes.com/dtds/podcast-1.0.dtd"],
  ["media", "http://search.yahoo.com/mrss/", "http://search.yahoo.com/mrss"],
  ["podcast", "https://podcastindex.org/namespace/1.0", "https://github.com/podcastindex-org/podcast-namespace/blob/main/docs/1.0.md"],
  ["xhtml", "http://www.w3.org/1999/xhtml"],
  ["xml", "http://www.w3.org/xml/1998/namespace"],
];

/** Publishers write these names with either scheme, so the scheme does not distinguish them. */
const normalizeUri = (uri: string) => uri.trim().toLowerCase().replace(/^https:/, "http:");

const BY_URI = new Map(KNOWN.flatMap(([key, ...uris]) => uris.map((uri) => [normalizeUri(uri), key] as const)));
const KEYS = new Set(KNOWN.map(([key]) => key));

/** The key for a declared namespace; unknown namespaces keep their address. */
export function keyForUri(uri: string): string {
  return BY_URI.get(normalizeUri(uri)) ?? uri;
}

/** The key for a prefix nobody declared: common ones are recognised. */
export function keyForUndeclared(prefix: string): string {
  return KEYS.has(prefix) ? prefix : `undeclared:${prefix}`;
}
