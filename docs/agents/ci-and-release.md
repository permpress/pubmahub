# CI and release

## Principles

- CI calls the same `make` targets developers run.
- **One aggregate gate job** (`gate`) is the only required status check in branch protection. Individual jobs can then change without editing the protection rule.
- Permissions default to `contents: read`; a job asks for more only when it needs it.
- Concurrency cancels superseded runs on a PR. Deploys are serialized and never cancelled.
- Every job has `timeout-minutes`.
- No retries in PR lanes: report flaky tests, do not hide them.
- Hangs are caught by the test runner's timeout, not by wall-clock assertions.

## Supply chain (turn these on when the project has dependencies)

- Pin actions: `gh actions-lock` records each tag's commit in `.github/workflows/actions.lock`; a CI job verifies it.
- Dependabot weekly with a cooldown, and the same minimum release age in your package manager.
- Every audit or licence ignore carries a reason and a review date.
- Workflows that handle untrusted PR code use `pull_request_target` only to read, never to run PR code; pass PR fields through `env:`, never `${{ }}` inside `run:`.
- Build with no secrets; publish from `main`.

## Releases

Merging a raised package version into `main` publishes it to npm without further approval (owner's decision, 2026-12-03). Raise a version only in a PR that means to release it: npm never accepts a version twice. Nothing deploys.

### CI publishes every later version

The Release workflow runs when a package's `package.json` changes on `main`, and can be started by hand. It publishes only a plain `x.y.z` version above those on npm, from a package unchanged since the commit that set the version. Otherwise it fails; raise the version again.

To retry a failed run, rerun it, so that it builds the same commit. A version that is staged on npm and not yet approved does not show as published: approve or reject it before the workflow runs again.

| Job | What it does |
|---|---|
| `detect` | Lists versions that npm lacks and refuses unsafe ones; the other jobs run only if something may publish |
| `verify` | Runs `make ci` |
| `pack` | Builds from a fresh checkout, checks the packed files, and installs each tarball into an empty project |
| `publish` | Publishes the checked tarball through npm's trusted publishing, with provenance; runs no repository code |

The GitHub environment `npm` must allow deployments from `main` only. The check in the workflow file alone could be edited away on a branch.

Each package needs a trusted publisher in its npm settings: repository `permpress/pubmahub`, workflow `release.yml`, environment `npm`, **allowed to run `npm publish`**. Require two-factor authentication and disallow tokens. npm expects a new trusted publisher's first publish within two days. Source: npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) documentation, read 2026-12-03.

### The owner publishes a package's first version by hand

A trusted publisher is configured on an existing package, so the workflow skips a new name and warns. The owner needs npm 11.15.0 or later and two-factor authentication. From an up-to-date `main`, run:

```sh
DRY_RUN=1 scripts/first-release.sh packages/<name>   # stops before touching npm
scripts/first-release.sh packages/<name>
```

The script stages the version, downloads it for inspection, and approves it, asking before each public step. npm may refuse approval until its automated review finishes. In that case the version stays staged: wait, then run only the `npm stage approve` command the script prints.

A version published from a laptop carries no provenance.

## Toolchain

Node is pinned in `.nvmrc` and pnpm in `packageManager`. pnpm refuses versions published less than seven days ago, matching the Dependabot cooldown, and no dependency runs an install script. Dependabot security updates skip the cooldown; for an urgent fix younger than seven days, add it to `minimumReleaseAgeExclude` with a reason and a review date.

Actions are pinned by version and recorded in `.github/workflows/actions.lock`. After changing an action, run `gh actions-lock`.
