<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-dark.svg">
    <img src="assets/wordmark-light.svg" alt="pubmahub" width="356" height="80">
  </picture>
</h1>

**[Read the docs](https://permpress.github.io/pubmahub/)** · [llms.txt, for language models](https://permpress.github.io/pubmahub/llms.txt)

TypeScript packages for working with feeds (RSS, Atom, JSON Feed, and podcasts) and for push delivery through [WebSub](https://www.w3.org/TR/websub/). They target Node 24 and Cloudflare Workers.

| Package | What it does | State |
|---|---|---|
| [`@pubmahub/safe-fetch`](packages/safe-fetch/README.md) | Requests addresses that strangers chose, with guards against reaching private networks | [On npm](https://www.npmjs.com/package/@pubmahub/safe-fetch). Weaker on Workers: read its limits |
| [`@pubmahub/feeds`](packages/feeds/README.md) | Parses, discovers, and polls feeds | [On npm](https://www.npmjs.com/package/@pubmahub/feeds) |
| [`@pubmahub/websub`](packages/websub/README.md) | Subscribes to hubs and receives deliveries | [On npm](https://www.npmjs.com/package/@pubmahub/websub) |

The design and order of work are in [the plan](docs/plans/shared-feed-packages.md).

## The docs site

After `pnpm install`, `make site` builds [the docs site](https://permpress.github.io/pubmahub/) into `site/dist/`. It also writes `llms.txt`, `llms-full.txt`, and a Markdown file for each chapter, for language models. The guide chapters come from sections of the package READMEs, chosen by heading, so renaming a heading means updating `site/chapters.mjs`.

## Work on it

You need Node.js 24 and pnpm.

```sh
pnpm install
make ci
```

`make ci` runs the checks and tests that CI runs. Rules for contributors and coding agents are in [AGENTS.md](AGENTS.md).

## Licence

MIT. See [LICENSE](LICENSE).
