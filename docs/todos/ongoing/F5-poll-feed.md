# F5: Poll a feed politely

| Field | Value |
|---|---|
| ID | `F5` |
| Status | `ongoing` |
| Plan | [plan](../../plans/shared-feed-packages.md), D3, D4, and the API block |
| Depends on | F2, F4b, F6 |
| ADRs | None |
| Branch | `feat/f5-poll-feed` |
| PR title | `feat(feeds): poll a feed` |
| Size | M |
| PR | — |

## Goal

A caller fetches a feed again only as far as needed, and learns what changed, when to return, and whether the feed moved or is gone.

## Context

State is plain JSON that the caller stores. Work can repeat and arrive out of order.

## Scope

**In scope:** `newPollState`, `pollFeed`, validators, body digest, redirects, `Retry-After`, backoff, hub discovery on new content.

**Out of scope:** Scheduling and storage, `Cache-Control`, push (F8, F9).

## Target files

| File | Change |
|---|---|
| `packages/feeds/src/poll.ts` | (new) |
| `packages/feeds/test/poll.test.ts` | (new) |
| `packages/feeds/README.md` | use, outcomes, and saving order |

## Steps

- [ ] Send validators and compare a digest of the body.
- [ ] Turn answers and failures into outcomes.
- [ ] Back off, and honour `Retry-After`.
- [ ] Report a permanent move.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| 304, or the same body again | `unchanged` |
| A body that does not parse | `failed`, keeping the old validators |
| 410 | `gone` |
| 429 or 503 with `Retry-After` | `rate-limited` until then |
| A temporary redirect anywhere in the chain | no permanent move |
| Repeated failures | longer waits, up to a limit |
| The same state polled twice | the same new revision |

## Acceptance criteria

Every edge case passes on Node and in the Workers runtime.

## Tests

A fake transport and fixed times. No network.

## Verification

```sh
make ci
```

## Docs to update

`packages/feeds/README.md`, the plan's API block.

## Risks and open questions

Publishers that change something on every response defeat both validators and the digest.

## Definition of done

- [x] Claimed: this file is in `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
