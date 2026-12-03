// HTTP Link headers (RFC 8288), as far as discovery needs them.

import { relationTypes, type DeclaredLink } from "./link.ts";

// Each pattern allows one way to match a run of spaces, so none backtracks over it.
const TARGET = /\s*(?:,\s*)?<(?<url>[^<>]*)>/y; // , <https://hub.example.com/>
const PARAMETER = /\s*;\s*(?<name>[^\s=;,]+)(?:\s*=\s*(?:"(?<quoted>(?:[^"\\]|\\.)*)"|(?<bare>[^;,]*)))?/y; // ; rel="hub self"
const SKIP_PAST_COMMA = /[^,]*,/y; // junk,

function matchAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** The links of a header, resolved against `base`. Malformed entries are skipped. */
export function parseLinkHeader(header: string, base: string): DeclaredLink[] {
  const links: DeclaredLink[] = [];
  let at = 0;
  while (at < header.length) {
    const target = matchAt(TARGET, header, at);
    if (!target) {
      if (!matchAt(SKIP_PAST_COMMA, header, at)) break;
      at = SKIP_PAST_COMMA.lastIndex;
      continue;
    }
    at = TARGET.lastIndex;
    let rel: string | undefined;
    for (let found = matchAt(PARAMETER, header, at); found; found = matchAt(PARAMETER, header, at)) {
      at = PARAMETER.lastIndex;
      const { name, quoted, bare } = found.groups!;
      // Only the first rel counts.
      if (name!.toLowerCase() === "rel") rel ??= quoted ?? bare?.trim();
    }
    const url = URL.parse(target.groups!["url"]!.trim(), base)?.href;
    if (url && rel) links.push({ url, rels: relationTypes(rel) });
  }
  return links;
}
