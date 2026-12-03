import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { buildSite } from "../../site/build.mjs";
import { CHAPTERS } from "../../site/chapters.mjs";
import { highlight } from "../../site/highlight.mjs";
import { managerCommands } from "../../site/install.mjs";
import { indexText, noteAsMarkdown, SITE_URL } from "../../site/llms.mjs";
import { absoluteLinks, installCommand, INTRO, readSections, renderMarkdown, REPOSITORY_URL } from "../../site/markdown.mjs";
import { chapterPage, packagesPage } from "../../site/pages.mjs";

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

const mark = (kind, html) => `<span class="tok-${kind}">${html}</span>`;

test("code colouring escapes markup and leaves words inside strings and comments alone", () => {
  assert.equal(
    highlight('const a = "<new>"; // if', "ts"),
    `${mark("keyword", "const")} a = ${mark("string", "&quot;&lt;new&gt;&quot;")}; ${mark("comment", "// if")}`,
  );
  assert.equal(highlight('"https://x"', "ts"), mark("string", "&quot;https://x&quot;"));
});

test("numbers, constants, type names, and calls each have their own kind", () => {
  assert.equal(
    highlight("load(null, 2_000_000, new Date())", "ts"),
    `${mark("call", "load")}(${mark("constant", "null")}, ${mark("constant", "2_000_000")}, ${mark("keyword", "new")} ${mark("type", "Date")}())`,
  );
});

test("a keyword used as a property name is not marked as one", () => {
  assert.equal(highlight("a.from({ new: 1, of: b.new })", "ts"), `a.${mark("call", "from")}({ new: ${mark("constant", "1")}, of: b.new })`);
  assert.equal(highlight("[...new Set()]", "ts"), `[...${mark("keyword", "new")} ${mark("type", "Set")}()]`);
});

test("default before its colon is a keyword, and type as a variable name is not", () => {
  assert.equal(highlight("  default:\n    y;", "ts"), `  ${mark("keyword", "default")}:\n    y;`);
  assert.equal(highlight("const type = a; type Bee = a;", "ts"), `${mark("keyword", "const")} type = a; ${mark("keyword", "type")} ${mark("type", "Bee")} = a;`);
});

test("digits inside a name are part of the name", () => {
  assert.equal(highlight("sha256 = base64url", "ts"), "sha256 = base64url");
});

test("a shell line marks its command, options, package names, and comment", () => {
  assert.equal(
    highlight("npm install -D @pubmahub/feeds # <dev>", "sh"),
    `${mark("call", "npm")} install ${mark("constant", "-D")} ${mark("string", "@pubmahub/feeds")} ${mark("comment", "# &lt;dev&gt;")}`,
  );
});

test("a block in another language is only escaped", () => {
  assert.equal(highlight("if <x>", ""), "if &lt;x&gt;");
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

test("the build writes every page, and the text files for language models", () => {
  const chapterFiles = CHAPTERS.flatMap((chapter) => [`guide/${chapter.slug}.html`, `guide/${chapter.slug}.md`]);
  assert.deepEqual(written.toSorted(), ["index.html", "packages.html", "security.html", "llms.txt", "llms-full.txt", ...chapterFiles].toSorted());
});

const read = (path) => readFile(join(outDir, path), "utf8");

test("llms.txt has a title and a summary, and links every chapter's text to a file", async () => {
  const index = await read("llms.txt");
  assert.match(index, /^# pubmahub\n\n> \S/);
  const siteUrls = [...index.matchAll(/\]\(([^)]+)\)/g)].map(([, url]) => url).filter((url) => url.startsWith(SITE_URL));
  // One per chapter, and llms-full.txt.
  assert.equal(siteUrls.length, CHAPTERS.length + 1);
  for (const url of siteUrls) {
    assert.ok(written.includes(url.slice(SITE_URL.length)), url);
  }
});

test("a chapter's text holds its warnings as Markdown, then its README sections", async () => {
  const text = await read("guide/ask-again.md");
  assert.match(text, /^# Ask again, politely\n/);
  assert.match(text, /- \*\*Save the items before the state,\*\*/);
  assert.ok(text.indexOf("- **Save the items") < text.indexOf("## Poll a feed"));
  assert.doesNotMatch(text.split("## Poll a feed")[0], /<[a-z]/);
});

test("the full text holds every package's README and the security policy", async () => {
  const full = await read("llms-full.txt");
  for (const heading of ["# @pubmahub/safe-fetch", "# @pubmahub/feeds", "# @pubmahub/websub", "# Security"]) {
    assert.ok(`\n${full}`.includes(`\n${heading}\n`), heading);
  }
});

test("a relative link is made absolute in the text files", () => {
  assert.equal(
    absoluteLinks("[a](../safe-fetch/README.md) [b](https://example.com/x)", "packages/feeds/README.md"),
    "[a](https://github.com/permpress/pubmahub/blob/main/packages/safe-fetch/README.md) [b](https://example.com/x)",
  );
});

for (const [what, markdown, expected] of [
  ["a link with a title", '[a](../x.md "T")', `[a](${REPOSITORY_URL}/blob/main/packages/x.md "T")`],
  ["an address in angle brackets", "[a](<../x y.md>)", `[a](${REPOSITORY_URL}/blob/main/packages/x%20y.md)`],
  ["an escaped address with spaces around it", "[a]( ../a\\_b.md )", `[a](${REPOSITORY_URL}/blob/main/packages/a_b.md)`],
  ["a real link beside links shown in code", "`[b](../x.md)` [b](../x.md)\n\n```md\n[b](../x.md)\n```", `\`[b](../x.md)\` [b](${REPOSITORY_URL}/blob/main/packages/x.md)\n\n\`\`\`md\n[b](../x.md)\n\`\`\``],
]) {
  test(`${what} is made absolute, and only the link`, () => {
    assert.equal(absoluteLinks(markdown, "packages/feeds/README.md"), expected);
  });
}

for (const [what, markdown] of [
  ["a tilde fence", "~~~ts\nhandlers[type](event)\n~~~"],
  ["an indented block", "    handlers[type](event)"],
  ["inline code over two lines", "`a\n[x](y.md)`"],
  ["brackets that are not a link", "\\[not a link\\](b.md)"],
  ["an address with an escaped bracket", "[a](foo\\)bar.md)"],
]) {
  test(`text that the rewrite would change in ${what} is refused`, () => {
    assert.throws(() => absoluteLinks(markdown, "x.md"), /x\.md (would read differently|has a relative link)/);
  });
}

for (const note of ['<a href="https://example.com">x</a>', '<span class="c">x</span>', "line<br/>"]) {
  test(`a side note with ${note.split(/[ >/]/)[0]}> and more is refused`, () => {
    assert.throws(() => noteAsMarkdown(note), /has no Markdown form here/);
  });
}

test("an object key named default, and type before in, are not keywords", () => {
  assert.equal(highlight("  default: 1,", "ts"), `  default: ${mark("constant", "1")},`);
  assert.equal(highlight("if (type in map) {}", "ts"), `${mark("keyword", "if")} (type ${mark("keyword", "in")} map) {}`);
});

test("a relative link with a single-quoted title is refused, naming the file", () => {
  assert.throws(() => absoluteLinks("[a](../x.md 'T')", "x.md"), /x\.md has a relative link the text files cannot carry/);
});

/** The WCAG relative luminance of a `#rrggbb` colour. */
function luminance(colour) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(colour.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

test("each kind of token has its own colour, readable on the code panel", async () => {
  const css = await read("style.css");
  const variables = Object.fromEntries([...css.matchAll(/(--[\w-]+): (#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]));
  const colours = ["keyword", "string", "constant", "type", "call", "comment"].map((kind) => {
    const value = css.match(new RegExp(`\\.tok-${kind} \\{ color: ([^;]+);`))?.[1];
    assert.ok(value, `${kind} has no colour`);
    return value.startsWith("var(") ? variables[value.slice(4, -1)] : value;
  });
  assert.equal(new Set(colours).size, colours.length);
  for (const colour of colours) {
    const contrast = (luminance(variables["--panel"]) + 0.05) / (luminance(colour) + 0.05);
    assert.ok(contrast >= 5, `${colour}: ${contrast.toFixed(2)}`);
  }
});

test("every page loads the copy script, and every chapter names its Markdown", async () => {
  for (const path of written.filter((file) => file.endsWith(".html"))) {
    assert.match(await read(path), /<script src="(\.\.\/)?copy\.js" defer><\/script>/, path);
  }
  assert.match(await read("guide/subscribe.html"), /<link rel="alternate" type="text\/markdown" href="subscribe\.md">/);
});

test("every page shows the logo and names both icons", async () => {
  for (const path of written.filter((file) => file.endsWith(".html"))) {
    const html = await read(path);
    assert.match(html, /<link rel="icon" href="(\.\.\/)?favicon\.svg" type="image\/svg\+xml">/, path);
    assert.match(html, /<link rel="apple-touch-icon" href="(\.\.\/)?apple-touch-icon\.png">/, path);
    assert.match(html, /<img src="(\.\.\/)?logo\.svg" alt=""/, path);
  }
});

test("an npm install line is offered for pnpm and Bun too", () => {
  assert.deepEqual(managerCommands("npm install @a/b @a/c"), [
    ["npm", "npm install @a/b @a/c"],
    ["pnpm", "pnpm add @a/b @a/c"],
    ["Bun", "bun add @a/b @a/c"],
  ]);
});

for (const [what, source] of [
  ["another command", "pnpm install"],
  ["an install of nothing", "npm install"],
  ["two lines", "npm install a\nnpm test"],
  ["an option, which the managers may spell differently", "npm install --save-dev a"],
]) {
  test(`a shell block with ${what} gets no other managers' commands`, () => {
    assert.equal(managerCommands(source), undefined);
  });
}

test("an install block holds a command for each manager, with npm chosen at first", () => {
  const html = renderMarkdown("```sh\nnpm install @a/b\n```", "x.md");
  assert.match(html, /<input type="radio" name="[\w-]+" value="npm" checked>/);
  assert.equal(html.match(/<pre /g).length, 3);
  assert.doesNotMatch(renderMarkdown("```sh\nmake ci\n```", "x.md"), /radio/);
});

test("the install choices on one page do not share their radio buttons", async () => {
  const html = await read("packages.html");
  const names = [...html.matchAll(/name="(manager-[\w-]+)" value="npm"/g)].map(([, name]) => name);
  assert.equal(names.length, 3);
  assert.equal(new Set(names).size, 3);
});

test("the packages page says where each package runs", async () => {
  const html = await read("packages.html");
  assert.equal(html.match(/>Where it runs<\/h3>/g).length, 3);
  assert.match(html, /<td>Bun<\/td>/);
});

test("a package README that does not say where it runs fails the build by name", () => {
  const sections = new Map([[INTRO, "A package.\n\n```sh\nnpm install a\n```\n"]]);
  const packages = new Map([["feeds", { name: "a", version: "1", file: "packages/feeds/README.md", sections }]]);
  assert.throws(() => packagesPage(packages), /packages\/feeds\/README\.md has no "## Where it runs" heading/);
});

test("llms.txt gives the pnpm and Bun commands", async () => {
  assert.match(await read("llms.txt"), /`npm install @pubmahub\/safe-fetch`, `pnpm add @pubmahub\/safe-fetch`, or `bun add @pubmahub\/safe-fetch`/);
});

test("llms.txt gives an install line with an option as written", () => {
  const sections = new Map([[INTRO, "```sh\nnpm install --save-dev a\n```\n"]]);
  const text = indexText(new Map([["a", { name: "a", version: "1", file: "a/README.md", sections }]]));
  assert.match(text, /Install with `npm install --save-dev a`\.$/m);
});

test("every link between the pages leads to a file, and to an id when it names one", async () => {
  const broken = [];
  for (const path of written.filter((file) => file.endsWith(".html"))) {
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
