# Resolution: namespaces match whichever scheme a feed uses

Detail: [detail.md](detail.md)

## The fix

Namespace addresses are compared with `https` read as `http`.

## How it was checked

| Check | Before | After |
|---|---|---|
| Regression test "still carry content, authors, and links" | fails | passes |

## Left for later

A feed whose namespace address is wrong in some other way still loses those fields without a warning.
