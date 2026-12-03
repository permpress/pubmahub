# Decisions (ADRs)

One file per hard-to-reverse decision. Agents must not assume a decision that is not recorded here.

- **Name:** `NNNN-kebab-title.md`, numbered in order of creation. Numbers are never reused.
- **Title** states the decision, with the reason when short.
- **Status:** `Proposed`, `Accepted (owner, YYYY-MM-DD)`, or `Superseded by NNNN`. A provisional record names the todo whose check can change it.
- **Never rewrite an accepted record.** Add a dated `Amended` bullet under the header for a small change, or write a new record and mark the old one superseded.
- Copy [TEMPLATE.md](TEMPLATE.md). Add a row below in the same PR.

| ADR | Decision | Status | Plan |
|---|---|---|---|
| [0001](0001-record-decisions-as-adrs.md) | Record decisions as ADRs | Accepted | n/a |
| [0002](0002-feed-packages-live-in-one-pnpm-workspace.md) | Feed packages live here, in one pnpm workspace | Accepted | [shared-feed-packages](../plans/shared-feed-packages.md) |
| [0003](0003-items-are-identified-within-a-feed.md) | Items are identified within a feed, with versioned fingerprints | Accepted | [shared-feed-packages](../plans/shared-feed-packages.md) |
| [0004](0004-packages-are-public-on-npm.md) | Packages are published publicly on npm under @pubmahub | Accepted | [shared-feed-packages](../plans/shared-feed-packages.md) |
| [0005](0005-releases-publish-on-merge.md) | A merged version raise publishes the package without approval | Accepted | [shared-feed-packages](../plans/shared-feed-packages.md) |
| [0006](0006-the-docs-site-is-built-from-the-package-readmes.md) | The docs site is a static build of the package READMEs | Proposed | [docs-site](../plans/docs-site.md) |
