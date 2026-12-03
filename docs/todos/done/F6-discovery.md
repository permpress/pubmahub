# F6: Discover feeds and hubs

| Field | Value |
|---|---|
| ID | `F6` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), the API block and D5 |
| Depends on | F2, F4b |
| ADRs | None |
| Branch | `feat/f6-discovery` |
| PR title | `feat(feeds): discover feeds and hubs` |
| Size | M |
| PR | [#13](https://github.com/permpress/pubmahub/pull/13) |

## Goal

A caller learns which feeds a web page advertises, and which WebSub hubs and topic address a fetched document names.

## Context

The [WebSub Recommendation](https://www.w3.org/TR/websub/#discovery) puts HTTP `Link` headers before links inside the document.

## Scope

**In scope:** `discoverHubs`, `discoverFeeds`, `Link` header parsing, links in an HTML head.

**Out of scope:** Polling (F5), subscribing (F8), guessing common feed paths.

## Target files

| File | Change |
|---|---|
| `packages/feeds/src/discover.ts`, `link-header.ts`, `html-head.ts` | (new) |
| `packages/feeds/test/discover.test.ts` | (new) |
| `packages/feeds/README.md` | use and limits |

## Steps

- [x] Parse `Link` headers.
- [x] Read links from an HTML head, in bounded time.
- [x] `discoverHubs`: headers, then the feed or page.
- [x] `discoverFeeds`: fetch with `safeFetch`; report failures.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Hubs in both headers and document | the headers' |
| Commas and semicolons inside a `Link` address or quoted value | not split |
| An address that is not a web address | dropped |
| A page that is itself a feed | that feed |
| A failed or refused request | an error, not an empty list |
| Deeply nested markup in a head | read quickly |

## Acceptance criteria

Every edge case passes on Node and in the Workers runtime.

## Tests

Synthetic documents and a fake transport. No network.

## Verification

```sh
make ci
```

## Docs to update

`packages/feeds/README.md`, the plan's API block.

## Risks and open questions

Pages that put feed links outside the head are not found.

## Definition of done

- [x] Claimed: this file is in `ongoing/`
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03.

- `discoverFeeds` returns `{ ok, feeds }` or `{ ok: false, error }`, and each feed has a `family`. The plan's API block is updated.
- Hub discovery skips items, so links after them are found.
- Reviews: a high-effort code review, a medium second round, and readability reviews. Findings and fixes are in the commit messages.
- Tested with synthetic documents and a fake transport only. No real site was fetched.
- Left as follow-ups: an XML feed that cannot be read at all is treated as a web page, and a `<base>` applies only to links after it.
- `feeds` takes `safe-fetch` from the workspace. Releasing `feeds` needs the package check to handle that.
