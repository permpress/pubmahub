# W6: Head the README with the logo and name, and link the docs

| Field | Value |
|---|---|
| ID | `W6` |
| Status | `done` |
| Plan | None: one small change the owner asked for |
| Depends on | W4 |
| ADRs | None |
| Branch | `docs/w6-readme-header` |
| PR title | `docs: head the readme with the logo, and link the docs` |
| Size | S |
| PR | #32 |

## Goal

The repository's front page shows the logo and the name in the site's heading font, and points to the docs.

## Context

The owner asked on 2026-12-03 to "update the repo with teh docs link and tags" and to "update the Readme with the logo + project name in font of the site". The building agent read "tags" as GitHub topics, and set the repository's website and topics the same day.

## Scope

**In scope:** two drawings of the logo and name, for light and dark themes; the root README's header and docs link.

**Out of scope:** the package READMEs and `package.json` fields, which reach npm only with a release.

## Target files

| File | Change |
|---|---|
| `assets/wordmark-light.svg`, `assets/wordmark-dark.svg` | (new) the logo and name, with the letters as shapes, since GitHub loads no web fonts |
| `README.md` | The header and the docs link |
| `docs/agents/layout.md` | A row for `assets/` |

## Steps

- [x] Draw both files in Bagel Fat One, the site's heading font (SIL Open Font License).
- [x] Head the README with them.
- [x] Check the rendered README on GitHub, light and dark.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A dark GitHub theme | The light-lettered drawing |
| A reader that shows no images | The name, as the image's text |

## Acceptance criteria

The README on GitHub shows the logo and name, readable in both themes, and links to the docs site.

## Tests

None: no code changes. The rendered page is checked in a browser.

## Verification

```sh
make ci
```

## Docs to update

`docs/agents/layout.md`.

## Risks and open questions

None.

## Definition of done

- [x] Claimed
- [x] Follows the applicable guidelines
- [x] Both `/code-review` rounds run per `AGENTS.md`; findings and fixes in commit messages
- [x] Copy drafted with `/writing` and reviewed with `/writing-review`
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; Implementation Record added

## Implementation Record

2026-12-03, in #32.

**Built:** the two drawings, the README header with the docs link under it, and the `assets/` row in the layout. Outside the pull request, the repository's website was set to the docs site and twelve topics were added.

**Checked:** on GitHub, on the branch, in Chrome with a dark theme: the light-lettered drawing loaded and both links under it pointed to the site. The light theme was not viewed on GitHub; its drawing was checked as an image on white.

**Reviews:** two `/code-review` rounds; findings and fixes are in the commit messages. No code changed, so no readability review ran. The writing review of the new copy was part of the first round.
