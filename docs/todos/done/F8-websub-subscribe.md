# F8: Subscribe, verify, and unsubscribe

| Field | Value |
|---|---|
| ID | `F8` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D3, D4, D14, and the subscription rules |
| Depends on | F2, F6 |
| ADRs | None |
| Branch | `feat/f8-websub-subscribe` |
| PR title | `feat(websub): subscribe to a hub and answer its checks` |
| Size | M |
| PR | [#18](https://github.com/permpress/pubmahub/pull/18) |

## Goal

A caller asks a WebSub hub to start or stop sending a feed, and answers the hub's verification and denial requests, over plain JSON state.

## Context

The [WebSub Recommendation](https://www.w3.org/TR/websub/) of 2 June 2026, sections 5 and 8.

## Scope

**In scope:** A new private `packages/websub`; `prepareSubscribe`, `prepareUnsubscribe`, `recordHubResponse`, `handleVerification`.

**Out of scope:** Deliveries, renewal timing, and expiring pending changes (F9). Publishing (F10).

## Target files

| File | Change |
|---|---|
| `packages/websub/` | (new) |

## Steps

- [x] Build the requests and the state.
- [x] Record the hub's answer.
- [x] Answer verification and denial.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| An HTTP hub | no secret is sent |
| A renewal | the same callback; the active secret stays until verified |
| A changed hub or topic | a new record with a new callback |
| Verification for another topic, a mode nobody asked for, or a strange challenge | 404 |
| A hub's answer arriving after the verification | changes nothing |
| 307 or 308 | the caller may resend, unless a secret would go over HTTP |
| A denial | the subscription ends |

## Acceptance criteria

A fake hub reaches an active subscription; every verification and denial row passes on Node and in the Workers runtime.

## Tests

Synthetic requests and fixed times. No network.

## Verification

```sh
make ci
```

## Docs to update

`packages/websub/README.md`, `docs/agents/layout.md`, the plan.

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

- A repeated subscribe keeps the pending secret. Replaced and dropped secrets stay in `abandoned`, at most four, for F9 to accept in deliveries.
- A check nothing asked for may shorten a lease, never extend it.
- `recordSubscribeResponse` in the first API sketch became `recordHubResponse`, and takes no time.
- Reviews: a high-effort security review, a low second round, and a readability review. Findings and fixes are in the commit messages.
- Tested with synthetic requests only. No real hub was contacted. The package is private.
