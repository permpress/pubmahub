# Git workflow

## Use a bare repo and one worktree per todo

```sh
scripts/setup-bare-clone.sh git@github.com:you/project.git ~/git
# -> ~/git/project.git/{main, feat-login, fix-crash, ...}
```

- `main/` is **read-only**. Never commit in it, and never reuse another todo's worktree.
- One worktree per todo, named after the branch with `/` replaced by `-`. Review worktrees: `pr-<number>-review`.
- A plain clone also works; `scripts/worktree-new.sh` creates sibling worktrees there too.
- Dependencies (`node_modules/`, `target/`) are per worktree: install in each.
- **MUST NOT `git stash`.** `refs/stash` is shared by every worktree. Commit `wip: ...` and squash later.

## Start

```sh
scripts/worktree-new.sh feat/b2a-login-form   # pulls main, creates ../feat-b2a-login-form
```

## Branches

`<type>/<short-description>` in kebab-case. `type` is a Conventional Commit type: `feat fix docs refactor test perf build ci chore spike`. Include the todo ID when there is one: `feat/b2a-login-form`. Branches are short-lived. Rebase on `origin/main`; do not merge main in. Plans get their own `docs/<name>-plan` branch, so a plan lands before implementation.

## Commits

Conventional Commits: `type(scope): summary`. Summary is imperative, lowercase, no period, about 72 characters. Breaking changes use `!` or a `BREAKING CHANGE:` footer. The body explains **why**. **MUST NOT** add attribution lines to commit messages or PR descriptions: no agent `Co-Authored-By` trailer, no "Generated with" line, and no link to an agent session.

## Pull requests

- One PR per todo; one thing; under about 400 changed lines (the todo template's size L is the exception: split it if you can).
- The title is a Conventional Commit line: it becomes the squash commit.
- Description: Summary, what changed, sources and decisions, Test plan.
- Docs change in the same PR as the code.
- Claim a todo by opening the PR at once, with a first commit that moves the todo to `ongoing/` marked `[skip ci]`.

## Every PR gets two review rounds

Owner's rule, 2026-12-03.

1. `/code-review high <PR#>` on the Opus model, without `--comment`, so findings stay out of PR comments.
2. Fix findings in new commits; each message lists the findings it fixes. A regression test for a finding should fail on the pre-fix code.
3. Run a second review on the fixed code: **medium** if the first confirmed 7 or more findings, **low** if it confirmed fewer. A finding shown false does not count.
4. Fix the second round's findings, then stop. List anything left in the PR description as follow-ups.

Review correctness and safety first, then API surface, boundaries, tests, docs, and style. Leave to tools what a tool can enforce.

## Code is written and reviewed for readability

Owner's rule, 2026-12-03. Write and refactor code by the `write-readable-code` skill. A PR that changes code also gets that skill's readability review, alongside `/code-review`.

1. Give the diff to a fresh subagent with the skill and none of the author's reasoning, because authors cannot see their own gaps.
2. Fix each **Require** finding. Fix the others, or explain why they stand. Commit fixes apart from behaviour changes, and list each finding in the commit message.
3. Fix a bug found on the way as a separate change with its own test.

## All copy is written and reviewed with the writing skills

Owner's rule, 2026-12-03. Draft any prose a person will read with `/writing`: docs, READMEs, PR descriptions, and user-facing messages. After the code is final, review that copy with `/writing-review` and fix its findings. The review is in addition to the code review.

## Squash-merge with an explicit body

Squash-merge when CI is green and every finding is fixed or explained. Linear history.

```sh
gh pr merge <PR#> --squash --delete-branch --body "<summary of the change>"
```

**Always pass `--body`.** The default squash body lists every commit message, including the claim commit's `[skip ci]`, which would skip every workflow on `main`.

## Clean up

```sh
scripts/worktree-clean.sh feat/b2a-login-form   # refuses unless the PR is MERGED
```

`git worktree list` should show only live work.

## A raised version on main is a release

[ci-and-release.md](../agents/ci-and-release.md) explains how releases work and what the workflow refuses.
