/** A link a publisher declares, in a header or a page. */
export interface DeclaredLink {
  /** Absolute, with any scheme: filter before using it. */
  url: string;
  /** Lowercased relation types. */
  rels: string[];
}

/** Registered types may be written in full, under this address. */
const REGISTRY = "http://www.iana.org/assignments/relation/";

/** The types in a `rel` value, such as "Hub  self". */
export function relationTypes(rel: string): string[] {
  const written = rel.toLowerCase().split(/\s+/).filter(Boolean);
  return written.map((type) => type.replace(REGISTRY, ""));
}
