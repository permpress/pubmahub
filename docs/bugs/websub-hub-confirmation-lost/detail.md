# A hub's confirmation is lost

Resolution: [resolution.md](resolution.md)

## What we saw

A subscription lost the hub's confirmation, so the application refused the hub's deliveries. A code review of the docs site found the fault in the `websub` README's examples on 2026-12-03.

## How to reproduce

The reviewer ran the README's sequence against the package sources, with fake storage and a fake hub:

1. Call `prepareSubscribe(null, …)` and save the state.
2. Let the hub answer the request with 202.
3. Load the state.
4. Handle the hub's check, and save what it returns.
5. Pass the state loaded in step 3 to `recordHubResponse`, and save the result.

## Measurements

| The hub's immediate answer | Stored after step 5 | A later delivery |
|---|---|---|
| 202 | Revision 0: a pending subscribe, nothing active | `not-active`, answered 503 |
| 400 | Revision 1: nothing pending, nothing active | `unknown`, answered 410 |

The check had stored revision 1, active. The 400 case is the worse one: 410 tells the hub that the subscription is gone.

## Cause

The README example saved the result of `recordHubResponse` without condition. A state recorded on a copy loaded before the check therefore replaced the checked state. After a 202 that state was the copy itself, still pending. After a 400 it was the copy with the pending change dropped. The README's prose asked for saves over the revision, and its examples did not show one.
