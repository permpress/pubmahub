// Colours the few kinds of token the docs need. A full highlighter would be a large dependency.
const TOKEN = new RegExp(
  [
    /(?<comment>\/\/[^\n]*)/,
    /(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)/,
    /(?<keyword>\b(?:async|await|const|else|export|for|from|function|if|import|let|new|of|return)\b)/,
  ]
    .map((part) => part.source)
    .join("|"),
  "g",
);

export function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** Returns TypeScript source as HTML, with comments, strings, and keywords wrapped in classed spans. */
export function highlightTypeScript(source) {
  let html = "";
  let plainStart = 0;
  for (const match of source.matchAll(TOKEN)) {
    const [kind] = Object.entries(match.groups).find(([, text]) => text !== undefined);
    html += escapeHtml(source.slice(plainStart, match.index));
    html += `<span class="${kind}">${escapeHtml(match[0])}</span>`;
    plainStart = match.index + match[0].length;
  }
  return html + escapeHtml(source.slice(plainStart));
}
