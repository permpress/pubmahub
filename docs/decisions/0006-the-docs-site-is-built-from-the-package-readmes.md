# 0006. The docs site is a static build of the package READMEs

- **Status:** Proposed (first built in W1; the owner may change the generator)
- **Date:** 2026-12-03
- **Plan:** [docs-site](../plans/docs-site.md), D1 and D2

## Context

The owner asked for "a simple docs website deployed to github pages for these packages". Each README already documents its package and ships to npm with it. A second copy of that text would drift.

## Decision

A script in `site/` builds static pages. Guide chapters take their reference text from sections of the package READMEs, chosen by heading. GitHub Actions publishes the result to GitHub Pages.

## Consequences

A fix to a README reaches npm with the next release and the site with the next merge. Renaming a heading fails the build until the chapter list changes too. The project maintains its own small page templates, and has no built-in search.

The owner approved building and publishing the site. They have not decided how it is generated: that choice is the building agent's, and the owner may change it.

## Alternatives considered

Astro or another site framework: search and themes come ready, at the cost of many dependencies for a few pages. Hand-written chapter text: easier to shape, and a second copy to keep true. GitHub's built-in Markdown pages: no way to build the chosen design.
