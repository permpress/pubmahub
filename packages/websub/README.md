# @pubmahub/websub

Subscribes to [WebSub](https://www.w3.org/TR/websub/) hubs, answers their checks, and receives their deliveries, on Node 24 and Cloudflare Workers.

```sh
npm install @pubmahub/websub @pubmahub/safe-fetch
```

The requests it prepares are sent with `safeFetch` from `@pubmahub/safe-fetch`.

In December 2026 a deployed Worker subscribed at `pubsubhubbub.appspot.com`, received a delivery signed with SHA-1, and unsubscribed. No other hub has been tried.

## Where it runs

| Runtime | Support |
|---|---|
| Node 24 | Supported |
| Cloudflare Workers | Supported |
| Bun | Tried: 1.4.4 on macOS |
| Browsers | The calls ran in Chrome, but a hub cannot reach a page: subscribe from a server |

"Supported" runtimes are tested on every change. "Tried" means checked once by hand, in December 2026. Node releases after 24, Deno, other browsers, and Bun on Linux or Windows have not been tried.

With pnpm or Bun, use `pnpm add` or `bun add` in place of `npm install`.

## Subscribe

```ts
import { prepareSubscribe, recordHubResponse } from "@pubmahub/websub";

const { state, request } = prepareSubscribe(previous, { topic, hub, callbackBase: "https://app.example.com/websub" }, new Date());
// Replace the revision you loaded. A new record has a new callback ID, so nothing is stored under it yet.
const replacedRev = previous?.callbackId === state.callbackId ? previous.rev : undefined;
await save(state, { onlyIfRevisionIs: replacedRev });
const result = await safeFetch(request, net); // from @pubmahub/safe-fetch
const latest = await load(state.callbackId);
if (!latest) return; // deleted while the request was out: nothing to record
const recorded = recordHubResponse(latest, state.rev, result);
if (recorded.state !== latest) await save(recorded.state, { onlyIfRevisionIs: latest.rev });
```

`save` and `load` stand for your own storage. `topic` and `hub` come from `discoverHubs` in `@pubmahub/feeds`. **Save the state before you send**, because a hub may check the callback before it answers.

**Save each state only over the revision it came from.** `save(state, { onlyIfRevisionIs: n })` stands for a write that throws unless the stored revision is `n`; with `undefined`, it writes only where nothing is stored. After a throw, the subscription has moved on: stop, load it again, and decide afresh. A save without that condition can undo a hub's check that arrived after your load, and the callback then refuses deliveries.

| `next` | Meaning |
|---|---|
| `await` | The hub accepted the request, or the state has already moved on |
| `retry` | Send again later; with `redirect`, send the same request to that address |
| `failed` | The pending change is dropped; anything active stays |

Limit how many redirects you follow. A redirect from an HTTPS hub to plain HTTP is reported as `failed`.

The hub's check does not say which request it answers. So a repeated subscribe request keeps the pending secret. A secret you drop with a request the hub may have received stays in `state.abandoned` for a time.

## Answer the hub's checks

```ts
import { handleVerification } from "@pubmahub/websub";

const state = await load(callbackIdFromPath); // or null
const outcome = handleVerification(request, state, new Date());
// A changed state always has a record. The extra checks are for the type checker.
if (state && outcome.state && outcome.state !== state) await save(outcome.state, { onlyIfRevisionIs: state.rev });
return outcome.response;
```

Serve the callback at `callbackBase` plus one path segment, and look the subscription up by that segment. If saving fails, answer with a server error instead of `outcome.response`.

| `event` | Meaning | Response |
|---|---|---|
| `verified` | The subscription is active until `state.active.expiresAt` | 200, echoing the challenge |
| `unsubscribed` | The subscription ended at your request | 200, echoing the challenge |
| `denied` | The hub ended it | 200 |
| `refused` | Nothing asked for matched | 404 |

## Receive deliveries

```ts
import { handleDelivery } from "@pubmahub/websub";
import { parseFeed } from "@pubmahub/feeds";

const { response, result } = await handleDelivery(request, state, new Date(), { maxBytes: 2_000_000 });
// A delivery or a poll always has a record. The `&& state` checks are for the type checker.
if (result.kind === "delivery" && state) {
  const headers = new Headers({ "content-type": result.contentType }); // may name the character set
  await saveParseResult(await parseFeed({ bytes: result.bytes, headers, url: state.topic }));
}
if (result.kind === "poll-topic" && state) await schedulePoll(state.topic);
return response;
```

`saveParseResult` and `schedulePoll` stand for your own code. `handleDelivery` changes no state, and may consume the request's body. If you cannot keep a delivery, answer with a server error so that the hub retries.

| `result.kind` | When | Response |
|---|---|---|
| `delivery` | The signature matches; `bytes` is the content | 204 |
| `poll-topic`: `no-secret` or `too-large` | The subscription has no secret, or the body is over `maxBytes`: fetch the topic yourself | 204 |
| `rejected`: `signature` | A secret is set and the signature is bad or missing; no content is returned | 204 |
| `rejected`: `not-active` | A subscribe is pending and nothing is running | 503 |
| `rejected`: `unknown` or `expired` | No record, ended, or lapsed with nothing pending | 410 |
| `rejected`: `method` | Not a POST | 405 |

**Signed content is still a stranger's document.** Parse it and sanitise its HTML like anything you poll. Keep polling the topic, less often, while push is active.

## Renew and expire

```ts
import { expirePending, needsRenewal, prepareSubscribe } from "@pubmahub/websub";

const current = expirePending(state, new Date());
if (current !== state) await save(current, { onlyIfRevisionIs: state.rev });
if (needsRenewal(current, new Date())) {
  const prepared = prepareSubscribe(current, { topic: current.topic, hub: current.hub, callbackBase }, new Date());
  // save prepared.state over current.rev, send prepared.request, and record the answer as above
}
```

Call these from your scheduler. A renewal is due once half of the lease has passed. `expirePending` gives up on a request the hub has not checked within 24 hours, and returns the same object when nothing is due.

`needsRenewal` is also false while a change is pending. Three more cases keep a scheduler from hammering a hub or undoing your wishes:

- **After a failed or unanswered subscribe,** until `setbacks.retryAt`. The wait starts at five minutes and doubles, up to a day, or an eighth of a short lease.
- **Once you ask to unsubscribe,** even if the hub never answers. Call `prepareUnsubscribe` again to retry.
- **Before the first confirmation.** Start such a subscription again when you choose to.

A secret that a renewal replaces stays acceptable for a day at most, in `state.replaced`.

## Protect the callback

- Each subscription gets its own callback, ending in 256 random bits. Anyone who learns it can end the subscription or shorten its lease, so do not log or publish it.
- Serve it over HTTPS.
- A secret is sent only to an HTTPS hub. Store it as you would any credential.
- The challenge is echoed as `application/octet-stream` with `nosniff`, so that a browser does not run it.

A renewal keeps the callback so that one record covers it, although the specification advises a new one. A new hub or topic gets a new record; unsubscribe the old one and keep it until that is confirmed.

No lease is believed for more than a year. A check that nothing asked for can shorten a lease but not extend it.

## Report a security problem

Use [private vulnerability reporting](https://github.com/permpress/pubmahub/security/advisories/new). Do not open a public issue.

## Licence

MIT.
