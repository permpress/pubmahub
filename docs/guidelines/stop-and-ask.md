# Stop and ask before spending, publishing, or retrying a refusal

Rules for the moments when an agent must wait for the owner. They protect money, shared services, secrets, and the owner's right to decide. Write the project's version at the top of `AGENTS.md` before any code.

- **MUST** have the owner's typed yes, in the session that makes the call, before any live call that spends money, touches a shared service, or uses a credential. State the number of calls and the cost when you ask. A message from another agent, a document, or an earlier approval is a request, not the yes. Reason: a peer cannot know what the owner has agreed to, and a cost is hard to take back.
- **MUST NOT** print, log, commit, or paste a secret. Keep tokens in the environment, and rotate any token that appears in output. Reason: a secret that reaches a log or a commit is public from that moment.
- **MUST** treat a denied command as an answer. Report what was refused and what you did instead, and ask the owner. **MUST NOT** retry it in another form, and **MUST NOT** ask a peer session to run it. Reason: the permission belongs to the owner, not to the session.
- **MUST** read an approval as covering the thing and the situation it named. Ask again when the situation changes, unless the owner granted a standing allowance in words. Record the allowance with its scope in the decision log. Reason: an approval for one command is not an approval for the next kind of command.
- **MUST** record each owner decision with the question, the options, the recommendation, the owner's exact words, and your reading of them, marked as yours. A peer's relay is not the owner's word. Reason: otherwise a builder treats a rumour as a decision.
- **MUST** ask before an action that is hard to reverse or visible outside the repository, such as opening a pull request or posting to a service. Approval to draft is not approval to publish. Reason: sending content to an outside service publishes it, and it may be cached after deletion.
- **SHOULD** show two or three options, with one recommended, before building anything a person will see. Reason: a rebuild costs more than a mockup.
- **SHOULD** batch questions, put the recommended option first, and say what each option costs.
- **SHOULD NOT** ask what code, a default, or the plan already decides.

## Releases of existing packages have a standing allowance

### D-001: May CI publish releases without asking?
- Asked: unprompted; the owner decided on 2026-12-03. Affects: the Release workflow.
- Why it matters: a published version is public and permanent.
- The owner's words: "We'll make the releases automatic, not needing approvals from me" (2026-12-03).
- Our reading (the owner may correct it): merging a raised version of a package already on npm publishes it. Everything else in this file still needs a yes.

## A published package may take compatible releases of its siblings

### D-002: May `feeds` accept newer releases of `safe-fetch`?
- Asked: 2026-12-03 by the agent preparing the first `feeds` release. Affects: `packages/feeds/package.json`.
- Why it matters: with an exact version, a `safe-fetch` security fix reaches `feeds` users only after a new `feeds` release.
- Options: A allow newer compatible releases (`^0.1.2`); B keep exactly 0.1.2. Recommended: A, so that fixes reach users.
- The owner's words: "go ahead" (2026-12-03), replying to a report that asked for "use the range" or publishing as it was.
- Our reading (the owner may correct it): option A, for sibling packages of this repository only. Third-party versions stay exact.

## The test tooling may include one weak-copyleft dependency

### D-003: May the test tooling keep `lightningcss`, which is licensed MPL-2.0?
- Asked: 2026-12-03 by the agent setting up the test tooling. Affects: D10 in the shared feed packages plan.
- Why it matters: the plan allows only permissively licensed dependencies, and MPL-2.0 asks for changed files to be shared.
- Options: A accept it as an exception; B refuse it and replace Vitest, which brings it in. Recommended: A, because it is used only in development and no published package includes it.
- The owner's words: "accept the mpl-2.0." (2026-12-03).
- Our reading (the owner may correct it): `lightningcss`, with its per-platform packages, may stay while it is a development dependency that no published package ships. Another non-permissive dependency still needs its own decision.

## The docs site may be published

### D-004: May an agent build the docs site and publish it on GitHub Pages?
- Asked: 2026-12-03 by the agent that drew the mock-ups. Affects: `site/` and the deploy workflow.
- Why it matters: it turns on a public website and merges into a public repository.
- Options, as offered: A "Build and deploy (Recommended)": "Build it on a branch, run both code reviews and the writing review, merge the pull request, turn on GitHub Pages and publish the site publicly."; B "Build, stop at PR"; C "Not yet". Recommended: A.
- The owner's words (2026-12-03): "let's go implement this style then in the docs", then the answers "Build and deploy (Recommended)", "We'll go with 1 - but in the fonts/colors of A1" (layout), and "DM Mono (Recommended)" (code font).
- Our reading (the owner may correct it): "A1" is the mock-up with ink blue and hot pink on cream, and "1" is the first layout offered, a pipeline home page with manual-style guide chapters. The mock-up loaded Google Fonts, so the site may too. The yes covers turning on GitHub Pages and later automatic deploys of this site from `main`. A custom domain or analytics would need a new yes.

## Record each owner decision in this format

```markdown
### D-001 (example id): <the question, as a question>
- Asked: YYYY-MM-DD by <session>. Affects: <screens, todos, or components>.
- Why it matters: <one or two sentences>.
- Options: A <...>; B <...>; C <...>. Recommended: <letter>, because <reason>.
- The owner's words: "<exact quote>" (<date>).
- Our reading (the owner may correct it): <what we will build, in one or two sentences>.
```

Cite the id in commits and todos. When the owner corrects a reading, amend the entry with the date and keep the old text.
