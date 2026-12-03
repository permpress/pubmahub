# W2: Add the pipeline home page

| Field | Value |
|---|---|
| ID | `W2` |
| Status | `ongoing` |
| Plan | [plan](../../plans/docs-site.md), D4 and D5; D-004 in the [decision log](../../guidelines/stop-and-ask.md) |
| Depends on | W1 |
| ADRs | 0006 |
| Branch | `feat/w2-site-home` |
| PR title | `feat(site): add the pipeline home page` |
| Size | M |
| PR | — |

## Goal

The home page lets a reader pick a step and an answer, and see the code and the next move.

## Context

The [plan](../../plans/docs-site.md) holds the chosen layouts and look.

## Scope

**In scope:** the home page content, its script, and the type check of its code.

**Out of scope:** Deploying (W3).

## Target files

| File | Change |
|---|---|
| `site/pipeline.mjs` | (new) steps, answers, and code |
| `site/home.js` | (new) shows one step and answer at a time |
| `scripts/test/site-pipeline.test.mjs` | (new) type-checks the code and checks answer names |

## Steps

- [ ] Write the steps and every answer each call can give.
- [ ] Render all of them as HTML, then let the script show one at a time.
- [ ] Type-check every snippet: write them to a temporary folder with a `tsconfig.json` that extends the root one and includes only those files, then run `tsc -p` on it. TypeScript 7.0.2 offers no stable compiler API.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| JavaScript off | Every step and answer is readable in order |
| Keyboard only | Every step and answer can be chosen, and the choice is announced |
| A snippet that uses a removed export | `make test` fails |

## Acceptance criteria

A real browser: choosing each step and answer shows its panel, at desktop and phone widths.

## Tests

Node tests of the rendered HTML and the snippet type check.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`.

## Risks and open questions

None.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
