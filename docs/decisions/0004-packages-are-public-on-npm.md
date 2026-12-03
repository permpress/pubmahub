# 0004. Packages are published publicly on npm under @pubmahub

- **Status:** Accepted (owner, 2026-12-03)
- **Date:** 2026-12-03
- **Amended:** 2026-12-03: releases no longer wait for approval; see [0005](0005-releases-publish-on-merge.md).
- **Plan:** [shared-feed-packages](../plans/shared-feed-packages.md), section 3

## Context

The packages are public, and the owner created the npm organization `@pubmahub`. GitHub Packages needs a token even to install public packages.

## Decision

Publish to npm under the MIT licence, copyright permpress. Each package controls its file list. CI stages releases with trusted publishing, and the owner approves each one.

## Consequences

The repository is public, so releases can carry provenance. Published versions cannot be reused.

## Alternatives considered

GitHub Packages: needs a token to install. Publishing from a laptop: a stored token and no review step.
