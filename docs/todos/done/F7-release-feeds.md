# F7: Release feeds

| Field | Value |
|---|---|
| ID | `F7` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D11 to D13 |
| Depends on | F3, F5, F6 |
| ADRs | [0004](../../decisions/0004-packages-are-public-on-npm.md), [0005](../../decisions/0005-releases-publish-on-merge.md) |
| Branch | `build/f7-release-feeds` |
| PR title | `build(feeds): prepare the first release` |
| Size | M |
| PR | [#15](https://github.com/permpress/pubmahub/pull/15) |

## Goal

Anyone can install `@pubmahub/feeds` from npm, and a fresh project polls a feed with the installed packages.

## Context

`feeds` depends on `safe-fetch` from the same workspace, which `npm pack` does not rewrite into a version.

## Scope

**In scope:** Build output, package files, packing with workspace dependencies, a release guard for those dependencies.

**Out of scope:** Publishing the first version, which is the owner's.

## Target files

| File | Change |
|---|---|
| `packages/feeds/package.json`, `tsconfig.build.json`, `README.md`, `LICENSE` | publishable |
| `scripts/check-package.mjs`, `scripts/pending-release.mjs` | workspace dependencies |

## Steps

- [x] Build and pack `feeds`; install both tarballs into an empty project.
- [x] Hold back a package whose workspace dependency is not on npm.
- [x] The owner publishes the first version and adds a trusted publisher.
- [x] A fresh project polls a feed with the installed packages.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A `workspace:` range left in a packed manifest | the check fails |
| A dependency version npm does not have | that package waits |

## Acceptance criteria

A fresh project installs the release and polls a feed.

## Tests

The package check, and unit tests for the release guard.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/ci-and-release.md`, the package README.

## Risks and open questions

The first release waits for the owner.

## Definition of done

- [x] Claimed: this file is in `ongoing/`
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Live test before release

2026-12-03, with the owner's yes. Node 24 fetched public feeds with `nodeTransport` and polled each twice. Nothing ran on Workers.

| Checked | Result |
|---|---|
| 11 feeds read: RSS 2.0, RSS 1.0, Atom, JSON Feed, and two podcasts | Parsed with unique identifiers; every second poll made then was `unchanged` |
| A 355-episode and a 500-item podcast | About 0.6 s and 1.1 s, fetch included |
| Discovery on four sites | Each listed its feeds |
| Hubs | Found where a feed declared one |
| One YouTube channel address | Answered 404; another channel worked |
| A feed declaring its namespaces with `https` | Content and authors were lost: [bug](../../bugs/https-namespaces-lose-content/README.md) |

## Preparation record

2026-12-03. `feeds` 0.1.0 and `safe-fetch` packed from this branch were installed into an empty project, which polled two real feeds: content and authors arrived, and the second poll was `unchanged`.

Reviews: a high-effort code review (3 findings), a low second round (2), and a readability review. Findings and fixes are in the commit messages.

**Decided:** `feeds` asks for `safe-fetch` `^0.1.2` ([D-002](../../guidelines/stop-and-ask.md)).

## Implementation Record

2026-12-03.

- The owner published `@pubmahub/feeds` 0.1.0 with `scripts/first-release.sh`.
- A fresh project installed it and `safe-fetch` 0.1.2 from npm, discovered a feed, and polled two real feeds: content and authors arrived, and each second poll was `unchanged`. The package's `dist` and README matched a build of `main`.
- The fresh project was a short script on Node. No full application has used the packages, and nothing ran on Workers.
- The first version was staged from the owner's machine, so it carries no provenance.
- The owner confirmed adding a trusted publisher for `feeds`. Version 0.1.1, with no code changes, is its first release through it.
