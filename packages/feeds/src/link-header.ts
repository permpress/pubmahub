// HTTP Link headers (RFC 8288), as far as discovery needs them.

export interface Link {
  url: string;
  /** Lowercased relation types. */
  rels: string[];
}

const TARGET = /\s*,?\s*<([^>]*)>/y; // , <https://hub.example.com/>
const PARAMETER = /\s*;\s*([^\s=;,]+)(?:\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;,]*)))?/y; // ; rel="hub self"
const NEXT_VALUE = /[^,]*,/y;

function matchAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** The links of a header, resolved against `base`. Malformed entries are skipped. */
export function parseLinkHeader(header: string, base: string): Link[] {
  const links: Link[] = [];
  let at = 0;
  while (at < header.length) {
    const target = matchAt(TARGET, header, at);
    if (!target) {
      const skipped = matchAt(NEXT_VALUE, header, at);
      if (!skipped) break;
      at = NEXT_VALUE.lastIndex;
      continue;
    }
    at = TARGET.lastIndex;
    let rel: string | undefined;
    for (let found = matchAt(PARAMETER, header, at); found; found = matchAt(PARAMETER, header, at)) {
      at = PARAMETER.lastIndex;
      // Only the first rel counts.
      if (found[1]!.toLowerCase() === "rel") rel ??= found[2] ?? found[3]?.trim();
    }
    const url = URL.parse(target[1]!.trim(), base)?.href;
    if (url && rel) links.push({ url, rels: rel.toLowerCase().split(/\s+/).filter(Boolean) });
  }
  return links;
}
