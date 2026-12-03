# F5: Poll a feed politely

| Field | Value |
|---|---|
| ID | `F5` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D3, D4, and the API block |
| Depends on | F2, F4b, F6 |
| ADRs | None |
| Branch | `feat/f5-poll-feed` |
| PR title | `feat(feeds): poll a feed` |
| Size | M |
| PR | [#14](https://github.com/permpress/pubmahub/pull/14) |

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

- [x] Send validators and compare a digest of the body.
- [x] Turn answers and failures into outcomes.
- [x] Back off, and honour `Retry-After`.
- [x] Report a permanent move.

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
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03.

- Validators are tied to the address that sent them. A 304 from another address is asked for again without conditions.
- A damaged body is reported once, saves no validators, and leaves out an item the document was cut off inside. That also changes `parseFeed`.
- Hubs are reported only with `updated`. `Cache-Control` is ignored.
- Reviews: a high-effort code review, a medium second round, and a readability review. Findings and fixes are in the commit messages.
- Tested with a fake transport and fixed times. No real feed was polled.
