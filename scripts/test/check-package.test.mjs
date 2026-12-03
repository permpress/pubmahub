import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFiles, nodeImports } from "../check-package.mjs";

const manifest = { exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } } };
const good = ["LICENSE", "README.md", "package.json", "dist/index.js", "dist/index.d.ts"];

test("accepts built files, the licence, and the readme", () => {
  assert.deepEqual(checkFiles(manifest, good), []);
});

for (const file of ["test/address.test.ts", "dist/test/helper.js", "dist/address.test.js", "src/index.ts", "fixtures/feed.xml", ".env", "dist/notes.md"]) {
  test(`refuses to ship ${file}`, () => {
    assert.deepEqual(checkFiles(manifest, [...good, file]), [`must not ship ${file}`]);
  });
}

test("reports missing files and exports that point nowhere", () => {
  assert.deepEqual(checkFiles(manifest, ["package.json", "README.md", "dist/index.js"]), [
    "missing LICENSE",
    "export . points at missing ./dist/index.d.ts",
  ]);
});

test("refuses private packages and workspace dependencies", () => {
  const bad = { ...manifest, private: true, dependencies: { other: "workspace:*" } };
  assert.deepEqual(checkFiles(bad, good), ["the package is private", "a workspace: dependency would not install"]);
});

test("finds Node modules reached through relative imports", () => {
  const files = {
    "dist/index.js": 'export { a } from "./a.js";\nimport "./index.js";',
    "dist/a.js": 'import { lookup } from "node:dns/promises";\nconst b = await import("./deep/b.js");',
    "dist/deep/b.js": 'import "node:http";\nimport { c } from "../index.js";',
  };
  assert.deepEqual(nodeImports("./dist/index.js", (file) => files[file]), [
    "dist/a.js imports node:dns/promises",
    "dist/deep/b.js imports node:http",
  ]);
});
