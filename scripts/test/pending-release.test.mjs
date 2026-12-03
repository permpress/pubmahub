import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changedSince, pending, tarballName } from "../pending-release.mjs";

const manifest = { name: "@scope/thing", version: "1.2.0" };
const same = () => false;
const decide = (versions, version = "1.2.0", changed = same) => pending([{ ...manifest, version }], { "@scope/thing": versions }, changed);

test("names the tarball as npm does", () => {
  assert.equal(tarballName(manifest), "scope-thing-1.2.0.tgz");
});

test("publishes a version npm does not have", () => {
  assert.deepEqual(decide(["1.1.0"]), { release: ["scope-thing-1.2.0.tgz"], byHand: [], refused: [], waiting: [] });
});

test("leaves a published version alone, whatever changed since", () => {
  assert.deepEqual(decide(["1.1.0", "1.2.0"], "1.2.0", () => true), { release: [], byHand: [], refused: [], waiting: [] });
});

for (const versions of [null, [], ["0.0.0-stage"]]) {
  test(`leaves the first release to the owner when npm lists ${JSON.stringify(versions)}`, () => {
    assert.deepEqual(decide(versions), { release: [], byHand: ["@scope/thing"], refused: [], waiting: [] });
  });
}

for (const [why, versions, version, changed, expected] of [
  ["a prerelease", ["1.1.0"], "1.2.0-rc.1", same, /not a plain x\.y\.z/],
  ["a version below one npm has", ["1.10.0"], "1.9.0", same, /below 1\.10\.0/],
  ["a package changed after its version", ["1.1.0"], "1.2.0", () => true, /raise the version again/],
]) {
  test(`refuses ${why}`, () => {
    const result = decide(versions, version, changed);
    assert.deepEqual(result.release, []);
    assert.match(result.refused[0], expected);
  });
}

const dependent = [
  { name: "@scope/base", version: "1.0.0" },
  { name: "@scope/user", version: "2.0.0", dependencies: { "@scope/base": "workspace:*" } },
];
const decideDependent = (baseOnNpm) => pending(dependent, { "@scope/base": baseOnNpm, "@scope/user": ["1.0.0"] }, same);

test("releases a package whose workspace dependency version is on npm", () => {
  const result = decideDependent(["1.0.0"]);
  assert.deepEqual([result.release, result.waiting], [["scope-user-2.0.0.tgz"], []]);
});

test("holds a package back until its workspace dependency version is on npm", () => {
  const result = decideDependent(["0.9.0"]);
  assert.deepEqual([result.release, result.waiting], [["scope-base-1.0.0.tgz"], ["@scope/user waits for @scope/base@1.0.0"]]);
});

test("sees whether a package changed after the commit that set its version", () => {
  const repository = mkdtempSync(join(tmpdir(), "pending-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repository });
  const commit = (file, text) => {
    writeFileSync(join(repository, file), text);
    git("add", "-A");
    git("commit", "-qm", file);
  };
  try {
    git("init", "-q");
    mkdirSync(join(repository, "pkg"));
    commit("pkg/package.json", '{\n  "version": "1.0.0"\n}\n');
    commit("pkg/package.json", '{\n  "version": "1.1.0"\n}\n');
    commit("elsewhere", "x");
    assert.equal(changedSince(repository, "pkg", "1.1.0"), false);
    assert.equal(changedSince(repository, "pkg", "9.9.9"), true);
    commit("tsconfig.base.json", "{}");
    assert.equal(changedSince(repository, "pkg", "1.1.0"), true);
    git("reset", "-q", "--hard", "HEAD~1");
    commit("pkg/code.js", "x");
    assert.equal(changedSince(repository, "pkg", "1.1.0"), true);
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});
