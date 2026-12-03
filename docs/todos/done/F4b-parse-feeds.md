# F4b: Parse RSS, Atom, and JSON Feed

| Field | Value |
|---|---|
| ID | `F4b` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D6, D7, and the API block |
| Depends on | F4a |
| ADRs | [0003](../../decisions/0003-items-are-identified-within-a-feed.md) |
| Branch | `feat/f4b-parse-feeds` |
| PR title | `feat(feeds): parse RSS, Atom and JSON Feed` |
| Size | L |
| PR | — |

## Goal

`parseFeed` returns feed information and identified items for RSS 0.9x, 1.0, 2.0, Atom, and JSON Feed, podcasts included.

## Context

The [plan](../../plans/shared-feed-packages.md) API block defines the result. `UntrustedHtml` wraps published HTML.

## Scope

**In scope:** Mapping, identity and fingerprints, enclosures and durations, item and retained-text limits, the `untrusted` export.

**Out of scope:** Discovery (F6), polling (F5), publishing (F7).

## Target files

| File | Change |
|---|---|
| `packages/feeds/src/` | `parseFeed`, mappers, identity, types |
| `packages/feeds/test/` | (new) fixtures |
| `packages/feeds/README.md` | (new) |

## Steps

- [x] Map each format.
- [x] Choose IDs in the order of D6; detect duplicates.
- [x] Specify and implement the first fingerprint.
- [x] Cap items and retained text.
- [x] Measure a large synthetic podcast.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Two items with one ID | distinct IDs and a warning |
| An item with no ID, link, or enclosure | a content hash |
| Relative addresses under `xml:base` | resolved |
| More items than the limit | truncated with a warning |
| Not a feed | `ok: false` |

## Acceptance criteria

Fixtures for each format parse on Node and in the Workers runtime.

## Tests

Synthetic fixtures only; one size measurement recorded in the README.

## Verification

```sh
make ci
```

## Docs to update

`packages/feeds/README.md`, `README.md`.

## Risks and open questions

An item limit can miss the newest items in a feed ordered oldest first.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] Reviewed by one agent, then a second pass on the fixes; findings and fixes in commit messages
- [ ] `/writing-review`: not run on the README
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03. The [package README](../../../packages/feeds/README.md) lists the behaviour, identity and fingerprint rules, limits, and one measurement.

- Items, kept text, JSON size, and the total size of returned items are limited.
- Fingerprints apply no Unicode normalisation, which took quadratic time on hostile input.
- The package is private until it is released. Tested with synthetic documents only, not with real feeds.
- Workers memory and CPU are unmeasured.
