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

`@pubmahub/safe-fetch` is on npm; nothing deploys. Every release needs the owner's yes. `make check-package` builds each publishable package, checks the packed files, and installs the tarball into an empty project.

### The first version of a package is staged by hand

npm's trusted publishing is configured in a package's settings, so the package must exist first. The owner needs npm 11.15.0 or later (`npm --version`) and must be signed in with two-factor authentication. Run `scripts/first-release.sh` from an up-to-date `main`; `DRY_RUN=1` stops before touching npm. It runs these steps, stopping if any command fails:

```sh
make ci &&
node scripts/check-package.mjs --out release &&
npm stage publish ./release/pubmahub-safe-fetch-0.1.0.tgz --access public
npm stage list @pubmahub/safe-fetch      # find the stage id
npm stage download <stage-id>            # inspect what will be published
npm stage approve <stage-id>
```

A new version cannot be approved until npm's automated review finishes. If approval is refused for that reason, wait a few minutes and run only the approve command again.

npm's web documentation says a new name can be staged, but the help bundled with npm 11.17.0 says the package must already exist. If staging the new name is refused, publish the same checked tarball with `npm publish <tarball> --access public`.

Staging a new name publishes a public `0.0.0-stage` placeholder. A version staged from a laptop carries no provenance.

Then, in the package's npm settings, add a trusted publisher (repository `permpress/pubmahub`, workflow `release.yml`, environment `npm`) that may only stage, and require two-factor authentication while disallowing tokens. npm expects the first publish through a new trusted publisher within two days.

### Later versions are staged by CI

Raise the version in a PR. After it merges, run the Release workflow on `main`. Inspect the staged version with `npm stage download <stage-id>`, then approve it. The job holding the publishing permission runs no repository code. Source: npm's [staged publishing](https://docs.npmjs.com/staged-publishing) and [trusted publishing](https://docs.npmjs.com/trusted-publishers) documentation, read 2026-12-03.

## Toolchain

Node is pinned in `.nvmrc` and pnpm in `packageManager`. pnpm refuses versions published less than seven days ago, matching the Dependabot cooldown, and no dependency runs an install script. Dependabot security updates skip the cooldown; for an urgent fix younger than seven days, add it to `minimumReleaseAgeExclude` with a reason and a review date.

Actions are pinned by version and recorded in `.github/workflows/actions.lock`. After changing an action, run `gh actions-lock`.
