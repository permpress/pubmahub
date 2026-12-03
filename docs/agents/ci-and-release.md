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
- Build with no secrets; deploy from `main` with the secrets.

## Releases

The project does not publish releases or deploy from CI. Node is pinned in `.nvmrc` and pnpm in `packageManager`. pnpm refuses versions published less than seven days ago, matching the Dependabot cooldown, and no dependency runs an install script. Dependabot security updates skip the cooldown; for an urgent fix younger than seven days, add it to `minimumReleaseAgeExclude` with a reason and a review date.

Actions are pinned by version and recorded in `.github/workflows/actions.lock`. After changing an action, run `gh actions-lock`.
