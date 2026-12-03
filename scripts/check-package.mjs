#!/usr/bin/env node
// Builds and packs each publishable package, checks what would ship, then installs the
// tarballs together into an empty project and uses them. Third-party dependencies may be
// fetched from npm.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// `portable` names the exports that must run where Node modules do not exist.
// A package comes after those it depends on, so that they are built first.
export const PACKAGES = [
  { directory: "packages/safe-fetch", portable: [".", "./workers"] },
  { directory: "packages/feeds", portable: [".", "./untrusted"] },
];
const REQUIRED = ["LICENSE", "README.md", "package.json"];
const BUILT = /^dist\/[\w.-]+(\/[\w.-]+)*\.(js|d\.ts)$/;
const NOT_BUILT = /(^|\/)(test|tests|fixtures|__tests__)\/|\.(test|spec)\./;

/** What is wrong with the list of files a package would publish. */
export function checkFiles(manifest, files) {
  const problems = REQUIRED.filter((file) => !files.includes(file)).map((file) => `missing ${file}`);
  for (const file of files) {
    if (!REQUIRED.includes(file) && (!BUILT.test(file) || NOT_BUILT.test(file))) problems.push(`must not ship ${file}`);
  }
  for (const [name, targets] of Object.entries(manifest.exports ?? {})) {
    for (const target of Object.values(targets)) {
      if (!files.includes(target.replace(/^\.\//, ""))) problems.push(`export ${name} points at missing ${target}`);
    }
  }
  if (manifest.private) problems.push("the package is private");
  if (Object.keys(manifest.dependencies ?? {}).some((dep) => String(manifest.dependencies[dep]).startsWith("workspace:"))) {
    problems.push("a workspace: dependency would not install");
  }
  return problems;
}

const SPECIFIER = /\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

/** Node modules reachable from `entry` through relative imports. `read` returns a file's text. */
export function nodeImports(entry, read) {
  const seen = new Set();
  const found = [];
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, specifier] of read(file).matchAll(SPECIFIER)) {
      if (specifier.startsWith("node:")) found.push(`${file} imports ${specifier}`);
      else if (specifier.startsWith(".")) visit(posix.join(posix.dirname(file), specifier));
    }
  };
  visit(posix.normalize(entry));
  return found;
}

const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

/** Builds and packs into `destination`, and returns the packed manifest, tarball, and problems. */
export function checkPackage({ directory, portable }, destination) {
  const cwd = join(ROOT, directory);
  run(process.execPath, [join(ROOT, "scripts/build-package.mjs")], cwd);
  // pnpm, unlike npm, writes the version of a workspace dependency into the packed manifest.
  const packed = JSON.parse(run("pnpm", ["pack", "--json", "--pack-destination", destination], cwd));
  const tarball = join(destination, basename(packed.filename));
  const manifest = JSON.parse(run("tar", ["-xOzf", tarball, "package/package.json"], cwd));
  const problems = checkFiles(manifest, packed.files.map((file) => file.path));
  if (problems.length === 0) {
    for (const name of portable) {
      problems.push(...nodeImports(manifest.exports[name].default, (file) => readFileSync(join(cwd, file), "utf8")));
    }
  }
  return { manifest, tarball, problems };
}

/** Installs the tarballs into an empty project, imports every export, and type-checks that use. */
function consume(packages, work) {
  const project = join(work, "consumer");
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
  const tarballs = packages.map(({ tarball }) => tarball);
  run("npm", ["install", "--prefer-offline", "--ignore-scripts", "--no-audit", "--no-fund", ...tarballs], project);
  const names = packages.flatMap(({ manifest }) => Object.keys(manifest.exports).map((key) => manifest.name + key.slice(1)));
  const imports = names.map((name, i) => `import * as m${i} from "${name}";`).join("\n");
  writeFileSync(join(project, "use.ts"), `${imports}\nconsole.log(${names.map((_, i) => `Object.keys(m${i}).length`).join(", ")});\n`);
  const require = createRequire(import.meta.url);
  const typescript = dirname(require.resolve("typescript/package.json"));
  const types = dirname(dirname(require.resolve("@types/node/package.json")));
  const options = ["--noEmit", "--strict", "--module", "nodenext", "--target", "es2024", "--lib", "es2024", "--types", "node", "--typeRoots", types];
  run(process.execPath, [join(typescript, "bin", "tsc"), ...options, "use.ts"], project);
  run(process.execPath, ["use.ts"], project);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // `--out <dir>` keeps the checked tarballs, so a release publishes exactly what was checked.
  const out = process.argv[2] === "--out" ? resolve(process.argv[3]) : undefined;
  if (out) mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "check-package-"));
  let failed = false;
  try {
    const packages = PACKAGES.map((target) => ({ target, ...checkPackage(target, work) }));
    for (const { target, problems } of packages) {
      for (const problem of problems) console.error(`${target.directory}: ${problem}`);
      failed ||= problems.length > 0;
    }
    if (!failed) {
      consume(packages, work);
      for (const { manifest, tarball } of packages) {
        // Only tarballs that passed every check reach the output directory.
        if (out) copyFileSync(tarball, join(out, basename(tarball)));
        console.log(`package: ok (${manifest.name}@${manifest.version})`);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}
