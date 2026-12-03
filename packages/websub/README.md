# @pubmahub/websub

Subscribes to [WebSub](https://www.w3.org/TR/websub/) hubs and answers their checks, on Node 24 and Cloudflare Workers. It is not yet published, and receiving deliveries is planned.

## Subscribe

```ts
import { prepareSubscribe, recordSubscribeResponse } from "@pubmahub/websub";

const { state, request } = prepareSubscribe(previous, { topic, hub, callbackBase: "https://app.example.com/websub" }, new Date());
await save(state);
const result = await safeFetch(request, net); // from @pubmahub/safe-fetch
const recorded = recordSubscribeResponse(await load(state.callbackId), state.rev, result);
await save(recorded.state);
```

`save` and `load` stand for your own storage. `topic` and `hub` come from `discoverHubs` in `@pubmahub/feeds`. **Save the state before you send**, because a hub may check the callback before it answers. Save each later state only over the revision it came from.

| `next` | Meaning |
|---|---|
| `await` | The hub accepted the request, or the state has already moved on |
| `retry` | Send again later; with `redirect`, send the same request to that address |
| `failed` | The pending change is dropped; anything active stays |

Limit how many redirects you follow. A redirect that would carry the secret over plain HTTP is reported as `failed`.

## Answer the hub's checks

```ts
import { handleVerification } from "@pubmahub/websub";

const state = await load(callbackIdFromPath); // or null
const outcome = handleVerification(request, state, new Date());
if (outcome.state !== state) await save(outcome.state);
return outcome.response;
```

Serve the callback at `callbackBase` plus one path segment, and look the subscription up by that segment. If saving fails, answer with a server error instead of `outcome.response`.

| `event` | Meaning | Response |
|---|---|---|
| `verified` | The subscription is active until `state.active.expiresAt` | 200, echoing the challenge |
| `unsubscribed` | The subscription ended at your request | 200, echoing the challenge |
| `denied` | The hub ended it | 200 |
| `refused` | Nothing asked for matched | 404 |

## Protect the callback

- Each subscription gets its own callback, ending in 256 random bits. Anyone who learns it can end the subscription, so do not log or publish it.
- Serve it over HTTPS.
- A secret is sent only to an HTTPS hub. Store it as you would any credential.
- The challenge is echoed as `application/octet-stream` with `nosniff`, so that a browser does not run it.

A renewal keeps the callback, although the specification advises a new one, so that one record covers the renewal. A new hub or topic gets a new record; keep the old one until it ends. No lease is believed for more than a year.
