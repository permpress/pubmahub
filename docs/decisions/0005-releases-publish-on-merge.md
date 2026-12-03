# 0005. A merged version raise publishes the package without approval

- **Status:** Accepted (owner, 2026-12-03)
- **Date:** 2026-12-03
- **Plan:** [shared-feed-packages](../plans/shared-feed-packages.md), D13

## Context

Under [0004](0004-packages-are-public-on-npm.md), the owner approved every release on npm. The owner then said: "We'll make the releases automatic, not needing approvals from me".

## Decision

When `main` holds a package version that npm lacks, CI publishes it through npm's trusted publishing. This replaces the owner's approval of each release in [0004](0004-packages-are-public-on-npm.md); the rest of that record stands.

## Consequences

Anyone who can merge into `main`, coding agents included, can publish. A bad release cannot be replaced under the same version number. Each release still passes a required PR, the CI gate, and two review rounds, and the publishing job runs no repository code. Provenance records which commit built it.

The owner must allow `npm publish` on each package's trusted publisher, and still publishes a package's first version.

## Alternatives considered

Staging each release for approval: the owner chose not to approve releases. A stored npm token: a secret to leak, and no provenance tie to the workflow.
