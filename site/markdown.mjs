import { Marked, lexer } from "marked";
import { highlight } from "./highlight.mjs";
import { managerCommands } from "./install.mjs";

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
  const tokens = lexer(markdown);
  // A reference definition, wherever it sits, would be left behind in one section while others use it.
  if (Object.keys(tokens.links).length > 0) {
    throw new Error(`${file} uses a reference-style link; write the address inline`);
  }
  for (const token of tokens) {
    if (token.type === "heading" && token.depth === 1) {
      if (hasTitle) {
        throw new Error(`${file} has a second "#" heading, "${token.text}"; the site expects only the title`);
      }
      hasTitle = true;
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

export function headingId(text) {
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
  const tokens = marked.lexer(markdown);
  // Checked before rendering: marked would add a request to report errors thrown while it parses.
  marked.walkTokens(tokens, (token) => checkAndResolveToken(token, file, fileUrl));
  // The box takes focus, so that a keyboard can scroll it.
  return marked.parser(tokens).replaceAll("<table>", '<div class="scroll" tabindex="0"><table>').replaceAll("</table>", "</table></div>");
}

// Code in backticks, which is left as written, or the end of an inline link such as `](../x.md "T")`.
// It does not know `~~~` or indented code, other title quotes, or brackets in an address: the checks
// after the rewrite refuse whatever it gets wrong there.
const CODE_OR_DESTINATION = /(?<code>```[\s\S]*?```|`[^`\n]*`)|\]\(\s*(?<address><[^<>\n]*>|[^()\s]+)(?<title>\s+"[^"\n]*")?\s*\)/g;
// A Markdown escape, such as the backslash in `a\_b`: one before any ASCII punctuation.
const BACKSLASH_ESCAPE = /\\([!-/:-@[-`{-~])/g;

/**
 * Returns Markdown taken from `file` with each link's address made absolute, for readers outside the
 * repository. Refuses what `renderMarkdown` refuses, and a relative link it cannot rewrite.
 */
export function absoluteLinks(markdown, file) {
  const fileUrl = `${REPOSITORY_URL}/blob/main/${file}`;
  // Only for its refusals: these tokens are thrown away.
  new Marked().walkTokens(lexer(markdown), (token) => checkAndResolveToken(token, file, fileUrl));
  // marked cannot write Markdown back, so the addresses are replaced in the source text.
  const rewritten = markdown.replace(CODE_OR_DESTINATION, (found, ...rest) => {
    // A replacer's last argument holds the named groups.
    const { code, address, title = "" } = rest.at(-1);
    if (code) {
      return found;
    }
    const target = new URL(address.replace(/^<|>$/g, "").replace(BACKSLASH_ESCAPE, "$1"), fileUrl);
    return `](${target.href}${title})`;
  });
  // With no base, only an absolute address parses: a relative one here was missed.
  new Marked().walkTokens(lexer(rewritten), (token) => {
    if (token.type === "link" && !URL.canParse(token.href)) {
      throw new Error(`${file} has a relative link the text files cannot carry: ${token.href}. Write it as [text](address)`);
    }
  });
  // Absolute addresses render as the relative ones did, so any difference is a wrong replacement.
  if (renderMarkdown(rewritten, file) !== renderMarkdown(markdown, file)) {
    throw new Error(`${file} would read differently with its links made absolute: look for "](" in code or after a backslash`);
  }
  return rewritten;
}

/** Returns the section under `heading` in a README, and throws, naming `neededBy`, when it is gone. */
export function requiredSection({ file, sections }, heading, neededBy) {
  if (!sections.has(heading)) {
    throw new Error(`${file} has no "## ${heading}" heading, which ${neededBy} needs`);
  }
  return sections.get(heading);
}

/** Throws for a token the site must not publish, and makes a link's address absolute. */
function checkAndResolveToken(token, file, fileUrl) {
  if (token.type === "html") {
    throw new Error(`${file} holds raw HTML, which the site does not publish: ${token.raw.trim()}`);
  }
  if (token.type === "image") {
    throw new Error(`${file} holds an image, which the site cannot serve yet: ${token.href}`);
  }
  if (token.type !== "link") {
    return;
  }
  if (!URL.canParse(token.href, fileUrl)) {
    throw new Error(`${file} has a link that is not a valid address: ${token.href}`);
  }
  const target = new URL(token.href, fileUrl);
  if (!LINK_PROTOCOLS.has(target.protocol)) {
    throw new Error(`${file} links to ${token.href}, which the site does not allow`);
  }
  token.href = target.href;
}

/** The first shell block of a README's introduction, which says how to install the package. */
export function installCommand(introduction, file) {
  const block = lexer(introduction).find((token) => token.type === "code" && token.lang === "sh");
  if (!block) {
    throw new Error(`${file} has no "sh" block before its first "##" heading to show as the install command`);
  }
  return block.text;
}

/** A code block. An npm install line becomes a choice between package managers. */
export function codeBlock(source, language) {
  const commands = language === "sh" ? managerCommands(source) : undefined;
  return commands ? installChooser(commands) : codePanel(source, language);
}

/** Radio buttons and style.css show one command at a time, so the choice works without a script. */
function installChooser(commands) {
  const [[, npmCommand]] = commands;
  // Radios with one name act as one choice, so the name is made from the command, with headingId as
  // the slug maker. This assumes that a page does not repeat an install command.
  const name = `manager-${headingId(npmCommand)}`;
  const radios = commands.map(([manager], index) => {
    const checked = index === 0 ? " checked" : "";
    return `<label><input type="radio" name="${name}" value="${manager.toLowerCase()}"${checked}><span>${manager}</span></label>`;
  });
  const panels = commands.map(([manager, command]) => `<div data-manager="${manager.toLowerCase()}">\n${codePanel(command, "sh")}</div>`);
  return `<div class="install">
<fieldset><legend class="visually-hidden">Package manager</legend>
${radios.join("\n")}
</fieldset>
${panels.join("\n")}
</div>
`;
}

function codePanel(source, language) {
  // Focusable, so that a keyboard can scroll a long line into view.
  return `<pre class="panel" tabindex="0"><code>${highlight(source, language)}</code></pre>\n`;
}
