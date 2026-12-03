# A delivery in another character set is read wrongly

Resolution: [resolution.md](resolution.md)

## What we saw

An application that copied the `websub` README's delivery example could not rely on the character set a hub declared. A code review of the docs site found the fault on 2026-12-03.

## How to reproduce

Sign a delivery whose bytes are ISO-8859-1 and whose `content-type` names that set, and whose XML declaration names none. Pass `result.bytes` to `parseFeed` without headers.

## Measurements

For a feed titled "Café" in ISO-8859-1:

| `parseFeed` is given | Title read | Warning |
|---|---|---|
| No headers | `Caf�` | The bytes are not valid UTF-8 |
| The delivery's content type | `Café` | None |

## Cause

The example gave `parseFeed` the bytes and the topic only. `handleDelivery` reports the content type as `result.contentType`, and the example dropped it.
