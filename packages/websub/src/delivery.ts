// Content a hub posts to the callback.

import { isSignedBy, readSignature } from "./signature.ts";
import { requireDate, requireSubscription, type Lease, type Subscription } from "./subscription.ts";

export type DeliveryResult =
  /** Signed content from the hub. It is still a stranger's document: parse it as one. */
  | { kind: "delivery"; bytes: Uint8Array; contentType: string }
  /**
   * Something may have changed, but the content cannot be used: fetch the topic.
   * "no-secret": the subscription has no secret, so no signature can be trusted.
   */
  | { kind: "poll-topic"; reason: "too-large" | "no-secret" }
  | { kind: "rejected"; reason: "method" | "signature" | "unknown" | "not-active" | "expired" };

export interface DeliveryOutcome {
  /** Send this to the hub. */
  response: Response;
  result: DeliveryResult;
}

type Rejection = Extract<DeliveryResult, { kind: "rejected" }>["reason"];

/**
 * 410 tells the hub the subscription is gone. 503 asks it to retry, by which time a
 * pending subscribe may be confirmed. A bad signature still gets 204: the content is
 * ignored, and receipt acknowledged.
 */
const REJECTION_STATUS: Record<Rejection, number> = { method: 405, signature: 204, unknown: 410, expired: 410, "not-active": 503 };

const FIRST_BUFFER_BYTES = 16 * 1024;

function answered(status: number, result: DeliveryResult): DeliveryOutcome {
  const headers: Record<string, string> = status === 405 ? { allow: "GET, POST" } : {};
  return { response: new Response(null, { status, headers }), result };
}

const rejected = (reason: Rejection) => answered(REJECTION_STATUS[reason], { kind: "rejected", reason });

/** The lease deliveries arrive under, or why this subscription takes none now. */
function runningLease(state: Subscription, now: Date): Lease | Rejection {
  if (state.ended) return "unknown";
  if (state.active && Date.parse(state.active.expiresAt) > now.getTime()) return state.active;
  if (state.pending?.mode === "subscribe") return "not-active";
  return state.active ? "expired" : "unknown";
}

/**
 * Every secret the hub may rightly be signing with: the confirmed one, one asked for in a
 * renewal, and those replaced or abandoned recently.
 */
function acceptableSecrets(state: Subscription, now: Date): string[] {
  const former = [state.replaced, ...(state.abandoned ?? [])].filter((one) => one !== undefined);
  const recent = former.filter((one) => Date.parse(one.until) > now.getTime());
  return [state.active?.secret, state.pending?.secret, ...recent.map((one) => one.secret)].filter((secret) => secret !== undefined);
}

/**
 * The whole body, or undefined once it passes `maxBytes`. Chunks are copied into one
 * buffer, because a sender choosing tiny chunks could make keeping them cost far more
 * memory than their bytes.
 */
async function readCapped(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const isDeclaredTooLarge = Number(request.headers.get("content-length") ?? 0) > maxBytes;
  let buffer = new Uint8Array(Math.min(FIRST_BUFFER_BYTES, maxBytes));
  let length = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    const needed = length + next.value.byteLength;
    if (isDeclaredTooLarge || needed > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    if (needed > buffer.length) {
      const larger = new Uint8Array(Math.min(maxBytes, Math.max(needed, buffer.length * 2)));
      larger.set(buffer.subarray(0, length));
      buffer = larger;
    }
    buffer.set(next.value, length);
    length = needed;
  }
  return buffer.slice(0, length);
}

/**
 * Answers a hub's POST on the callback. `state` is the subscription your route found for
 * that callback, or null. It changes no state. It may consume the request's body, so do
 * not read that afterwards. A body that cannot be read throws, so that you answer with a
 * server error and the hub retries.
 */
export async function handleDelivery(
  request: Request,
  state: Subscription | null,
  now: Date,
  limits: { maxBytes: number },
): Promise<DeliveryOutcome> {
  requireDate(now);
  const { maxBytes } = limits;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new TypeError(`maxBytes must be a whole number, zero or more: ${maxBytes}`);
  if (request.method !== "POST") return rejected("method");
  if (state === null) return rejected("unknown");
  requireSubscription(state);
  const lease = runningLease(state, now);
  if (typeof lease === "string") return rejected(lease);

  // Without a secret anyone who knows the callback could have written the body.
  if (!lease.secret) return answered(204, { kind: "poll-topic", reason: "no-secret" });
  const body = await readCapped(request, maxBytes);
  if (!body) return answered(204, { kind: "poll-topic", reason: "too-large" });
  const signature = readSignature(request.headers.get("x-hub-signature"));
  if (!signature || !(await isSignedBy(acceptableSecrets(state, now), signature, body))) return rejected("signature");
  const contentType = request.headers.get("content-type") ?? "application/octet-stream";
  return answered(204, { kind: "delivery", bytes: body, contentType });
}
