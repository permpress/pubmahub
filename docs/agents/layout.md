# Layout

| Path | What it holds |
|---|---|
| `packages/` | Published TypeScript packages; `safe-fetch` guards outbound requests; `feeds` reads, discovers, and polls feeds; `websub` subscribes to hubs and receives deliveries |
| `package.json`, `pnpm-lock.yaml` | Private workspace root and development dependencies (pnpm) |
| `pnpm-workspace.yaml`, `vitest.config.mts`, `tsconfig*.json` | Workspace, test, and type settings |
| `site/` | The docs site: a build script, page templates, the text files for language models, the home page's steps, the package managers' install commands, the page scripts, the stylesheet, and the logo and icons; it writes `site/dist/` |
| `assets/` | The logo and name that head the root README, for light and dark themes |
| `tools/live-test/` | A temporary Worker for checking the packages against a real hub |
| `docs/` | Everything written down; see [docs/README.md](../README.md) |
| `scripts/` | Repo tooling: todo, doc-index, fact-log and package checks; package build; bare-clone and worktree helpers |
| `.github/` | Workflows, dependabot, PR and issue templates |

## One home per concept

- One home per concept: search before writing a helper or a doc.
- A new top-level folder needs a row here and, if it is a design choice, an ADR.
