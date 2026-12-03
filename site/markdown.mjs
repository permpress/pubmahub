import { Marked, lexer } from "marked";
import { highlightTypeScript } from "./highlight.mjs";
import { escapeHtml } from "./html.mjs";

export const REPOSITORY_URL = "https://github.com/permpress/pubmahub";

/** The name under which `readSections` returns the text between the title and the first `##` heading. */
export const INTRO = "";

/**
 * Splits a Markdown file at its `##` headings. Returns a map from heading text to that section's
 * Markdown, heading included. The title line is left out of the introduction.
 */
export function readSections(markdown, file) {
  const sections = new Map([[INTRO, ""]]);
  let heading = INTRO;
  for (const token of lexer(markdown)) {
    if (token.type === "heading" && token.depth === 1) {
      continue;
    }
    if (token.type === "heading" && token.depth === 2) {
      heading = token.text;
      if (sections.has(heading)) {
        throw new Error(`${file} has two "## ${heading}" headings`);
      }
      sections.set(heading, "");
    }
    sections.set(heading, sections.get(heading) + token.raw);
  }
  return sections;
}

function headingId(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Renders Markdown taken from `file`, a path from the repository root. Relative links in it point
 * into the repository on GitHub, because the site does not hold the files they name.
 */
export function renderMarkdown(markdown, file) {
  const fileUrl = `${REPOSITORY_URL}/blob/main/${file}`;
  const marked = new Marked({
    walkTokens(token) {
      if (token.type === "link") {
        token.href = new URL(token.href, fileUrl).href;
      }
    },
    renderer: {
      heading({ tokens, depth, text }) {
        return `<h${depth} id="${headingId(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      code({ text, lang }) {
        return codeBlock(text, lang);
      },
    },
  });
  // A wide table scrolls inside its own box instead of widening the page.
  return marked.parse(markdown).replaceAll("<table>", '<div class="scroll"><table>').replaceAll("</table>", "</table></div>");
}

export function codeBlock(source, language) {
  const html = language === "ts" ? highlightTypeScript(source) : escapeHtml(source);
  // Focusable, so that a keyboard can scroll a long line into view.
  return `<pre class="panel" tabindex="0"><code>${html}</code></pre>\n`;
}
