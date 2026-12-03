# 0002. Feed packages live here, in one pnpm workspace

- **Status:** Accepted (owner, 2026-12-03)
- **Date:** 2026-12-03
- **Plan:** [shared-feed-packages](../plans/shared-feed-packages.md), section 3

## Context

Applications that read feeds need discovery, fetching, parsing, and push.

## Decision

This repository is a pnpm workspace in TypeScript on Node 24, with three packages: `safe-fetch`, `feeds`, and `websub`.

## Consequences

CI, `Makefile`, and Dependabot use pnpm.

## Alternatives considered

Packages inside one application: others could not use them without it. One package: a user of the guarded fetcher would install the parser too.
