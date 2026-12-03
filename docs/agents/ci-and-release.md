# CI and release

## Principles

- CI calls the same `make` targets developers run.
- **One aggregate gate job** (`gate`) is the only required status check in branch protection. Individual jobs can then change without editing the protection rule.
- Permissions default to `contents: read`; a job asks for more only when it needs it.
- Concurrency cancels superseded runs on a PR. Deploys are serialized and never cancelled.
- Every job has `timeout-minutes`.
- No retries in PR lanes: report flaky tests, do not hide them.
- Hangs are caught by the test runner's timeout, not by wall-clock assertions.

## A change to a package README or `SECURITY.md` runs the code checks

The docs site is built from these files. A pull request that changes one therefore runs the code job, whose tests build the site. Other Markdown changes skip that job.

## A merge that changes the site's sources publishes it

The Docs site workflow runs on `main` when a file the site is built from changes (the `paths` list in `.github/workflows/pages.yml`). You can also start it by hand on `main`. Its `build` job has a read-only token. Its `deploy` job publishes to GitHub Pages and runs no repository code, so no repository code holds the permission to publish.

A failed build leaves the published site as it was.

The site documents `main`, so it can describe a change or a version that npm does not have yet.

Set GitHub Pages to take its content from GitHub Actions. Limit the `github-pages` environment to deployments from `main`: without that limit, a branch could delete the workflow's `main` check and publish. The owner approved publishing the site (2026-12-03).

## Supply chain (turn these on when the project has dependencies)

- Pin actions: `gh actions-lock` records each tag's commit in `.github/workflows/actions.lock`; a CI job verifies it.
- Dependabot weekly with a cooldown, and the same minimum release age in your package manager.
- Every audit or licence ignore carries a reason and a review date.
- Workflows that handle untrusted PR code use `pull_request_target` only to read, never to run PR code; pass PR fields through `env:`, never `${{ }}` inside `run:`.
- Build with no secrets; publish from `main`.

## Releases

Merging a raised package version into `main` publishes it to npm without further approval (owner's decision, 2026-12-03). So raise a version only in a PR that means to release it: npm never accepts a version twice.

### CI publishes every later version

The Release workflow runs when a package's `package.json` changes on `main`, and you can start it by hand. It publishes a version only if all three of these hold:

- the version is a plain `x.y.z`;
- it is above every version on npm;
- the package and its build inputs match the commit that set it.

The package check installs a workspace dependency from npm when its version is there. So a change that needs newer code in a dependency must raise that dependency's version too.

A package also waits while npm lacks the version of a workspace dependency it would ask for. Once that version is published, re-run all jobs.

If one fails, the workflow fails, and a new version raise fixes it.

To retry a failed run, choose **Re-run all jobs**, which builds the same commit and skips published versions. The workflow cannot see a staged version, so approve or reject any staged version before it runs again.

| Job | What it does |
|---|---|
| `detect` | Lists the versions npm lacks and applies the three conditions; later jobs run only if a version passes |
| `verify` | Runs `make ci` |
| `pack` | Builds from a fresh checkout, packs with pnpm, checks the files, and installs each tarball into an empty project |
| `publish` | Publishes the checked tarball through npm's trusted publishing, with provenance; runs no repository code |

Limit the GitHub environment `npm` to deployments from `main`. Without that limit, a branch could edit the workflow's own check away and publish.

Each package needs a trusted publisher in its npm settings: repository `permpress/pubmahub`, workflow `release.yml`, environment `npm`, **allowed to run `npm publish`**. Require two-factor authentication and disallow tokens. npm expects a new trusted publisher's first publish within two days. Source: npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) documentation, read 2026-12-03.

### The owner publishes a package's first version by hand

A trusted publisher is configured on an existing package, so the workflow skips a new name and warns. The owner needs npm 11.15.0 or later and two-factor authentication. From an up-to-date `main`, run:

```sh
DRY_RUN=1 scripts/first-release.sh packages/<name>   # stops before touching npm
scripts/first-release.sh packages/<name>
```

The script stages the version, downloads it for inspection, and approves it, asking before each public step. If any step after staging fails, the version stays staged, so do not run the script again: find the full id with `npm stage list <name>` and approve it. npm may refuse approval until its automated review finishes; wait, then approve.

A version published from a laptop carries no provenance.

## Toolchain

Node is pinned in `.nvmrc` and pnpm in `packageManager`. pnpm refuses versions published less than seven days ago, matching the Dependabot cooldown, and no dependency runs an install script. Dependabot security updates skip the cooldown; for an urgent fix younger than seven days, add it to `minimumReleaseAgeExclude` with a reason and a review date.

Actions are pinned by version and recorded in `.github/workflows/actions.lock`. After changing an action, run `gh actions-lock`.
