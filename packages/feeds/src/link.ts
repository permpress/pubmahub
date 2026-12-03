/** A link a publisher declares, in a header or a page. */
export interface DeclaredLink {
  /** Absolute, with any scheme: filter before using it. */
  url: string;
  /** Lowercased relation types. */
  rels: string[];
}

/** The types in a `rel` value, such as "Hub  self". */
export function relationTypes(rel: string): string[] {
  return rel.toLowerCase().split(/\s+/).filter(Boolean);
}
