# Resolution: A subscription the hub confirmed stays pending

Detail: [detail.md](detail.md)

## The fix

The README examples now skip the save when nothing changed, and save every loaded state only over its revision. The delivery example passes the content type to the parser. The packages' code is unchanged.

## How it was checked

| Check | Before | After |
|---|---|---|
| The README's save after the hub's answer | Unconditional | Skipped when nothing changed; otherwise over the loaded revision |
| Tests of the behaviour the example relies on | None | Two, in `packages/websub/test/websub.test.ts` |

The tests hold the library's behaviour in place. No test runs the README text, so no test fails on the old example.

## Left for later

The corrected README reaches npm with the next `websub` release.
