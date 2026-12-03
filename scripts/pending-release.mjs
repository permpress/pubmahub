#!/usr/bin/env node
// Lists the packages whose current version is not on npm yet.
//   pending-release.mjs                  writes `pending=<tarball names>` for the workflow
//   pending-release.mjs --prune <dir>    deletes the tarballs in <dir> that must not publish
import { appendFileSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PACKAGES } from "./check-package.mjs";

/** npm publishes this version to hold a name whose first release is only staged. */
const PLACEHOLDER = "0.0.0-stage";

export const tarballName = ({ name, version }) => `${name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`;

/** `published` maps a package name to its versions on npm, or null when npm does not know it. */
export function pending(manifests, published) {
  const release = [];
  const byHand = [];
  for (const manifest of manifests) {
    const versions = (published[manifest.name] ?? []).filter((version) => version !== PLACEHOLDER);
    // Trusted publishing is set up on an existing package, so a new name cannot publish itself.
    if (versions.length === 0) byHand.push(manifest.name);
    else if (!versions.includes(manifest.version)) release.push(tarballName(manifest));
  }
  return { release, byHand };
}

async function versionsOf(name) {
  const response = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm answered ${response.status} for ${name}`);
  return Object.keys((await response.json()).versions ?? {});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const manifests = PACKAGES.map(({ directory }) => JSON.parse(readFileSync(join(root, directory, "package.json"), "utf8")));
  const published = Object.fromEntries(await Promise.all(manifests.map(async ({ name }) => [name, await versionsOf(name)])));
  const { release, byHand } = pending(manifests, published);
  for (const name of byHand) console.log(`::warning::${name} is not on npm; its first release is run by hand`);
  console.log(`to publish: ${release.join(" ") || "nothing"}`);
  if (process.argv[2] === "--prune") {
    const directory = resolve(process.argv[3]);
    for (const file of readdirSync(directory)) if (!release.includes(file)) rmSync(join(directory, file));
  } else if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `pending=${release.join(" ")}\n`);
}
