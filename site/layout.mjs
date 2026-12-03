import { CHAPTERS } from "./chapters.mjs";
import { escapeHtml } from "./html.mjs";
import { REPOSITORY_URL } from "./markdown.mjs";

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Bagel+Fat+One&family=DM+Mono:wght@400;500&family=DM+Sans:opsz,wght@9..40,400;9..40,600&display=swap";

const NAV_LINKS = [
  { id: "guide", label: "The guide", path: `guide/${CHAPTERS[0].slug}.html` },
  { id: "packages", label: "Packages", path: "packages.html" },
  { id: "security", label: "Security", path: "security.html" },
];

/**
 * Wraps a page body in the shared document and header. `root` is the relative path from the page to
 * the site's top folder, so that the site works under any address. `script` names a file in that
 * folder to run on this page, besides the copy buttons. `markdownPath` is the page's text version,
 * relative to the page.
 */
export function page({ title, description, root, currentNavId, script, markdownPath, body }) {
  const scripts = ["copy.js", ...(script ? [script] : [])];
  const scriptTags = scripts.map((name) => `<script src="${root}${name}" defer></script>`).join("\n");
  const alternate = markdownPath ? `\n<link rel="alternate" type="text/markdown" href="${markdownPath}">` : "";
  const links = NAV_LINKS.map(({ id, label, path }) => {
    const current = id === currentNavId ? ' aria-current="true"' : "";
    return `<a href="${root}${path}"${current}>${label}</a>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${escapeHtml(FONTS_URL)}">
<link rel="stylesheet" href="${root}style.css">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}apple-touch-icon.png">${alternate}
${scriptTags}
</head>
<body>
<a class="skip" href="#content">Skip to the content</a>
<header class="site">
<a class="wordmark" href="${root}index.html"><img src="${root}logo.svg" alt="" width="36" height="36">pub<span>mahub</span></a>
<nav aria-label="Main">
${links}
<a href="${REPOSITORY_URL}">GitHub</a>
</nav>
</header>
${body}
<footer class="site">
<p>The docs as text, for language models: <a href="${root}llms.txt">llms.txt</a> · <a href="${root}llms-full.txt">llms-full.txt</a></p>
</footer>
</body>
</html>
`;
}

/** A page with one centred column, for everything outside the guide. */
export function singleColumn(content) {
  return `<main id="content" class="column">\n${content}\n</main>`;
}
