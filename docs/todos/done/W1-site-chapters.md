# W1: Build the guide pages from the READMEs

| Field | Value |
|---|---|
| ID | `W1` |
| Status | `done` |
| Plan | [plan](../../plans/docs-site.md), D1, D2, D3, and D6; D-004 in the [decision log](../../guidelines/stop-and-ask.md) |
| Depends on | None |
| ADRs | 0006 |
| Branch | `feat/w1-site-chapters` |
| PR title | `feat(site): build the guide from the package readmes` |
| Size | L (one build and its stylesheet; split no further without shipping unstyled pages) |
| PR | [#24](https://github.com/permpress/pubmahub/pull/24) |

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

- [x] Add `marked` 18.3.0 and `make site`.
- [x] Read README sections by heading and fail on a missing or repeated heading. The plan's "Introduction" is the text before the first `##`.
- [x] Rewrite README links so that they work on the site.
- [x] Build the six chapters in the plan's table, a packages page, and a security page, with a temporary home page that lists the chapters.
- [x] Change the `changes` filter in `ci.yml` so that a package README or `SECURITY.md` counts as code, and update the Makefile's header comment. `make test` runs a full build, so the `code` job covers it.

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
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03. `make site` writes nine pages. In Chrome, all nine were loaded in frames 360, 900, and 1280 pixels wide: no page scrolled sideways. One guide page was viewed by eye at desktop width, and another two at 360 pixels. On one guide page, the first Tab press showed the skip link.

Not checked: a full keyboard pass, other browsers, a screen reader, and a real phone.

The reviews added refusals of raw HTML, images, and unsafe links in the Markdown, and moved side notes above the reference text on narrow screens. The side notes were written for the site. The home page is a list of chapters until W2.
