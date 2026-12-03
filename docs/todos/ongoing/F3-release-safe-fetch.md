# F3: Release safe-fetch alone

| Field | Value |
|---|---|
| ID | `F3` |
| Status | `ongoing` |
| Plan | [plan](../../plans/shared-feed-packages.md), D11 to D13 |
| Depends on | F2 |
| ADRs | [0004](../../decisions/0004-packages-are-public-on-npm.md) |
| Branch | `build/f3-release-safe-fetch` |
| PR title | `build(safe-fetch): publish the first version` |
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
| `.github/workflows/release.yml` | (new) staged publish |

## Steps

- [ ] Link security reporting from the package README.
- [ ] Add the build and the packed-content check.
- [ ] With the owner's typed yes, stage the first version for their approval.
- [ ] Bind trusted publishing, then disallow tokens.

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
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
