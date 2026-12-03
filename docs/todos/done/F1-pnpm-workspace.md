# F1: Turn the repository into a pnpm workspace

| Field | Value |
|---|---|
| ID | `F1` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), section 4 and D1 |
| Depends on | None |
| ADRs | [0002](../../decisions/0002-feed-packages-live-in-one-pnpm-workspace.md) |
| Branch | `build/f1-pnpm-workspace` |
| PR title | `build: turn the repository into a pnpm workspace` |
| Size | L |
| PR | Before this repository's first commit |

## Goal

The repository builds and tests TypeScript packages on Node 24 and in a Workers runtime.

## Implementation Record

2026-12-03, before this repository's first commit.

- pnpm 12.24.0, TypeScript 7.0.2, Vitest 5.1.2, `@cloudflare/vitest-plugin` 1.9.2, Node 24.
- `ws` is overridden to 8.23.0, because the test tooling pinned a release with a high-severity advisory. The image library with LGPL binaries is removed from the tooling.
- `lightningcss` (MPL-2.0), a development-only part of Vitest, remains; the owner had not confirmed that exception to D10. Update, 2026-12-03: accepted in [D-003](../../guidelines/stop-and-ask.md).
- Actions are pinned and locked. CI does not yet verify the lock file.
