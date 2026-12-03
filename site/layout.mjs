import { CHAPTERS } from "./chapters.mjs";
import { escapeHtml } from "./highlight.mjs";
import { REPOSITORY_URL } from "./markdown.mjs";

const FONTS_URL = "https://fonts.googleapis.com/css2?family=Bagel+Fat+One&family=DM+Mono:wght@400;500&family=DM+Sans:opsz,wght@9..40,400;9..40,600&display=swap";

const SECTIONS = [
  { id: "guide", label: "The guide", path: `guide/${CHAPTERS[0].slug}.html` },
  { id: "packages", label: "Packages", path: "packages.html" },
  { id: "security", label: "Security", path: "security.html" },
];

/**
 * Wraps a page body in the shared document and header. `root` is the relative path from the page to
 * the site's top folder, so that the site works under any address.
 */
export function page({ title, description, root, section, body }) {
  const links = SECTIONS.map(({ id, label, path }) => {
    const current = id === section ? ' aria-current="true"' : "";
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
<link rel="stylesheet" href="${FONTS_URL.replaceAll("&", "&amp;")}">
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
<a class="skip" href="#content">Skip to the content</a>
<header class="site">
<a class="wordmark" href="${root}index.html">pub<span>mahub</span></a>
<nav aria-label="Main">
${links}
<a href="${REPOSITORY_URL}">GitHub</a>
</nav>
</header>
${body}
</body>
</html>
`;
}

/** A page with one centred column, for everything outside the guide. */
export function singleColumn(content) {
  return `<main id="content" class="column">\n${content}\n</main>`;
}
