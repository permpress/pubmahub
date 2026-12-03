# @pubmahub/safe-fetch

Request addresses that strangers chose, such as feed, image, and hub URLs, with checks against reaching private networks. It runs on Node 24 and on Cloudflare Workers.

```sh
npm install @pubmahub/safe-fetch
```

```ts
import { safeFetch } from "@pubmahub/safe-fetch";
import { nodeTransport } from "@pubmahub/safe-fetch/node"; // or workersTransport from "/workers"

const result = await safeFetch(
  { url: "https://example.com/feed.xml" },
  { transport: nodeTransport(), maxBytes: 5_000_000, timeoutMs: 10_000, maxRedirects: 5, userAgent: "my-reader/1.0" },
);
if (result.ok) console.log(result.status, result.bytes.byteLength);
else console.log(result.reason); // blocked, too-large, timeout, network, too-many-redirects
```

An HTTP error status is a successful call: check `result.status`. Network failures are returned. Invalid arguments throw.

## Where it runs

| Runtime | Support |
|---|---|
| Node 24 | Supported, with `nodeTransport()` |
| Cloudflare Workers | Supported, with `workersTransport()`, whose protection is weaker than on Node |
| Bun | Tried: 1.4.4 on macOS. `nodeTransport()` connected only to checked addresses, ignored `HTTP_PROXY`, and checked certificates |
| Browsers | No transport: a page cannot check the address it connects to |

"Supported" runtimes are tested on every change. "Tried" means checked once by hand, in December 2026. Node releases after 24, Deno, other browsers, and Bun on Linux or Windows have not been tried.

With pnpm or Bun, use `pnpm add` or `bun add` in place of `npm install`.

## What every call checks

| Check | Rule |
|---|---|
| Scheme | `http` or `https` |
| Port | The default, 80, 443, 8080, or 8443 |
| Credentials | None in the URL |
| Host name | No single-label names, and none ending in `localhost`, `local`, `internal`, or `home.arpa` |
| Address | Public only, which also excludes Azure's platform endpoint. IPv6 must be global unicast, so mapped and NAT64 forms are refused |
| Redirects | Every hop is checked again |
| Size | `maxBytes` caps the decoded body; nothing partial is returned. An encoding the runtime cannot decode is a `network` failure |
| Time | `timeoutMs` covers lookups, redirects, and the body |

A network that reaches IPv4 only through NAT64 will see those hosts blocked.

## What redirects carry

Across origins, only `accept`, `accept-language`, `user-agent`, `if-none-match`, and `if-modified-since` are sent. A 301, 302, or 303 turns a POST into a GET without its body. A 307 or 308 that would send a body to another origin is not followed: you receive the response and decide. Set `followRedirects: false` to receive every redirect. A redirect you receive has its status and headers; its body is empty.

## Protection on Node

The transport resolves the host, refuses it if any address is not public, and lets the socket connect only to the checked addresses. This closes DNS rebinding for these requests. It uses no proxy.

## Protection on Workers is weaker

`fetch` in Workers resolves names itself and cannot be told which address to use. `workersTransport()` therefore:

- refuses to start without the `global_fetch_strictly_public` compatibility flag;
- looks each name up through Cloudflare's DNS-over-HTTPS service first, and refuses private answers;
- does not fetch if that lookup fails.

The lookup is advisory: `fetch` may receive a different answer. We found no documented guarantee that Workers `fetch` cannot reach private addresses.

One probe of a deployed Worker with the flag, in December 2026, found that plain `fetch` was refused for four private IP addresses and did not reach four names resolving to private ones. The probe did not try a name whose answer changes between lookups. **So assume DNS rebinding is possible**, and do not give such a Worker access to private networks.

Each hop to a named host costs two extra subrequests, and sends the name to the resolver.

## Report a security problem

Use [private vulnerability reporting](https://github.com/permpress/pubmahub/security/advisories/new). Do not open a public issue.

## Licence

MIT.
