import { CHAPTERS, chapterSections } from "./chapters.mjs";
import { codeBlock, headingId, installCommand, INTRO, renderMarkdown, REPOSITORY_URL, requiredSection } from "./markdown.mjs";
import { page, singleColumn } from "./layout.mjs";
import { STEPS } from "./pipeline.mjs";
import { SUMMARY } from "./summary.mjs";

/**
 * `packages` maps a package's folder name to `{ name, version, file, sections }`, where `file` is the
 * README's path from the repository root and `sections` is what `readSections` returned for it.
 */
export function chapterPage(chapter, packages) {
  const index = CHAPTERS.indexOf(chapter);
  const { name: packageName, file } = packages.get(chapter.packageFolder);
  const reference = chapterSections(chapter, packages);
  // The notes come before the reference text, so that a narrow screen shows the warnings first.
  const body = `<div class="guide">
${chapterList(chapter)}
<main id="content">
<div class="opening">
<p class="kicker"><span class="caps">Chapter ${index + 1}</span> · ${packageName} · <a href="${chapter.slug}.md">Markdown</a></p>
<h1>${chapter.title} <span>${chapter.titleAccent}</span></h1>
<p class="lede">${chapter.lede}</p>
</div>
<section class="notes" aria-label="Side notes">
${chapter.notes.map((note) => `<div>${note}</div>`).join("\n")}
</section>
<div class="reference">
${renderMarkdown(reference.join("\n\n"), file)}
${previousAndNext(index)}
</div>
</main>
</div>`;
  const markdownPath = `${chapter.slug}.md`;
  return page({ title: `${chapter.name} · pubmahub`, description: chapter.lede, root: "../", currentNavId: "guide", markdownPath, body });
}

function chapterList(currentChapter) {
  const entries = CHAPTERS.map((chapter, index) => {
    const current = chapter === currentChapter ? ' aria-current="page"' : "";
    return `<li><a href="${chapter.slug}.html"${current}><span class="number">${index + 1}</span><span>${chapter.name}</span></a></li>`;
  });
  return `<nav class="chapters" aria-label="Chapters">
<p class="caps">The life of a feed</p>
<ol>
${entries.join("\n")}
</ol>
</nav>`;
}

function previousAndNext(index) {
  const previous = CHAPTERS[index - 1];
  const next = CHAPTERS[index + 1];
  const previousLink = previous ? `<a href="${previous.slug}.html">← ${index}. ${previous.name}</a>` : "<span></span>";
  const nextLink = next ? `<a href="${next.slug}.html">${index + 2}. ${next.name} →</a>` : "";
  return `<nav class="turn" aria-label="Previous and next chapter">${previousLink}${nextLink}</nav>`;
}

export function packagesPage(packages) {
  const entries = [...packages].map(([folder, { name, version, file, sections }]) => {
    const [summary] = sections.get(INTRO).trim().split("\n\n");
    const chapterLinks = CHAPTERS.filter((chapter) => chapter.packageFolder === folder)
      .map((chapter) => `<a href="guide/${chapter.slug}.html">${chapter.name}</a>`)
      .join(" · ");
    return `<h2 id="${folder}">${name}</h2>
${renderMarkdown(summary, file)}
${codeBlock(installCommand(sections.get(INTRO), file), "sh")}
${whereItRuns(folder, { file, sections })}
<p>Version ${version} · <a href="https://www.npmjs.com/package/${name}">npm</a> · <a href="${REPOSITORY_URL}/blob/main/${file}">README</a></p>
<p>In the guide: ${chapterLinks}</p>`;
  });
  const body = singleColumn(`<h1>Three <span>packages</span></h1>\n${entries.join("\n")}`);
  return page({ title: "Packages · pubmahub", description: "The three pubmahub packages and how to install them.", root: "", currentNavId: "packages", body });
}

function whereItRuns(folder, readme) {
  const heading = "Where it runs";
  const section = requiredSection(readme, heading, "the packages page");
  const textUnderHeading = section.slice(section.indexOf("\n"));
  // The README's "##" line becomes an <h3> under the package's name, with the folder in its id because
  // the page has this heading once for each package.
  return `<h3 id="${folder}-${headingId(heading)}">${heading}</h3>\n${renderMarkdown(textUnderHeading, readme.file)}`;
}

/** `policy` is the sections of SECURITY.md. */
export function securityPage(policy) {
  const body = singleColumn(`<h1>Report a problem <span>in private</span></h1>
${renderMarkdown([...policy.values()].join("\n\n"), "SECURITY.md")}
<h2 id="limits">Know the limits</h2>
<ul>
<li><a href="guide/fetch-safely.html#protection-on-workers-is-weaker">Protection on Workers is weaker</a> than on Node.</li>
<li><a href="guide/read-it.html#treat-everything-as-untrusted">Treat everything a feed says as untrusted.</a></li>
<li><a href="guide/receive-and-renew.html#protect-the-callback">Protect each callback address.</a></li>
</ul>`);
  return page({ title: "Security · pubmahub", description: "How to report a security problem, and the limits to know.", root: "", currentNavId: "security", body });
}

export function homePage() {
  const stepTabs = STEPS.map((step, index) => {
    return `<li><a href="#${step.id}" data-step="${step.id}" data-answer="${answerId(step, step.answers[0])}"><span class="step-number">0${index + 1}</span><strong>${step.label}</strong><code>${step.functionName}</code></a></li>`;
  });
  const body = `<main id="content" class="home">
<h1>Follow a feed <span>from the web to your database</span></h1>
<p class="lede">${SUMMARY} Choose the step you are on, then what happened.</p>
<p>The code leaves out imports. <code>net</code> is what you pass to <code>safeFetch</code>. Other names that the packages do not export stand for your own code.</p>
<nav aria-label="Steps"><ol class="steps">
${stepTabs.join("\n")}
</ol></nav>
${STEPS.map(stepPanel).join("\n")}
<p id="announcement" class="visually-hidden" role="status"></p>
${codeBlock("npm install @pubmahub/safe-fetch @pubmahub/feeds @pubmahub/websub", "sh")}
<p>Supported on Node 24 and Cloudflare Workers, and tried on Bun. <a href="packages.html">Where each package runs</a></p>
</main>`;
  return page({ title: "pubmahub: feeds and WebSub for TypeScript", description: "TypeScript packages for feeds and WebSub push, on Node and Cloudflare Workers.", root: "", script: "home.js", body });
}

function chapterName(slug) {
  return CHAPTERS.find((chapter) => chapter.slug === slug).name;
}

function answerId(step, answer) {
  return `${step.id}-${headingId(answer.name)}`;
}

function stepPanel(step) {
  const question = `${step.label}: what happened?`;
  const choices = step.answers.map((answer) => `<a href="#${answerId(step, answer)}" data-answer="${answerId(step, answer)}">${answer.name}</a>`);
  const answerArticles = step.answers.map((answer) => `<article class="answer" id="${answerId(step, answer)}">
<div class="code">
${codeBlock(`${step.sharedCode}\n${answer.code}`, "ts")}</div>
<div class="meaning">
<h3>${answer.title}</h3>
<p>${answer.meaning}</p>
<p><strong>Do next:</strong> ${answer.nextMove}</p>
<p><a href="guide/${step.chapterSlug}.html">Read the chapter: ${chapterName(step.chapterSlug)}</a></p>
</div>
</article>`);
  return `<section class="step" id="${step.id}">
<h2>${question}</h2>
<nav class="choices" aria-label="${question}">
${choices.join("\n")}
</nav>
${answerArticles.join("\n")}
</section>`;
}
