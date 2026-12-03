# Make the docs site's code easier to read, copy, and hand to a language model

- **Status:** In progress
- **Date:** 2026-12-03
- **Baseline:** `main` at `7f45af7`, inspected 2026-12-03
- **Asked for by:** the owner
- **Builds on:** [docs-site.md](docs-site.md), [0006](../decisions/0006-the-docs-site-is-built-from-the-package-readmes.md)
- **Todos:** [W4](../todos/ongoing/W4-reading-aids.md)

## 1. Goal

A reader copies a code block with one press, and tells its parts apart at a glance. A language model, or a person working with one, reads the same documentation as plain text.

## 2. What the system does today

As of 2026-12-03, `site/highlight.mjs` marks comments, strings, and a few keywords in TypeScript. Shell blocks are plain. Code is copied by selecting it. The site publishes HTML only.

## 3. What others do

As of December 2026, the [llms.txt proposal](https://llmstxt.org/) (version 2.1) is a Markdown file that names a project, summarizes it, and links to Markdown versions of its pages. We surveyed no other sites.

## 4. Decisions

The owner asked for syntax highlighting, copying of code blocks, and "llm txt files" (2026-12-03). The choices below are the building agent's, which the owner may change.

- **D1. Extend our own highlighter, in the look the owner chose.** The owner asked to be shown designs (2026-12-03) and chose "T2", Spot colours, from five: one hue for each kind of token on the pink panel. The highlighter gains numbers, constants, type names, and function calls, and it marks shell blocks. A highlighting library would be a larger dependency than the site's few code blocks need.
- **D2. A script adds each copy button.** Without JavaScript the pages stay as they are.
- **D3. The build writes `llms.txt`, `llms-full.txt`, and one Markdown file for each chapter,** from the same sources as the pages. `llms.txt` is the index; `llms-full.txt` holds the three READMEs and the security policy.
- **D4. The site takes the mark the owner chose.** The owner asked for logo and favicon options and chose "L4", a feed in a scalloped stamp, from four (2026-12-03). The owner then asked for both choices to be built.

## 5. Order of work

| Todo | Delivers | Depends on |
|---|---|---|
| W4 | The highlighter's new kinds of token and their colours, copy buttons, the text files, and the logo | None |

## 6. Risks and open questions

- The site sits under `/pubmahub/`, so `llms.txt` is not at the root of its host, where some tools look.
- The highlighter reads patterns, not grammar, and can mismark unusual code.
