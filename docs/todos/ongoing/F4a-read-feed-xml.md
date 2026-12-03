# F4a: Read feed XML safely

| Field | Value |
|---|---|
| ID | `F4a` |
| Status | `ongoing` |
| Plan | [plan](../../plans/shared-feed-packages.md), D9 |
| Depends on | F1 |
| ADRs | [0003](../../decisions/0003-items-are-identified-within-a-feed.md) |
| Branch | `feat/f4a-read-feed-xml` |
| PR title | `feat(feeds): read feed XML safely` |
| Size | L |
| PR | — |

## Goal

Bytes from a stranger become a stream of namespaced elements and text, within fixed limits, and silent damage is reported.

## Context

The [parser survey](../../research/feed-parsers/README.md) lists the guards htmlparser2 needs.

## Scope

**In scope:** A new private `packages/feeds`; choosing and applying the encoding; removing the document type; tokenizing; namespaces and `xml:base`; depth limit; damage warnings.

**Out of scope:** Mapping to feeds and items (F4b). Publishing (F7).

## Target files

| File | Change |
|---|---|
| `packages/feeds/src/encoding.ts` | (new) encoding choice and decoding |
| `packages/feeds/src/xml.ts` | (new) reader |
| `packages/feeds/test/` | (new) |

## Steps

- [ ] Add the package and htmlparser2, with licences checked.
- [ ] Choose the encoding: byte order mark, then HTTP charset, then XML declaration, then UTF-8. Fall back to the declaration when a claimed UTF-8 does not decode.
- [ ] Remove the document type, aware of quotes, brackets, and comments.
- [ ] Resolve namespaces and `xml:base`; recognise common undeclared prefixes.
- [ ] Throw beyond the depth limit; report implied closes and unclosed documents.
- [ ] Let the caller stop early.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Entity definitions in a document type, including ones holding markup | no expansion and no injected elements |
| `&nbsp;` or a bare `&` | kept literally |
| Wrong or unknown charset | a warning, not a crash |
| Nesting beyond the limit | an error |
| Cut off inside a tag, comment, or CDATA | marked damaged |

## Acceptance criteria

Every edge case passes on Node and in the Workers runtime.

## Tests

Unit tests with small synthetic documents, fed whole and in tiny chunks.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`.

## Risks and open questions

The tokenizer recovers silently; damage detection may miss a form we have not thought of.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
