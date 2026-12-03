import assert from "node:assert/strict";
import { test } from "node:test";
import { pending, tarballName } from "../pending-release.mjs";

const manifest = { name: "@scope/thing", version: "1.2.0" };

test("names the tarball as npm does", () => {
  assert.equal(tarballName(manifest), "scope-thing-1.2.0.tgz");
});

test("publishes a version npm does not have", () => {
  assert.deepEqual(pending([manifest], { "@scope/thing": ["1.1.0"] }), { release: ["scope-thing-1.2.0.tgz"], byHand: [] });
});

test("leaves a published version alone", () => {
  assert.deepEqual(pending([manifest], { "@scope/thing": ["1.1.0", "1.2.0"] }), { release: [], byHand: [] });
});

for (const versions of [null, [], ["0.0.0-stage"]]) {
  test(`leaves the first release to the owner when npm lists ${JSON.stringify(versions)}`, () => {
    assert.deepEqual(pending([manifest], { "@scope/thing": versions }), { release: [], byHand: ["@scope/thing"] });
  });
}
