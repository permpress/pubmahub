# A subscription the hub confirmed stays pending

Resolution: [resolution.md](resolution.md)

## What we saw

A code review of the docs site found it on 2026-12-03. An application that copied the `websub` README could lose a hub's confirmation. The hub believes the subscription is active, while the application refuses its deliveries as not active.

## How to reproduce

The reviewer ran the README's sequence against the package sources with fake storage and a fake hub. The hub's check was handled between the `load` and the `save` that follow the hub's immediate answer.

## Measurements

After the sequence the stored state was at revision 0, with a pending subscribe and nothing active. The check had stored revision 1, active.

## Cause

`recordHubResponse` returns the state it was given when an answer records nothing, such as a 2xx. The README example saved that value without condition, so a copy loaded before the check replaced the checked state. The README's prose asked for saves over the loaded revision, and its examples did not show it. The delivery example also left out the content type, so a character set named there was ignored.
