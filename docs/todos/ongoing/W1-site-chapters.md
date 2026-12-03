# W1: Build the guide pages from the READMEs

| Field | Value |
|---|---|
| ID | `W1` |
| Status | `ongoing` |
| Plan | [plan](../../plans/docs-site.md), D1, D2, D3, and D6; D-004 in the [decision log](../../guidelines/stop-and-ask.md) |
| Depends on | None |
| ADRs | 0006 |
| Branch | `feat/w1-site-chapters` |
| PR title | `feat(site): build the guide from the package readmes` |
| Size | L (one build and its stylesheet; split no further without shipping unstyled pages) |
| PR | — |

## Goal

A command builds the guide, packages, and security pages in the chosen look.

## Context

The [plan](../../plans/docs-site.md) holds the chosen layouts, the look, and the table of chapters.

## Scope

**In scope:** the build script, chapter list, templates, stylesheet, code colouring, `make site`, and a CI run of it.

**Out of scope:** The pipeline home page (W2) and deploying (W3).

## Target files

| File | Change |
|---|---|
| `site/build.mjs` | (new) writes `site/dist/` |
| `site/chapters.mjs` | (new) chapters, their README sections, and side notes |
| `site/*.mjs`, `site/style.css` | (new) page templates, Markdown and code rendering, the look |
| `scripts/test/site.test.mjs` | (new) tests of the build |
| `Makefile`, `.github/workflows/ci.yml`, `package.json` | `make site`; run code checks when a package README changes; add `marked` |

## Steps

- [ ] Add `marked` 18.3.0 and `make site`.
- [ ] Read README sections by heading and fail on a missing or repeated heading. The plan's "Introduction" is the text before the first `##`.
- [ ] Rewrite README links so that they work on the site.
- [ ] Build the six chapters in the plan's table, a packages page, and a security page, with a temporary home page that lists the chapters.
- [ ] Change the `changes` filter in `ci.yml` so that a package README or `SECURITY.md` counts as code, and update the Makefile's header comment. `make test` runs a full build, so the `code` job covers it.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A heading a chapter needs is renamed | The build fails and names the file and heading |
| A `#` line inside a code block | Not read as a heading |
| A relative link in a README | Points to the right page or to GitHub |
| A 360 pixel wide screen | No sideways page scroll; wide code and tables scroll inside their box |

## Acceptance criteria

Every internal link resolves. A real browser shows each page at desktop and phone widths.

## Tests

Node tests of section reading, link rewriting, code colouring, and a full build with a link check.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`, `docs/agents/commands.md`, `docs/agents/ci-and-release.md`, the root `README.md`, and the "In scope" sentence in `SECURITY.md` (add `site/`).

## Risks and open questions

README prose was written for npm. A chapter may need a heading added or reworded there.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
