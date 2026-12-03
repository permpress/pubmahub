#!/usr/bin/env node
// Lists the packages whose current version is not on npm yet.
//   pending-release.mjs                  writes `pending=<tarball names>` for the workflow
//   pending-release.mjs --prune <dir>    deletes the tarballs in <dir> that must not publish
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PACKAGES } from "./check-package.mjs";
import { versionsOf, workspaceDependencies } from "./registry.mjs";

/** npm publishes this version to hold a name whose first release is only staged. */
const PLACEHOLDER = "0.0.0-stage";

export const tarballName = ({ name, version }) => `${name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`;

const STABLE = /^(\d+)\.(\d+)\.(\d+)$/;

/** Positive when stable version `a` is above `b`. */
function compare(a, b) {
  const [x, y] = [a, b].map((version) => STABLE.exec(version).slice(1).map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function refusal({ version }, versions, changed) {
  if (!STABLE.test(version)) return `${version} is not a plain x.y.z version, which is all this workflow publishes`;
  const above = versions.find((other) => STABLE.test(other) && compare(other, version) > 0);
  if (above) return `${version} is below ${above}, which npm already has`;
  if (changed) return `the package changed after ${version} was set; raise the version again`;
  return undefined;
}

/**
 * `published` maps a package name to its versions on npm, or null when npm does not know it.
 * `changedSinceRaise` says whether a package changed after its version was set. A package
 * waits until npm has the local version of each workspace dependency: packing writes that
 * version into the package, so publishing earlier would make it impossible to install.
 */
export function pending(manifests, published, changedSinceRaise) {
  const release = [];
  const byHand = [];
  const refused = [];
  const waiting = [];
  const localVersion = (name) => manifests.find((manifest) => manifest.name === name)?.version;
  const isLocalVersionOnNpm = (name) => (published[name] ?? []).includes(localVersion(name));
  for (const manifest of manifests) {
    const { name, version } = manifest;
    const versions = (published[name] ?? []).filter((other) => other !== PLACEHOLDER);
    // Trusted publishing is set up on an existing package, so a new name cannot publish itself.
    if (versions.length === 0) byHand.push(name);
    else if (!versions.includes(version)) {
      const reason = refusal(manifest, versions, changedSinceRaise(manifest));
      if (reason) refused.push(`${name}: ${reason}`);
      else {
        const missing = workspaceDependencies(manifest).filter((dependency) => !isLocalVersionOnNpm(dependency));
        if (missing.length === 0) release.push(tarballName(manifest));
        else waiting.push(`${name} waits for ${missing.map((dependency) => `${dependency}@${localVersion(dependency)}`).join(", ")}`);
      }
    }
  }
  return { release, byHand, refused, waiting };
}

/** Files outside a package that decide what its build produces. */
const BUILD_INPUTS = ["tsconfig.base.json", "scripts/build-package.mjs", "pnpm-lock.yaml"];

/**
 * True unless the package is as it was in the commit that set this version. Without this,
 * a retry or an unrelated edit would publish code the version was never meant for.
 */
export function changedSince(repository, directory, version) {
  const git = (...args) => execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
  const line = `"version": *"${version.replace(/[.+]/g, "\\$&")}"`;
  const raised = git("log", "-1", "--format=%H", "-E", `-G${line}`, "--", `${directory}/package.json`);
  return raised === "" || git("diff", "--name-only", raised, "HEAD", "--", directory, ...BUILD_INPUTS) !== "";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const directories = new Map();
  const manifests = PACKAGES.map(({ directory }) => {
    const manifest = JSON.parse(readFileSync(join(root, directory, "package.json"), "utf8"));
    directories.set(manifest.name, directory);
    return manifest;
  });
  const published = Object.fromEntries(await Promise.all(manifests.map(async ({ name }) => [name, await versionsOf(name)])));
  const changed = ({ name, version }) => changedSince(root, directories.get(name), version);
  const { release, byHand, refused, waiting } = pending(manifests, published, changed);
  for (const wait of waiting) console.log(`::warning::${wait} to reach npm; then re-run all jobs`);
  for (const name of byHand) console.log(`::warning::${name} is not on npm; publish its first version with scripts/first-release.sh`);
  for (const reason of refused) console.log(`::error::${reason}`);
  if (refused.length > 0) process.exit(1);
  console.log(`to publish: ${release.join(" ") || "nothing"}`);
  if (process.argv[2] === "--prune") {
    const directory = resolve(process.argv[3]);
    for (const file of readdirSync(directory)) if (!release.includes(file)) rmSync(join(directory, file));
  } else if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `pending=${release.join(" ")}\n`);
}
