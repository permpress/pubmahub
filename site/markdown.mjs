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
  let hasTitle = false;
  for (const token of lexer(markdown)) {
    if (token.type === "heading" && token.depth === 1) {
      if (hasTitle) {
        throw new Error(`${file} has a second "#" heading, "${token.text}"; the site expects only the title`);
      }
      hasTitle = true;
      continue;
    }
    // A reference definition would be left behind in one section while others use it.
    if (token.type === "def") {
      throw new Error(`${file} uses a reference-style link; write the address inline`);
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

const LINK_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

/**
 * Renders Markdown taken from `file`, a path from the repository root. Relative links in it point
 * into the repository on GitHub, because the site does not hold the files they name. Raw HTML,
 * images, and links such as `javascript:` are refused: GitHub strips what is unsafe when it shows
 * these files, and this site would not.
 */
export function renderMarkdown(markdown, file) {
  const fileUrl = `${REPOSITORY_URL}/blob/main/${file}`;
  const marked = new Marked({
    walkTokens(token) {
      if (token.type === "html") {
        throw new Error(`${file} holds raw HTML, which the site does not publish: ${token.raw.trim()}`);
      }
      if (token.type === "image") {
        throw new Error(`${file} holds an image, which the site cannot serve yet: ${token.href}`);
      }
      if (token.type === "link") {
        const target = new URL(token.href, fileUrl);
        if (!LINK_PROTOCOLS.has(target.protocol)) {
          throw new Error(`${file} links to ${token.href}, which the site does not allow`);
        }
        token.href = target.href;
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
  // The box takes focus, so that a keyboard can scroll it.
  return marked.parse(markdown).replaceAll("<table>", '<div class="scroll" tabindex="0"><table>').replaceAll("</table>", "</table></div>");
}

const TYPESCRIPT_LANGUAGES = new Set(["ts", "typescript", "js"]);

/** The first shell block of a README's introduction, which says how to install the package. */
export function installCommand(introduction, file) {
  const block = lexer(introduction).find((token) => token.type === "code" && token.lang === "sh");
  if (!block) {
    throw new Error(`${file} has no "sh" block before its first "##" heading to show as the install command`);
  }
  return block.text;
}

export function codeBlock(source, language) {
  const html = TYPESCRIPT_LANGUAGES.has(language) ? highlightTypeScript(source) : escapeHtml(source);
  // Focusable, so that a keyboard can scroll a long line into view.
  return `<pre class="panel" tabindex="0"><code>${html}</code></pre>\n`;
}
