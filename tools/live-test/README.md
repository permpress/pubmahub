# Live test

A temporary Cloudflare Worker that checks the packages against a real hub, and probes what a deployed Worker can reach. It serves a made-up feed, subscribes to it at the hub in `wrangler.jsonc`, publishes an entry, records the delivery, unsubscribes, and runs the probe.

**Running it deploys to your Cloudflare account, contacts a public hub, and asks Cloudflare's network for private addresses.** An agent needs the owner's typed yes first.

`make test` runs the same round trip against a pretend hub inside a local Workers runtime, with nothing leaving your machine. Running `run.mjs` against `wrangler dev` is different: its probe asks your own network for private addresses and looks up public test names.

## Run it

From the repository root, with `pnpm install` done and the packages built:

```sh
node scripts/check-package.mjs                     # builds the packages
cd tools/live-test
export CONTROL_TOKEN="$(openssl rand -hex 32)"
npx --yes wrangler@4.168.0 deploy
printf %s "$CONTROL_TOKEN" | npx --yes wrangler@4.168.0 secret put CONTROL_TOKEN
WORKER_URL=https://pubmahub-live-test.<your-subdomain>.workers.dev node run.mjs
npx --yes wrangler@4.168.0 delete                  # always, even after a failure
```

## What it exposes while deployed

| Route | Who can use it |
|---|---|
| `/feed` | Anyone: a made-up feed |
| `/websub/<id>` | Anyone can reach it; only requests on the real, unguessable callback, which the hub knows, do or record anything |
| `/control/*` | Holders of the token; others get a 404 |

The status output holds no secret and no callback address.
