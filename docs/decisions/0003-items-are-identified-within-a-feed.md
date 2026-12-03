# 0003. Items are identified within a feed, with versioned fingerprints

- **Status:** Accepted (owner, 2026-12-03)
- **Date:** 2026-12-03
- **Plan:** [shared-feed-packages](../plans/shared-feed-packages.md), section 3

## Context

Publishers omit, repeat, and change item IDs. Callers store items, so changing how IDs are made would duplicate them.

## Decision

Prefer the feed's own ID (`guid`, `id`, or `rdf:about`), then enclosure address, item address, or a content hash, and record which. Items carry one versioned fingerprint per supported algorithm.

## Consequences

The parser task specifies the fingerprint fields. A new algorithm ships beside the old one.

## Alternatives considered

Always hashing content: every edit would create a new item. A single fingerprint: no way to match old rows during a change.
