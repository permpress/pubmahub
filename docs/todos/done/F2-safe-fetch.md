# F2: Guard every outbound request

| Field | Value |
|---|---|
| ID | `F2` |
| Status | `done` |
| Plan | [plan](../../plans/shared-feed-packages.md), D5 |
| Depends on | F1 |
| ADRs | None |
| Branch | `feat/f2-safe-fetch` |
| PR title | `feat(safe-fetch): guard outbound requests` |
| Size | L |
| PR | Before this repository's first commit |

## Goal

`safeFetch` returns capped bytes from public addresses only, as far as each runtime allows.

## Context

The [plan](../../plans/shared-feed-packages.md) API block and D5 define the behaviour. Applications use it for feed, image, and hub addresses.

## Scope

**In scope:** Address and URL checks, redirects, byte and time caps, Node and Workers transports, the limits in the package README.

**Out of scope:** Publishing (F3). The deployed probe needs the owner's typed yes and stays pending without it.

## Target files

| File | Change |
|---|---|
| `packages/safe-fetch/src/` | (new) checks, `safeFetch`, transports |
| `packages/safe-fetch/test/` | (new) |
| `packages/safe-fetch/README.md` | (new) use and limits |

## Steps

- [x] Classify IPv4 and IPv6 addresses, including mapped and translated forms.
- [x] Check URL scheme, port, credentials, and host on every hop.
- [x] Follow redirects by hand; strip credentials across origins.
- [x] Stream the body and stop at the cap.
- [x] Node transport connects only to checked addresses; Workers transport uses DNS-over-HTTPS as advisory.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Private, loopback, link-local, or metadata address, in any notation | `blocked` |
| Redirect to a private address | `blocked` |
| Host resolving to public and private addresses | `blocked` |
| Body over the cap, with or without a length header | `too-large` |
| Slow headers or body | `timeout` |

## Acceptance criteria

Every edge case tested on Node; the shared checks also tested in the Workers runtime.

## Tests

Unit tests for address ranges; transport tests against local fake servers through an injected resolver.

## Verification

```sh
make ci
```

## Docs to update

Package README; this plan if a limit differs from D5.

## Risks and open questions

DNS rebinding on Workers is assumed possible until the probe shows otherwise.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] Reviewed by one agent for security, correctness, and standards; findings and fixes in commit messages
- [ ] `/writing-review`: not run on the README
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

2026-12-03, before this repository's first commit. The [README](../../../packages/safe-fetch/README.md) lists the rules as built.

- Review found that the Workers runtime passes `deflate` and `zstd` through still encoded. The transport now asks only for encodings the runtime decodes and fails on others, tested against the runtime's real fetch.
- Node pinning is tested through an injected socket opener, not against real DNS or TLS.
- **Run later:** the deployed Workers probe, on 2026-12-03 with [F10](F10-release-websub.md). At the time of this record it was pending: It needs the owner's typed yes, and until it runs, DNS rebinding is assumed possible there.
