# Publish a docs site for the packages on GitHub Pages

- **Status:** Done (published 2026-12-03; limits of the check in [W3's record](../todos/done/W3-site-deploy.md#implementation-record))
- **Date:** 2026-12-03
- **Baseline:** `main` at `21e19cd`, inspected 2026-12-03
- **Asked for by:** the owner
- **Builds on:** [0006](../decisions/0006-the-docs-site-is-built-from-the-package-readmes.md), D-004 in the [decision log](../guidelines/stop-and-ask.md)
- **Todos:** [W1](../todos/done/W1-site-chapters.md), [W2](../todos/done/W2-site-home.md), [W3](../todos/done/W3-site-deploy.md)

## 1. Goal

A developer who has never used pubmahub finds the call for the step they are on, and what to do with each answer. The site is public on GitHub Pages.

It succeeds when every page works on a 360 pixel wide screen and by keyboard, checked in a real browser, and the published address serves it.

## 2. What the system does today

As of 2026-12-03, each package's README is its only user documentation: [safe-fetch](../../packages/safe-fetch/README.md), [feeds](../../packages/feeds/README.md), and [websub](../../packages/websub/README.md). GitHub Pages is off for the repository.

## 3. What others do

We surveyed no other documentation sites. The owner chose from mock-ups drawn for this project.

## 4. Decisions

The owner chose the layouts, the look, and the code font on 2026-12-03 (D-004 in the [decision log](../guidelines/stop-and-ask.md)). D1 to D7 are the building agent's choices, which the owner may change.

### The owner chose a pipeline home, a field-manual guide, and a riso look

- **Home: a pipeline.** The reader picks a step (find, poll, subscribe, receive, renew), then what happened, and sees the code and the next move.
- **Guide: a field manual.** Chapters in reading order, with a chapter list, side notes, and previous and next links.
- **Look: riso print.** Ink blue and hot pink on cream, code panels with an offset shadow, no italic display type.

| Use | Value |
|---|---|
| Page, panel, and rule colours | `#FFF4E6`, `#FFE3EC`, `#F4B6C8` |
| Text, soft text, and muted text | `#1B1464`, `#2E2780`, `#4A4491` |
| Accent and link | `#C2185B`, `#9C0F49` |
| Headings, body, and code fonts | Bagel Fat One, DM Sans, DM Mono |

The page has a header with the wordmark and links. A guide page has three columns: chapters, text, and side notes. On a narrow screen they stack.

### The site is a static build of the READMEs

- **D1. The site lives in `site/` and is static.** A script in that folder writes plain HTML, CSS, and one small script for the home page.
- **D2. Guide chapters are assembled from the package READMEs,** by heading. The build fails when a heading it needs is gone. The site owns only page titles, introductions, side notes, and the home page's content.
- **D3. Add one build dependency, `marked` 18.3.0** (MIT, no dependencies), to read Markdown. A small function of our own colours the code.
- **D4. The home page's code is type-checked** against the packages, so an API change cannot leave it wrong unnoticed.
- **D5. Pages work without JavaScript.** The home page then shows every step and answer in order.
- **D6. Fonts come from Google Fonts,** with system fonts as the fallback. A visitor's browser therefore requests them from Google; serving copies from the site would avoid that.
- **D7. CI deploys from `main`.** A merge that changes `site/`, a package's README or `package.json`, or `SECURITY.md` publishes the site.

The hard-to-reverse choice, D1 with D2, has an ADR (architecture decision record).

### The guide has six chapters

"Introduction" means the text before a README's first `##` heading.

| Chapter | README | Sections |
|---|---|---|
| Fetch it safely | safe-fetch | Introduction, What every call checks, What redirects carry, Protection on Node, Protection on Workers is weaker |
| Find the feed | feeds | Find feeds and hubs |
| Read it | feeds | Introduction, Treat everything as untrusted, Identity holds within one feed, Dates without a zone are UTC, Limits, One measurement |
| Ask again, politely | feeds | Poll a feed |
| Subscribe to a hub | websub | Introduction, Subscribe, Answer the hub's checks |
| Receive and renew | websub | Receive deliveries, Renew and expire, Protect the callback |

Each chapter gets two side notes that repeat its main warnings. A packages page lists each package's summary, version, and install command. A security page shows how to report a problem, from `SECURITY.md`, and links to the limits in the guide.

## 5. Order of work

| Todo | Delivers | Depends on |
|---|---|---|
| W1 | The build, the look, and the guide, packages, and security pages | None |
| W2 | The pipeline home page | W1 |
| W3 | The deploy workflow, GitHub Pages turned on, and the live check | W2 |

## 6. Risks and open questions

- A README heading rename now breaks the site build. CI must run the build when a package README changes.
- The site shows the READMEs on `main`, which can describe a change that npm does not have yet.
- Not planned: search, a generated API reference, a dark theme, a custom domain, and docs for older versions.
