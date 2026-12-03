import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { buildSite } from "../../site/build.mjs";
import { CHAPTERS } from "../../site/chapters.mjs";
import { highlightTypeScript } from "../../site/highlight.mjs";
import { installCommand, INTRO, readSections, renderMarkdown } from "../../site/markdown.mjs";
import { chapterPage } from "../../site/pages.mjs";

test("sections split at ## headings, and the title is left out of the introduction", () => {
  const sections = readSections("# Title\n\nIntro.\n\n## First\n\nOne.\n\n### Inside\n\nStill one.\n\n## Second\n\nTwo.\n", "x.md");
  assert.deepEqual([...sections.keys()], [INTRO, "First", "Second"]);
  assert.equal(sections.get(INTRO).trim(), "Intro.");
  assert.match(sections.get("First"), /^## First[\s\S]*Still one\./);
});

test("a # line inside a code block is not a heading", () => {
  const sections = readSections("## Only\n\n```sh\n## not a heading\n```\n", "x.md");
  assert.deepEqual([...sections.keys()], [INTRO, "Only"]);
});

test("a repeated heading is refused by name", () => {
  assert.throws(() => readSections("## Twice\n\n## Twice\n", "x.md"), /x\.md has two "## Twice" headings/);
});

test("a chapter whose section is gone fails the build, naming the file and heading", () => {
  const packages = new Map([["feeds", { name: "@pubmahub/feeds", file: "packages/feeds/README.md", sections: new Map() }]]);
  const chapter = CHAPTERS.find((candidate) => candidate.slug === "ask-again");
  assert.throws(() => chapterPage(chapter, packages), /packages\/feeds\/README\.md has no "## Poll a feed" heading/);
});

test("relative links point into the repository, and other links stay", () => {
  const html = renderMarkdown("[a](../safe-fetch/README.md) [b](https://example.com/x)", "packages/feeds/README.md");
  assert.match(html, /href="https:\/\/github\.com\/permpress\/pubmahub\/blob\/main\/packages\/safe-fetch\/README\.md"/);
  assert.match(html, /href="https:\/\/example\.com\/x"/);
});

for (const [what, markdown, message] of [
  ["raw HTML", "<script>alert(1)</script>", /x\.md holds raw HTML/],
  ["inline raw HTML", "Hi <img src=x onerror=alert(1)>", /x\.md holds raw HTML/],
  ["a javascript: link", "[x](javascript:alert(1))", /x\.md links to javascript:alert\(1\)/],
  ["an image", "![x](diagram.png)", /x\.md holds an image/],
]) {
  test(`${what} is refused`, () => {
    assert.throws(() => renderMarkdown(markdown, "x.md"), message);
  });
}

test("a refusal ends with its own message", () => {
  assert.throws(() => renderMarkdown("<b>x</b>", "x.md"), { message: "x.md holds raw HTML, which the site does not publish: <b>" });
});

test("a link that is not a valid address is refused by file", () => {
  assert.throws(() => renderMarkdown("[x](http://[bad)", "x.md"), { message: "x.md has a link that is not a valid address: http://[bad" });
});

test("a reference definition inside a quote is refused", () => {
  assert.throws(() => readSections("> [a]: https://example.com\n\n## B\n\n[a]\n", "x.md"), /uses a reference-style link/);
});

test("a second title and a reference-style link are refused", () => {
  assert.throws(() => readSections("# One\n\n# Two\n", "x.md"), /x\.md has a second "#" heading, "Two"/);
  assert.throws(() => readSections("[a]\n\n[a]: https://example.com\n", "x.md"), /x\.md uses a reference-style link/);
});

test("the install command is the introduction's shell block", () => {
  assert.equal(installCommand("Text.\n\n```sh\nnpm install a b\n```\n", "x.md"), "npm install a b");
  assert.throws(() => installCommand("Text.", "x.md"), /x\.md has no "sh" block/);
});

test("code colouring escapes markup and leaves words inside strings and comments alone", () => {
  assert.equal(
    highlightTypeScript('const a = "<new>"; // if'),
    '<span class="keyword">const</span> a = <span class="string">&quot;&lt;new&gt;&quot;</span>; <span class="comment">// if</span>',
  );
  assert.equal(highlightTypeScript('"https://x"'), '<span class="string">&quot;https://x&quot;</span>');
});

test("a chapter shows its side notes before its reference text", () => {
  const sections = new Map([["Poll a feed", "## Poll a feed\n\nReference."]]);
  const html = chapterPage(
    CHAPTERS.find((candidate) => candidate.slug === "ask-again"),
    new Map([["feeds", { name: "@pubmahub/feeds", file: "packages/feeds/README.md", sections }]]),
  );
  assert.ok(html.indexOf('aria-label="Side notes"') < html.indexOf("Reference."));
});

let outDir;
let written;
before(async () => {
  outDir = await mkdtemp(join(tmpdir(), "site-"));
  written = await buildSite(outDir);
});
after(() => rm(outDir, { recursive: true, force: true }));

test("the build writes every chapter and the other pages", () => {
  const chapterFiles = CHAPTERS.map((chapter) => `guide/${chapter.slug}.html`);
  assert.deepEqual(written.toSorted(), ["index.html", "packages.html", "security.html", ...chapterFiles].toSorted());
});

test("every link between the pages leads to a file, and to an id when it names one", async () => {
  const broken = [];
  for (const path of written) {
    const html = await readFile(join(outDir, path), "utf8");
    for (const [, href] of html.matchAll(/ (?:href|src)="([^"]+)"/g)) {
      if (/^https?:/.test(href)) {
        continue;
      }
      const [file, id] = href.split("#");
      const target = file ? resolve(outDir, dirname(path), file) : join(outDir, path);
      const targetHtml = await readFile(target, "utf8").catch(() => undefined);
      if (targetHtml === undefined || (id && !targetHtml.includes(`id="${id}"`))) {
        broken.push(`${path} -> ${href}`);
      }
    }
  }
  assert.deepEqual(broken, []);
});
