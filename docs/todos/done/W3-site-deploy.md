# W3: Publish the site on GitHub Pages

| Field | Value |
|---|---|
| ID | `W3` |
| Status | `done` |
| Plan | [plan](../../plans/docs-site.md), D7; D-004 in the [decision log](../../guidelines/stop-and-ask.md) |
| Depends on | W2 |
| ADRs | 0006 |
| Branch | `ci/w3-site-deploy` |
| PR title | `ci(site): publish the docs site on github pages` |
| Size | S |
| PR | #27 |

## Goal

A merge into `main` that changes `site/`, a package's README or `package.json`, or `SECURITY.md` publishes the site.

## Context

The [plan](../../plans/docs-site.md) holds the chosen layouts and look.

## Scope

**In scope:** the deploy workflow, the Pages setting, links to the site, and a check of the live pages.

**Out of scope:** A custom domain.

## Target files

| File | Change |
|---|---|
| `.github/workflows/pages.yml` | (new) build and deploy |
| `.github/workflows/actions.lock` | Regenerate with `gh actions-lock` |
| `README.md` | Link to the site |
| `docs/agents/ci-and-release.md` | How the site is published |

## Steps

- [x] Add the workflow with `actions/upload-pages-artifact` and `actions/deploy-pages`, then run `gh actions-lock`. `actions/configure-pages` is left out: the site's links are relative, so the build needs nothing it reports.
- [x] Build with a read-only token. Give only the deploy job `pages: write` and `id-token: write`, in the `github-pages` environment.
- [x] Run it on pushes to `main` with a `paths` filter that matches the goal.
- [x] Serialize deploys: one concurrency group with `cancel-in-progress: false`.
- [x] Turn on GitHub Pages with Actions as its source, and limit the environment to `main`. D-004 records the owner's yes to turning Pages on.
- [x] After the first deploy, load every published page.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A run started from another branch | Deploys nothing |
| A failed build | The published site stays as it was |

## Acceptance criteria

The published address serves every page, and the repository page links to it.

## Tests

The live check, recorded in the Implementation Record.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/ci-and-release.md`.

## Risks and open questions

The published address depends on the organisation's Pages settings.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03. The site is public at <https://permpress.github.io/pubmahub/>. The Docs site workflow published it on the merge of [#27](https://github.com/permpress/pubmahub/pull/27). GitHub Pages was turned on just before that merge, and the `github-pages` environment lists one deployment branch, `main`.

The live check:

- All 11 published files were byte for byte the same as a local build of the merged commit, and none of the 151 internal links in that build was broken.
- In Chrome, all nine pages were loaded in frames 360 and 1280 pixels wide, and none scrolled sideways.
- In a 360 pixel frame, each of the home page's 18 answer links showed exactly its own panel.
- By keyboard, the first Tab press reached the skip link, and a step was chosen with Tab and Return.
- The home page and one guide chapter were viewed by eye at desktop width. The browser reported no errors on them.

Not checked: a full keyboard pass of every page, a screen reader, other browsers, a real phone, a run of the workflow from another branch, and a failed build. The workflow's `main` condition and job order cover the last two, untried.

`actions/configure-pages` is left out. The package READMEs do not link to the site. The repository's front page links to it through the root README; the repository's website field is empty.
