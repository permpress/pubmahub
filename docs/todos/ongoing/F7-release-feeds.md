# F7: Release feeds

| Field | Value |
|---|---|
| ID | `F7` |
| Status | `ongoing` |
| Plan | [plan](../../plans/shared-feed-packages.md), D11 to D13 |
| Depends on | F3, F5, F6 |
| ADRs | [0004](../../decisions/0004-packages-are-public-on-npm.md), [0005](../../decisions/0005-releases-publish-on-merge.md) |
| Branch | `build/f7-release-feeds` |
| PR title | `build(feeds): prepare the first release` |
| Size | M |
| PR | — |

## Goal

Anyone can install `@pubmahub/feeds` from npm, and an application polls a feed with the installed packages.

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

- [ ] Build and pack `feeds`; install both tarballs into an empty project.
- [ ] Hold back a package whose workspace dependency is not on npm.
- [ ] The owner publishes the first version and adds a trusted publisher.
- [ ] An application polls a feed with the installed packages.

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
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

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
