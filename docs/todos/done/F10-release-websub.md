# F10: Prepare websub for release and check it live

| Field | Value |
|---|---|
| ID | `F10` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D11 to D14 |
| Depends on | F7, F9 |
| ADRs | [0005](../../decisions/0005-releases-publish-on-merge.md) |
| Branch | `build/f10-release-websub` |
| PR title | `build(websub): prepare the release and a live test` |
| Size | M |
| PR | [#20](https://github.com/permpress/pubmahub/pull/20) |

## Goal

`@pubmahub/websub` is ready to publish, and a temporary Worker can show a real hub subscribing, delivering a signed update, and unsubscribing.

## Context

No real hub has talked to the code, and no deployed Worker has been probed for what `fetch` can reach.

## Scope

**In scope:** Package files, the package check, a test Worker and the script that drives it.

**Out of scope:** Deploying the Worker and publishing the package: each needs the owner's typed yes.

## Target files

| File | Change |
|---|---|
| `packages/websub/` | publishable |
| `scripts/check-package.mjs` | add `websub` |
| `tools/live-test/` | (new) |

## Steps

- [x] Make `websub` build and pass the package check.
- [x] Write the test Worker and its driver, and try them locally.
- [x] With the owner's typed yes: deploy, run, record, and delete the Worker.
- [x] The owner publishes the first version.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A control request without the token | refused |
| Status output | no secret and no callback address |

## Acceptance criteria

One signed delivery from a real hub is verified and parsed, or the check is marked pending.

## Tests

The package check, and a local run of the Worker that contacts nothing outside.

## Verification

```sh
make ci
```

## Docs to update

`tools/live-test/README.md`, the plan.

## Risks and open questions

The public hub states no limits or terms of its own beyond Google's, and may not sign deliveries as expected.

## Definition of done

- [x] Claimed: this file is in `ongoing/`
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Preparation record

2026-12-03. `websub` 0.1.0 passes the package check. The test Worker bundles, passes a round trip against a pretend hub in a local Workers runtime, and refused control requests without the token in a local run.

Reviews: a high-effort security review (3 findings), a low second round (4), and a readability review. Findings and fixes are in the commit messages.

## Live test record

2026-12-03, after the owner typed "yes, run live test". A temporary Worker ran in the owner's Cloudflare account and was deleted afterwards.

| Step with `https://pubsubhubbub.appspot.com/` | Result |
|---|---|
| Subscribe, lease 3600 s | 202; verified in under a second |
| Publish one entry | 204; a delivery signed with SHA-1 arrived about 30 s later, verified and parsed with the new entry |
| Unsubscribe | 202; confirmed |

| Probe target | `safeFetch` | Plain `fetch`, with `global_fetch_strictly_public` |
|---|---|---|
| `127.0.0.1`, `10.0.0.1`, `169.254.169.254`, `[::1]` | blocked | 403, error 1003 |
| `localtest.me`, and `nip.io` names for three private addresses | blocked | 530, error 1016 |

One run, from one location. It did not try a name whose answer changes between lookups.

## Implementation Record

2026-12-03.

- The owner published `@pubmahub/websub` 0.1.0 and added a trusted publisher. A fresh project installed it from npm.
- Version 0.1.1, with no code changes, is its first release through the trusted publisher.
