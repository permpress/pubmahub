// The documentation as plain text for language models, after the proposal at https://llmstxt.org/.
import { CHAPTERS, chapterSections } from "./chapters.mjs";
import { absoluteLinks, installCommand, INTRO, REPOSITORY_URL } from "./markdown.mjs";
import { managerCommands } from "./install.mjs";
import { SUMMARY } from "./summary.mjs";

/** Where the site is published. The text files are read away from it, so their links are absolute. */
export const SITE_URL = "https://permpress.github.io/pubmahub/";

/**
 * Returns a map from each text file's path in the site to its content. `packages` is as for
 * `chapterPage`, and `policy` is the sections of SECURITY.md.
 */
export function textFiles(packages, policy) {
  const chapters = CHAPTERS.map((chapter) => [`guide/${chapter.slug}.md`, chapterText(chapter, packages)]);
  return new Map([["llms.txt", indexText(packages)], ["llms-full.txt", fullText(packages, policy)], ...chapters]);
}

export function indexText(packages) {
  const chapterLines = CHAPTERS.map((chapter) => `- [${chapter.name}](${SITE_URL}guide/${chapter.slug}.md): ${chapter.lede}`);
  const packageLines = [...packages.values()].map(({ name, version, file, sections }) => {
    const install = installChoices(installCommand(sections.get(INTRO), file));
    return `- [${name}](https://www.npmjs.com/package/${name}): version ${version}. Install with ${install}.`;
  });
  return `# pubmahub

> ${SUMMARY}

Feeds, and the addresses in them, come from strangers. Request those addresses with the checks of \`@pubmahub/safe-fetch\`, and sanitise any HTML from a feed before showing it.

## Guide

${chapterLines.join("\n")}

## Packages

${packageLines.join("\n")}

## More

- [Everything in one file](${SITE_URL}llms-full.txt): the three packages' READMEs and the security policy
- [Source repository](${REPOSITORY_URL})
`;
}

/** The command in code marks, or the three managers' commands when `source` is a plain npm install. */
function installChoices(source) {
  const commands = managerCommands(source);
  if (!commands) {
    return `\`${source}\``;
  }
  const [npmCommand, pnpmCommand, bunCommand] = commands.map(([, command]) => `\`${command}\``);
  return `${npmCommand}, ${pnpmCommand}, or ${bunCommand}`;
}

function chapterText(chapter, packages) {
  const { name: packageName, file } = packages.get(chapter.packageFolder);
  const reference = chapterSections(chapter, packages).map((section) => section.trim()).join("\n\n");
  const notes = chapter.notes.map((note) => `- ${noteAsMarkdown(note)}`).join("\n");
  return `# ${chapter.name}

Package: \`${packageName}\`

${chapter.lede}

${notes}

${absoluteLinks(reference, file)}
`;
}

const NOTE_MARKS = new Map([["strong", "**"], ["em", "*"], ["code", "`"]]);

/** Rewrites a side note's HTML, which may use only the tags in `NOTE_MARKS`. */
export function noteAsMarkdown(note) {
  // `name` is all that stands between the brackets, so a tag with attributes is not in `NOTE_MARKS`.
  return note.replace(/<\/?([^<>]+)>/g, (tag, name) => {
    if (!NOTE_MARKS.has(name)) {
      throw new Error(`the side note "${note}" uses ${tag}, which has no Markdown form here`);
    }
    return NOTE_MARKS.get(name);
  });
}

function fullText(packages, policy) {
  const documents = [...packages.values()].map(({ name, file, sections }) => wholeDocument(name, file, sections));
  return `${[...documents, wholeDocument("Security", "SECURITY.md", policy)].join("\n\n")}\n`;
}

/** A Markdown file put back together from its sections, under `title`. */
function wholeDocument(title, file, sections) {
  const body = [...sections.values()].map((section) => section.trim()).filter(Boolean);
  return `# ${title}\n\n${absoluteLinks(body.join("\n\n"), file)}`;
}
