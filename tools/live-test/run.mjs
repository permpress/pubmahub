#!/usr/bin/env node
// Drives a deployed test Worker through subscribe, publish, delivery, and unsubscribe,
// then probes what it can reach. Needs WORKER_URL and CONTROL_TOKEN in the environment.
const base = process.env.WORKER_URL?.replace(/\/$/, "");
const token = process.env.CONTROL_TOKEN;
if (!base || !token) {
  console.error("set WORKER_URL and CONTROL_TOKEN");
  process.exit(2);
}

const POLL_MS = 5000;
const PATIENCE_MS = 180_000;

async function control(path, method = "POST") {
  const response = await fetch(`${base}/control/${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`/control/${path} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

async function waitFor(what, isDone) {
  const deadline = Date.now() + PATIENCE_MS;
  for (;;) {
    const status = await control("status", "GET");
    if (isDone(status)) return status;
    if (Date.now() > deadline) throw new Error(`gave up waiting for ${what}: ${JSON.stringify(status)}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** Asks the hub for a change, and fails at once if it does not accept the request. */
async function ask(change) {
  const answer = await control(change);
  console.log(`${change}:`, answer);
  if (answer.next !== "await") throw new Error(`the hub did not accept the ${change} request`);
}

/** Signed by the hub, verified, and parsed into items: nothing less counts. */
const isProof = (entry) => entry.what === "post" && entry.kind === "delivery" && Boolean(entry.signatureMethod) && Array.isArray(entry.items);

let failed = false;
async function attempt(step) {
  try {
    await step();
  } catch (error) {
    failed = true;
    console.error(error.message);
  }
}

await attempt(async () => {
  await ask("subscribe");
  const verified = await waitFor("the hub's check", ({ subscription }) => subscription?.active);
  console.log("verified:", verified.subscription.active);
  console.log("publish:", await control("publish"));
  const delivered = await waitFor("a signed delivery", ({ log }) => log.some(isProof));
  console.log("delivery:", delivered.log.filter((entry) => entry.what === "post"));
});
// Whatever happened, ask the hub to forget us before the Worker is deleted.
await attempt(async () => {
  await ask("unsubscribe");
  await waitFor("the unsubscribe check", ({ subscription }) => subscription?.ended === "unsubscribed");
  console.log("unsubscribed");
});
await attempt(async () => console.log("probe:", await control("probe")));
await attempt(async () => console.log("log:", (await control("status", "GET")).log));
process.exit(failed ? 1 : 0);
