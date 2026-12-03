# W5: Offer npm, pnpm, and Bun, and say where each package runs

| Field | Value |
|---|---|
| ID | `W5` |
| Status | `ongoing` |
| Plan | [plan](../../plans/docs-site-install-and-runtimes.md), D1 to D3 |
| Depends on | W4 |
| ADRs | 0006 |
| Branch | `docs/w5-install-and-runtimes` |
| PR title | `docs: offer pnpm and bun, and say where each package runs` |
| Size | M |
| PR | — |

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

- [ ] Write the support sections from the plan's measurements.
- [ ] Add the chooser, test first.
- [ ] Show the sections on the packages page.
- [ ] Check in a browser at desktop and phone widths, and by keyboard.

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
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
