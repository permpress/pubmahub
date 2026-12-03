# Commands

`make help` is the source of truth. CI runs the same targets, so a green `make ci` means green in CI, apart from the dependency install.

| Command | What it runs |
|---|---|
| `make check` | `check-docs` + `check-code` |
| `make check-docs` | `scripts/check-todos.mjs` (board consistency), `scripts/check-doc-indexes.mjs` (every doc is indexed), `scripts/check-fact-log.mjs` (fact-check logs add up) |
| `make check-code` | `tsc` on the packages. No linter yet; `.jscpd.json` is ready for `npx jscpd .` |
| `make test` | Repo script tests, and package tests on Node and in a local Workers runtime. Run `pnpm install` first. Nothing runs on a deployed Worker |
| `make site` | Builds the docs site, its pages and text files, into `site/dist/` from the package READMEs and `SECURITY.md`. Run `pnpm install` first |
| `make check-package` | `scripts/check-package.mjs`: build, pack, check the files, and use each tarball from an empty project; fetches dependencies from npm |
| `scripts/pending-release.mjs` | Lists package versions npm does not have; the Release workflow uses it |
| `scripts/first-release.sh` | Publishes a package's first version. Only the owner runs it, except with `DRY_RUN=1` |
| `make todos` | Prints the derived todo board |
| `make doctor` | Verifies required tools are installed |
| `make ci` | `check` + `test` + `check-package`: the whole fast lane |

## Pin tool versions in one place

Pin runtimes and package managers in a file CI also reads (`.nvmrc`, `rust-toolchain.toml`, `packageManager` in `package.json`), and have `make doctor` verify them.
