# W3: Publish the site on GitHub Pages

| Field | Value |
|---|---|
| ID | `W3` |
| Status | `ongoing` |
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

- [ ] Add the workflow with `actions/upload-pages-artifact` and `actions/deploy-pages`, then run `gh actions-lock`. `actions/configure-pages` is left out: the site's links are relative, so the build needs nothing it reports.
- [ ] Build with a read-only token. Give only the deploy job `pages: write` and `id-token: write`, in the `github-pages` environment.
- [ ] Run it on pushes to `main` with a `paths` filter that matches the goal.
- [ ] Serialize deploys: one concurrency group with `cancel-in-progress: false`.
- [ ] Turn on GitHub Pages with Actions as its source, and limit the environment to `main`. D-004 records the owner's yes to turning Pages on.
- [ ] After the first deploy, load every published page.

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
- [ ] Follows the applicable guidelines
- [ ] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] Copy drafted with `/writing` and reviewed with `/writing-review`
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
