# F9: Receive deliveries and keep subscriptions alive

| Field | Value |
|---|---|
| ID | `F9` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D3, D4, D14, and the delivery rules |
| Depends on | F4b, F8 |
| ADRs | None |
| Branch | `feat/f9-websub-delivery` |
| PR title | `feat(websub): receive deliveries and renew subscriptions` |
| Size | M |
| PR | [#19](https://github.com/permpress/pubmahub/pull/19) |

## Goal

A caller takes in a hub's delivery only when it can trust it, and learns when to renew a subscription or give up on an unanswered change.

## Context

The [WebSub Recommendation](https://www.w3.org/TR/websub/), sections 7 and 8. A hub may sign with SHA-1, SHA-256, SHA-384, or SHA-512.

## Scope

**In scope:** `handleDelivery`, `needsRenewal`, `expirePending`.

**Out of scope:** Parsing the delivered feed, scheduling, publishing (F10).

## Target files

| File | Change |
|---|---|
| `packages/websub/src/delivery.ts`, `renewal.ts` | (new) |
| `packages/websub/test/` | tests |
| `packages/websub/README.md` | use and rules |

## Steps

- [x] Answer deliveries by the plan's table.
- [x] Check signatures in constant time.
- [x] Say when a renewal is due, and expire unanswered changes.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A valid signature under each method | the content |
| A bad, missing, or unknown-method signature | 2xx and no content |
| No secret, or a body over the limit | 2xx, poll the topic |
| Nothing active while a subscribe is pending | 503 |
| No record, ended, or lapsed with nothing pending | 410 |
| A pending or abandoned secret during a renewal | accepted |
| A failed renewal | deliveries keep working |

## Acceptance criteria

Every delivery row passes on Node and in the Workers runtime.

## Tests

Synthetic signed requests and fixed times. No network.

## Verification

```sh
make ci
```

## Docs to update

`packages/websub/README.md`, the plan.

## Risks and open questions

No real hub is contacted until F10, which needs the owner's typed yes.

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

- `handleDelivery` changes no state, so it returns none. The plan's API block is updated.
- A failed or unanswered subscribe delays the next renewal. A wish to unsubscribe is remembered until the hub agrees.
- A replaced secret is accepted for a day at most; dropped ones for up to 30 days, at most four.
- Reviews: a high-effort security review, a low second round, and a readability review. Findings and fixes are in the commit messages.
- Tested with synthetic signed requests only. No real hub was contacted.
