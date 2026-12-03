# A confirmed subscription stays pending

Resolution: [resolution.md](resolution.md)

## What we saw

A subscription that the hub had confirmed stayed pending, so the application refused its deliveries as not active. A code review of the docs site found the fault in the `websub` README's examples on 2026-12-03.

## How to reproduce

The reviewer ran the README's sequence against the package sources, with fake storage and a fake hub:

1. Call `prepareSubscribe(null, …)` and save the state.
2. Let the hub answer the request with 202.
3. Load the state.
4. Handle the hub's check, and save what it returns.
5. Pass the state loaded in step 3 to `recordHubResponse`, and save the result.

## Measurements

After step 5 the stored state was at revision 0, with a pending subscribe and nothing active. The check had stored revision 1, active.

## Cause

The README example saved the result of `recordHubResponse` without condition. A state recorded on a copy loaded before the check therefore replaced the checked state, whether the answer left that copy as it was (a 202) or dropped the pending change (a 400). The README's prose asked for saves over the revision, and its examples did not show one.
