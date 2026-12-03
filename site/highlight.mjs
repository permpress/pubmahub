import { escapeHtml } from "./html.mjs";

// Colours the kinds of token the docs need. A full highlighter would be a large dependency, so
// these patterns read single tokens and not the grammar.

/** One pattern that tries `parts` in order. Each part is a named group, and the name is its kind. */
function tokenPattern(parts, flags) {
  return new RegExp(parts.map((part) => part.source).join("|"), flags);
}

// With `new` as the word: rejects `anew` and the property read `a.new`, accepts the spread `...new Set()`.
const WORD_START = /(?<![\w$])(?<!(?<!\.)\.)/.source;
// With `new` as the word: rejects `newer` and the property keys `new:` and `new?:`.
const WORD_END = /(?![\w$]|\??:)/.source;
// `default` takes a colon in a `switch`, so at the start of a line it needs no `WORD_END`. A line
// that ends in a comma is an object key instead.
const SWITCH_DEFAULT = /(?<=^[ \t]*)default(?=:(?![^\n]*,[ \t]*$))/.source;
const wholeWord = (words) => `${WORD_START}(?:${words})${WORD_END}`;

const KEYWORDS = [
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "else", "export",
  "extends", "finally", "for", "from", "function", "if", "import", "in", "instanceof", "interface", "let", "new",
  "of", "return", "switch", "throw", "try", "typeof", "while", "yield",
  // Only before a name, as in `type Options`, because `type` is also a common variable name.
  "type(?=\\s+(?!(?:as|in|instanceof|of)\\b)[A-Za-z_$])",
].join("|");

// The words that stand for themselves.
const LITERAL_WORD = wholeWord("true|false|null|undefined");
// A number such as 5 or 2_000_000.5, and not the digits in a name or after a dot.
const NUMBER = /(?<![\w$.])\d[\d_]*(?:\.\d+)?(?![\w$])/.source;

const TYPESCRIPT = tokenPattern(
  [
    /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)/,
    /(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)/,
    new RegExp(`(?<keyword>${SWITCH_DEFAULT}|${wholeWord(KEYWORDS)})`),
    new RegExp(`(?<constant>${LITERAL_WORD}|${NUMBER})`),
    // A capital and at least one small letter, so that `URL` and `A` stay plain.
    /(?<type>(?<![\w$])[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*)/,
    /(?<call>(?<![\w$])[A-Za-z_$][\w$]*(?=\())/,
  ],
  "gm",
);

// Shell has no kinds of its own: a package name looks like a string, an option like a constant, and
// the command that starts a line like a call.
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
