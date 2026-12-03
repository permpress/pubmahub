# Resolution: A delivery in another character set is read wrongly

Detail: [detail.md](detail.md)

## The fix

The README's delivery example passes `result.contentType` to `parseFeed` as the `content-type` header. The packages' code is unchanged.

## How it was checked

| Check | Before | After |
|---|---|---|
| A test that parses a signed ISO-8859-1 delivery with the reported content type | None | In `packages/websub/test/delivery.test.ts` |

The test holds in place the behaviour the example relies on. No test runs the README's text.

## Left for later

- The corrected README reaches npm with the next `websub` release.
- The live test's Worker also parses a delivery without its content type. It is listed in [todos/ready](../../todos/ready/README.md).
