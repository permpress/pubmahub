# W4: Mark more of the code, copy it, and publish the docs as text

| Field | Value |
|---|---|
| ID | `W4` |
| Status | `ongoing` |
| Plan | [plan](../../plans/docs-site-reading-aids.md), D1 to D3 |
| Depends on | W3 |
| ADRs | 0006 |
| Branch | `feat/w4-reading-aids` |
| PR title | `feat(site): highlight and copy code, and publish llms.txt` |
| Size | M |
| PR | — |

## Goal

The highlighter marks more kinds of token, code blocks have a copy button, and the site publishes its documentation as text for language models.

## Context

The [plan](../../plans/docs-site-reading-aids.md) holds the decisions.

## Scope

**In scope:** the highlighter, the copy buttons, `llms.txt`, `llms-full.txt`, chapter Markdown files, and links to them.

**Out of scope:** how the tokens look, which waits for the owner's choice between mock-ups; search; a dark theme; and highlighting inside the Markdown files.

## Target files

| File | Change |
|---|---|
| `site/highlight.mjs`, `site/style.css` | More kinds of token, and shell blocks, in the present look |
| `site/copy.js` | (new) copy buttons |
| `site/llms.mjs` | (new) the text files |
| `site/build.mjs`, `site/layout.mjs`, `site/pages.mjs`, `site/markdown.mjs` | Write and link them |
| `scripts/test/site.test.mjs` | Tests |

## Steps

- [ ] Extend the highlighter, test first.
- [ ] Keep the present look for keywords, strings, and comments.
- [ ] Add the copy buttons, and say when copying succeeds or fails.
- [ ] Write the text files, with every link absolute.
- [ ] Check the pages in a browser at desktop and phone widths, and by keyboard.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A keyword inside a string or comment, or used as a property name | Not marked as a keyword |
| A browser that refuses the clipboard | The code is selected, and the button says so |
| JavaScript off | No button, and nothing else changes |
| A relative link in a README | Absolute in the text files |

## Acceptance criteria

Every code block on the published site has a copy button, and its TypeScript and shell tokens are marked by kind. `llms.txt` links only to files that exist.

## Tests

Node tests of the highlighter and the text files. The buttons are checked in a browser.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`, `docs/agents/commands.md`, the root README.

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
