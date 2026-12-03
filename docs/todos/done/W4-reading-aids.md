# W4: Mark more of the code, copy it, and publish the docs as text

| Field | Value |
|---|---|
| ID | `W4` |
| Status | `done` |
| Plan | [plan](../../plans/docs-site-reading-aids.md), D1 to D4 |
| Depends on | W3 |
| ADRs | 0006 |
| Branch | `feat/w4-reading-aids` |
| PR title | `feat(site): highlight and copy code, and publish llms.txt` |
| Size | M |
| PR | #29 |

## Goal

The highlighter marks more kinds of token in the colours the owner chose, code blocks have a copy button, the site publishes its documentation as text for language models, and it carries the chosen logo.

## Context

The [plan](../../plans/docs-site-reading-aids.md) holds the decisions.

## Scope

**In scope:** the highlighter, the token colours (T2), the copy buttons, `llms.txt`, `llms-full.txt`, chapter Markdown files and links to them, and the logo and icons (L4).

**Out of scope:** search; a dark theme; and highlighting inside the Markdown files.

## Target files

| File | Change |
|---|---|
| `site/highlight.mjs`, `site/style.css` | More kinds of token, shell blocks, and their colours |
| `site/logo.svg`, `site/favicon.svg`, `site/apple-touch-icon.png` | (new) the mark |
| `site/copy.js` | (new) copy buttons |
| `site/llms.mjs` | (new) the text files |
| `site/build.mjs`, `site/layout.mjs`, `site/pages.mjs`, `site/markdown.mjs` | Write and link them |
| `scripts/test/site.test.mjs` | Tests |

## Steps

- [x] Extend the highlighter, test first.
- [x] Colour the kinds of token as in T2.
- [x] Add the logo to the header, and the two icons to every page.
- [x] Add the copy buttons, and say when copying succeeds or fails.
- [x] Write the text files, with every link absolute.
- [x] Check the pages in a browser at desktop and phone widths, and by keyboard.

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
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03, in #29.

**Built:** the highlighter's new kinds of token in the T2 colours, copy buttons, `llms.txt`, `llms-full.txt`, six chapter Markdown files, and the L4 logo with its two icons.

**Deviations from the first scope:** the todo first kept the site's colours and had no logo. The owner chose both from mock-ups while the pull request was open, and asked for them to be built.

**Reviews:** two `/code-review` rounds and two readability reviews. Findings and fixes are in the commit messages. The writing review of the new copy was done by the building agent, and changed one sentence of `llms.txt`.

**Checked in Chrome, on a local build:** nine pages at 360px and 1280px have no sideways scroll, show the logo, and have one button for each code block. With a stand-in clipboard, a button copied its block's text, showed "Copied", and reset. A refused clipboard selected the code. Tab reached the Markdown link with a visible outline. The real clipboard was not tried.

**Left as is:** the highlighter reads patterns, so nested template literals and a shell line that starts by setting a variable can be mismarked. Where a home page answer wraps, the meaning panel keeps its 48px top margin.

**Published site, 2026-12-03, at `06d0e72`:** the deploy succeeded, all 23 published files matched a local build byte for byte, and the seven links within the site in the two `llms` files answered 200.
