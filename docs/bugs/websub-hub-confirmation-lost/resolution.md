# Resolution: A hub's confirmation is lost

Detail: [detail.md](detail.md)

## The fix

Each README example now saves a state only over the revision it came from, and skips the save when nothing changed. The README also says what the conditional save must do: throw, so that the caller stops. The packages' code is unchanged.

## How it was checked

| Check | Before | After |
|---|---|---|
| The README's save after the hub's answer | Unconditional | Skipped when nothing changed; otherwise over the loaded revision |
| A test that replays a check arriving after the load, against storage that checks revisions | None | In `packages/websub/test/websub.test.ts` |
| Tests that an answer which records nothing returns the state it was given | None | For 202, 204, 429, 500, 503, a timeout, a network failure and a redirect |

The tests hold in place the behaviour the examples rely on. No test runs the README's text, so no test fails on the old example.

## Left for later

The corrected README reaches npm with the next `websub` release.
