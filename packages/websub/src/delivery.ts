// Content a hub posts to the callback.

import { isSignedBy, readSignature } from "./signature.ts";
import { requireDate, requireSubscription, type Subscription } from "./subscription.ts";

export type DeliveryResult =
  /** Signed content from the hub. It is still a stranger's document: parse it as one. */
  | { kind: "delivery"; bytes: Uint8Array; contentType: string }
  /** Something may have changed, but the content cannot be used: fetch the topic. */
  | { kind: "poll-topic"; reason: "too-large" | "unsigned" }
  | { kind: "rejected"; reason: "method" | "signature" | "unknown" | "not-active" | "expired" };

export interface DeliveryOutcome {
  /** Send this to the hub. */
  response: Response;
  result: DeliveryResult;
}

type Rejection = Extract<DeliveryResult, { kind: "rejected" }>["reason"];

/** 204 acknowledges receipt, whether or not the content was used. */
const STATUS: Record<Rejection, number> = { method: 405, signature: 204, unknown: 410, expired: 410, "not-active": 503 };

function answered(status: number, result: DeliveryResult): DeliveryOutcome {
  return { response: new Response(null, { status }), result };
}

const rejected = (reason: Rejection) => answered(STATUS[reason], { kind: "rejected", reason });

/** Why this subscription takes no deliveries now, or undefined if it does. */
function whyClosed(state: Subscription, now: Date): Rejection | undefined {
  if (state.ended) return "unknown";
  const isRunning = state.active !== undefined && Date.parse(state.active.expiresAt) > now.getTime();
  if (isRunning) return undefined;
  // A 503 asks the hub to try again, by when the pending subscribe may be confirmed.
  if (state.pending?.mode === "subscribe") return "not-active";
  return state.active ? "expired" : "unknown";
}

/**
 * Every secret the hub may rightly be signing with: the confirmed one, one asked for in a
 * renewal, and those abandoned recently.
 */
function acceptableSecrets(state: Subscription, now: Date): string[] {
  const abandoned = (state.abandoned ?? []).filter((one) => Date.parse(one.until) > now.getTime());
  return [state.active?.secret, state.pending?.secret, ...abandoned.map((one) => one.secret)].filter((secret) => secret !== undefined);
}

/** The whole body, or undefined once it passes `maxBytes`. */
async function readCapped(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body?.getReader();
  if (reader) {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      total += next.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(next.value);
    }
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * Answers a hub's POST on the callback. `state` is the subscription your route found for
 * that callback, or null. It changes no state, and consumes the request's body. A body
 * that cannot be read throws, so that you answer with a server error and the hub retries.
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
  const closed = whyClosed(state, now);
  if (closed) return rejected(closed);

  // Without a secret anyone who knows the callback could have written the body.
  if (!state.active?.secret) return answered(204, { kind: "poll-topic", reason: "unsigned" });
  const body = await readCapped(request, maxBytes);
  if (!body) return answered(204, { kind: "poll-topic", reason: "too-large" });
  const signature = readSignature(request.headers.get("x-hub-signature"));
  if (!signature || !(await isSignedBy(acceptableSecrets(state, now), signature, body))) return rejected("signature");
  const contentType = request.headers.get("content-type") ?? "application/octet-stream";
  return answered(204, { kind: "delivery", bytes: body, contentType });
}
