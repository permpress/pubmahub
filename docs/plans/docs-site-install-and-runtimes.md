# Say how to install each package, and where it runs

- **Status:** In progress
- **Date:** 2026-12-03
- **Baseline:** `main` at `06d0e72`, inspected 2026-12-03
- **Asked for by:** the owner
- **Builds on:** [docs-site.md](docs-site.md), [docs-site-reading-aids.md](docs-site-reading-aids.md)
- **Todos:** [W5](../todos/ongoing/W5-install-and-runtimes.md)

## 1. Goal

A reader installs a package with the package manager they use, and learns before installing whether it runs where their code does.

## 2. What the system does today

As of 2026-12-03, the READMEs and the site show `npm install` only. They name Node 24 and Cloudflare Workers, and say nothing about Bun or browsers.

On 2026-12-03 we ran the built packages outside their supported runtimes:

| Where | What ran | Result |
|---|---|---|
| Bun 1.4.4, macOS 27.0.1 | `parseFeed` in four character sets, Atom, and JSON Feed; `discoverFeeds` and `pollFeed` with a stand-in transport; a refusal by `safeFetch`; a WebSub subscription, check, and signed delivery | Passed |
| Bun, the Node transport | Connections only to the checked addresses, IPv6 included; `HTTP_PROXY` ignored; a name resolving to a private address blocked; gzip and Brotli decoded; an untrusted certificate and a wrong name refused | Passed |
| Bun, `bun --bun x vitest run --project node` | 12 files, 512 tests | Passed |
| Chrome, a bundle from `bun build --target=browser` | The checks of the first row | Passed |

Node releases after 24, Deno, other browsers, and Bun on Linux or Windows were not tried.

## 3. What others do

We surveyed no other sites.

## 4. Decisions

The owner asked for "both npm and npm options", and to "list support" for browsers, Node, and Bun in the docs (2026-12-03). The building agent read the first as npm and pnpm, and added Bun. The owner may change any choice below.

- **D1. The site shows one install command at a time, chosen from npm, pnpm, and Bun.** The choice is made with radio buttons and style rules, so it works without JavaScript, and a copy button copies one command. The build derives the pnpm and Bun commands from the README's `npm install` line.
- **D2. Each package README says where it runs,** under "Where it runs". The packages page shows those sections.
- **D3. "Supported" means tested on every change;** "tried" means checked once by hand, with the date. Bun and browsers are not called supported.

## 5. Order of work

| Todo | Delivers | Depends on |
|---|---|---|
| W5 | Install choices and the support sections | W4 |

## 6. Risks and open questions

- The Bun and browser results age: no test repeats them.
- npm shows the new README sections only from each package's next release.
