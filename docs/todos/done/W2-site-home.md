# W2: Add the pipeline home page

| Field | Value |
|---|---|
| ID | `W2` |
| Status | `done` |
| Plan | [plan](../../plans/docs-site.md), D4 and D5; D-004 in the [decision log](../../guidelines/stop-and-ask.md) |
| Depends on | W1 |
| ADRs | 0006 |
| Branch | `feat/w2-site-home` |
| PR title | `feat(site): add the pipeline home page` |
| Size | M |
| PR | [#25](https://github.com/permpress/pubmahub/pull/25) |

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

- [x] Write the steps and every answer each call can give.
- [x] Render all of them as HTML, then let the script show one at a time.
- [x] Type-check every snippet: write them to a temporary folder with a `tsconfig.json` that extends the root one and includes only those files, then run `tsc -p` on it. TypeScript 7.0.2 offers no stable compiler API.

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
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03. The home page has five steps and 18 answers. A test writes each answer's code to a temporary project and type-checks it. For polling, subscribing, and receiving, it also checks that the answers match the package's own values. Other tests check the order of saves, and that a loaded state is saved only over its revision.

The first review found that a save after the hub's answer could undo the hub's check. The page now saves only over the revision it loaded. The websub README's example has the same fault and is fixed separately.

In Chrome: every step and answer link showed exactly its panel, a changed address opened its panel, and no answer widened a 356 pixel page. One answer was chosen with the Tab and Return keys on the first version.

Not checked: the page with JavaScript off in a browser (a test checks that its HTML hides nothing), a screen reader, other browsers, and a real phone. The finding and renewing answers have no package type to compare against.
