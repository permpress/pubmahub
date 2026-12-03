# Ready

Unscheduled ideas (not todo files; none are claimable).

| Wish | Why it is not pre-wired |
|---|---|
| Baseline ratchet for size, complexity, and duplication (per-file limits that may only go down) | Needs a linter. Pattern in [maintainability.md](../../guidelines/maintainability.md). |
| The live test's Worker passes a delivery's content type to `parseFeed` | `tools/live-test/src/worker.ts` omits it ([bug](../../bugs/websub-delivery-loses-character-set/README.md)); a change there needs a live run to check. |
| A release waiting on `main` cannot be replaced by a run from another branch | `release.yml` shares one concurrency group across branches, as the docs site workflow once did. |
| `actions.lock` verification job + auto-merge guard | Not set up yet. Pattern in [ci-and-release.md](../../agents/ci-and-release.md). |
