# W5: Offer npm, pnpm, and Bun, and say where each package runs

| Field | Value |
|---|---|
| ID | `W5` |
| Status | `done` |
| Plan | [plan](../../plans/docs-site-install-and-runtimes.md), D1 to D3 |
| Depends on | W4 |
| ADRs | 0006 |
| Branch | `docs/w5-install-and-runtimes` |
| PR title | `docs: offer pnpm and bun, and say where each package runs` |
| Size | M |
| PR | #30 |

## Goal

The docs show how to install each package with npm, pnpm, or Bun, and say how far each is supported on Node, Cloudflare Workers, Bun, and in browsers.

## Context

The [plan](../../plans/docs-site-install-and-runtimes.md) holds the measurements and decisions.

## Scope

**In scope:** the three package READMEs, the site's install blocks, the packages page, the home page's pointer to it, and the install lines in `llms.txt`.

**Out of scope:** testing Bun or browsers in CI, a browser transport, and a release.

## Target files

| File | Change |
|---|---|
| `packages/*/README.md` | A "Where it runs" section |
| `site/install.mjs` | (new) the commands and the chooser |
| `site/markdown.mjs`, `site/pages.mjs`, `site/llms.mjs`, `site/style.css` | Use and style them |
| `scripts/test/site.test.mjs` | Tests |

## Steps

- [x] Write the support sections from the plan's measurements.
- [x] Add the chooser, test first.
- [x] Show the sections on the packages page.
- [x] Check in a browser at desktop and phone widths, and by keyboard.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A shell block that is not one `npm install` line | Shown as written |
| JavaScript off | The choice still works |
| A package README without "Where it runs" | The build fails, naming the file |

## Acceptance criteria

Every install block on the published site offers npm, pnpm, and Bun, and the packages page says where each package runs.

## Tests

Node tests of the commands and the pages. The chooser is checked in a browser.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`.

## Risks and open questions

None beyond the plan's.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03, in #30.

**Built:** a "Where it runs" section in each package README, the npm, pnpm, and Bun choice on every install block, the sections on the packages page, a pointer from the home page, and the other commands in `llms.txt`.

**Deviations:** on narrow screens the copy button takes its own row, because its longest message would cover the choices.

**Reviews:** two `/code-review` rounds and one readability review; findings and fixes are in the commit messages. The building agent did the writing review of the new copy.

**Checked on 2026-12-03:** `bun add` and `pnpm add` installed the published packages into empty projects, and the imports loaded. In Chrome, on a local build: the choice moved by arrow key; copying with a stand-in clipboard gave the shown command; pages at 360px and 1280px had no sideways scroll; and in a frame with scripts off, the choice still switched commands.

**Published site, 2026-12-03, at `9984e24`:** the deploy succeeded, and all 23 published files matched a local build byte for byte. That build has seven install blocks, on the home page, three chapters, and the packages page, and each offers npm, pnpm, and Bun. The packages page says where each of the three packages runs.
