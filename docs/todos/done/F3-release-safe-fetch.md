# F3: Release safe-fetch alone

| Field | Value |
|---|---|
| ID | `F3` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D11 to D13 |
| Depends on | F2 |
| ADRs | [0004](../../decisions/0004-packages-are-public-on-npm.md) |
| Branch | `build/f3-release-safe-fetch` |
| PR title | `build(safe-fetch): prepare the first release` |
| Size | M |
| PR | — |

## Goal

Anyone can install `@pubmahub/safe-fetch` from npm.

## Context

The npm organization exists, by the owner's report. Security reports go through GitHub private vulnerability reporting.

## Scope

**In scope:** Build output, package files, a packed-content check, a staged release workflow.

**Out of scope:** Releasing other packages (F7, F10).

## Target files

| File | Change |
|---|---|
| `packages/safe-fetch/package.json`, `README.md` | public metadata, security reporting |
| `scripts/check-package.mjs` | (new) packed-content check |
| `scripts/build-package.mjs`, `packages/safe-fetch/tsconfig.build.json` | (new) build |
| `.github/workflows/release.yml` | (new) staged publish |

## Steps

- [x] Link security reporting from the package README.
- [x] Add the build and the packed-content check.
- [x] The owner staged and approved the first version.
- [x] The owner added a trusted publisher. Disallowing tokens is not confirmed.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A test file or fixture in the packed output | check fails |

## Acceptance criteria

A fresh project installs the released version.

## Tests

The packed-content check has a failing case.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/ci-and-release.md`.

## Risks and open questions

The release waits for two-factor sign-in on npm and the owner's approval.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] Reviewed by one agent; findings and fixes in commit messages
- [ ] `/writing-review`: not run
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Preparation record

2026-12-03. Version 0.1.0 builds, packs, installs into an empty project, and type-checks there. The release workflow has never run.

## Implementation Record

2026-12-03.

- `@pubmahub/safe-fetch` 0.1.0 is on npm, staged and approved by the owner with `scripts/first-release.sh` and npm.
- A fresh project installed it from the registry, imported all three exports, and saw a loopback address refused. Its `dist`, README, and licence matched a build of `main`.
- Approval was refused until npm's automated review finished.
- The first version was staged from the owner's machine, so it carries no provenance.
- The trusted publisher was added, by the owner's report. The Release workflow has never run, so it is unproven.
- Not confirmed: that publishing with tokens is disallowed.
