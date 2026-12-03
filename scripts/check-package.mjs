#!/usr/bin/env node
// Builds and packs each publishable package, checks what would ship, then installs the
// tarball into an empty project and uses it. No network is needed.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// `portable` names the exports that must run where Node modules do not exist.
export const PACKAGES = [{ directory: "packages/safe-fetch", portable: [".", "./workers"] }];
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

/** Builds and packs into `destination`, and returns the tarball path and the problems found. */
export function checkPackage({ directory, portable }, destination) {
  const cwd = join(ROOT, directory);
  run(process.execPath, [join(ROOT, "scripts/build-package.mjs")], cwd);
  const manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
  const [packed] = Object.values(JSON.parse(run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", destination], cwd)));
  const problems = checkFiles(manifest, packed.files.map((file) => file.path));
  if (problems.length === 0) {
    for (const name of portable) {
      problems.push(...nodeImports(manifest.exports[name].default, (file) => readFileSync(join(cwd, file), "utf8")));
    }
  }
  return { manifest, tarball: join(destination, basename(packed.filename)), problems };
}

/** Installs the tarball into an empty project, imports every export, and type-checks a use of it. */
function consume(manifest, tarball, work) {
  const project = join(work, "consumer");
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", tarball], project);
  const names = Object.keys(manifest.exports).map((key) => manifest.name + key.slice(1));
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
    for (const target of PACKAGES) {
      const { manifest, tarball, problems } = checkPackage(target, work);
      if (problems.length === 0) consume(manifest, tarball, work);
      for (const problem of problems) console.error(`${target.directory}: ${problem}`);
      if (problems.length > 0) failed = true;
      else {
        // Only a tarball that passed every check reaches the output directory.
        if (out) copyFileSync(tarball, join(out, basename(tarball)));
        console.log(`package: ok (${manifest.name}@${manifest.version})`);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}
