import { escapeHtml } from "./html.mjs";

// Colours the kinds of token the docs need. A full highlighter would be a large dependency, so
// these patterns read single tokens and not the grammar.

/** One pattern that tries `parts` in order. Each part is a named group, and the name is its kind. */
function tokenPattern(parts, flags) {
  return new RegExp(parts.map((part) => part.source).join("|"), flags);
}

// Not inside a longer name, and not a property read such as `a.new`. `...new Set()` still counts.
const WORD_START = /(?<![\w$])(?<!(?<!\.)\.)/.source;
// Not inside a longer name, and not a property key such as `new:`.
const WORD_END = /(?![\w$]|\??:)/.source;
// `default` takes a colon in a `switch`, so at the start of a line it needs no `WORD_END`.
const SWITCH_DEFAULT = /(?<=^[ \t]*)default(?=:)/.source;
const word = (kind, words) => new RegExp(`(?<${kind}>${SWITCH_DEFAULT}|${WORD_START}(?:${words})${WORD_END})`);

const TYPESCRIPT = tokenPattern(
  [
    /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)/,
    /(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)/,
    word(
      "keyword",
      "as|async|await|break|case|catch|class|const|continue|default|else|export|extends|finally|for|from|function|if|import|in|instanceof|interface|let|new|of|return|switch|throw|try|type(?=\\s+[A-Za-z_$])|typeof|while|yield",
    ),
    // The words that stand for themselves, and numbers such as 2_000_000.
    new RegExp(`(?<constant>${WORD_START}(?:true|false|null|undefined)${WORD_END}|(?<![\\w$.])\\d[\\d_]*(?:\\.\\d+)?(?![\\w$]))`),
    /(?<type>(?<![\w$])[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*)/,
    /(?<call>(?<![\w$])[A-Za-z_$][\w$]*(?=\())/,
  ],
  "gm",
);

const SHELL = tokenPattern(
  [
    /(?<comment>(?<=^|\s)#[^\n]*)/,
    /(?<string>"[^"\n]*"|'[^'\n]*'|@[\w-]+\/[\w-]+)/,
    /(?<call>(?<=^[ \t]*)[A-Za-z][\w.-]*)/,
    /(?<constant>(?<=\s)--?[A-Za-z][\w-]*)/,
  ],
  "gm",
);

const PATTERNS = new Map([
  ["ts", TYPESCRIPT],
  ["typescript", TYPESCRIPT],
  ["js", TYPESCRIPT],
  ["sh", SHELL],
]);

/** Returns `source` as HTML, with each token it knows in `language` wrapped in a `tok-<kind>` span. */
export function highlight(source, language) {
  const pattern = PATTERNS.get(language);
  if (!pattern) {
    return escapeHtml(source);
  }
  let html = "";
  let plainStart = 0;
  for (const match of source.matchAll(pattern)) {
    const [kind] = Object.entries(match.groups).find(([, text]) => text !== undefined);
    html += escapeHtml(source.slice(plainStart, match.index));
    html += `<span class="tok-${kind}">${escapeHtml(match[0])}</span>`;
    plainStart = match.index + match[0].length;
  }
  return html + escapeHtml(source.slice(plainStart));
}
