#!/usr/bin/env node
// Writes the docs site into site/dist from the package READMEs and SECURITY.md.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAPTERS } from "./chapters.mjs";
import { textFiles } from "./llms.mjs";
import { readSections } from "./markdown.mjs";
import { chapterPage, homePage, packagesPage, securityPage } from "./pages.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PACKAGE_FOLDERS = ["safe-fetch", "feeds", "websub"];
/** Files in `site/` that are published as they are. */
const ASSETS = ["style.css", "home.js", "copy.js"];

export async function buildSite(outDir) {
  const packages = new Map();
  for (const folder of PACKAGE_FOLDERS) {
    const file = `packages/${folder}/README.md`;
    const { name, version } = JSON.parse(await readFile(join(ROOT, "packages", folder, "package.json"), "utf8"));
    const sections = readSections(await readFile(join(ROOT, file), "utf8"), file);
    packages.set(folder, { name, version, file, sections });
  }
  const policy = readSections(await readFile(join(ROOT, "SECURITY.md"), "utf8"), "SECURITY.md");

  const pages = new Map([
    ["index.html", homePage()],
    ["packages.html", packagesPage(packages)],
    ["security.html", securityPage(policy)],
    ...CHAPTERS.map((chapter) => [`guide/${chapter.slug}.html`, chapterPage(chapter, packages)]),
  ]);
  // After the pages, whose building names a missing heading.
  const files = new Map([...pages, ...textFiles(packages, policy)]);

  // Everything is read and rendered before the old site is removed, so a bad source leaves it alone.
  const assets = await Promise.all(ASSETS.map(async (name) => [name, await readFile(join(ROOT, "site", name))]));
  await rm(outDir, { recursive: true, force: true });
  for (const [path, text] of files) {
    await mkdir(dirname(join(outDir, path)), { recursive: true });
    await writeFile(join(outDir, path), text);
  }
  for (const [name, bytes] of assets) {
    await writeFile(join(outDir, name), bytes);
  }
  return [...files.keys()];
}

if (import.meta.main) {
  const written = await buildSite(join(ROOT, "site", "dist"));
  console.log(`site: wrote ${written.length} pages and text files to site/dist`);
}
