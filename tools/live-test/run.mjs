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

let failed = false;
function fail(reason) {
  failed = true;
  console.error(reason);
}

/**
 * Asks the hub for a change. A refusal ends the step. An unclear answer fails the run but
 * lets the step wait, because the hub may have the request and still check it.
 */
async function ask(change) {
  const answer = await control(change);
  console.log(`${change}:`, answer);
  if (answer.next === "failed") throw new Error(`the hub refused the ${change} request`);
  if (answer.next !== "await") fail(`the hub gave no clear answer to the ${change} request`);
}

async function publish() {
  const answer = await control("publish");
  console.log("publish:", answer);
  if (!(answer.status >= 200 && answer.status < 300)) throw new Error("the hub did not accept the publication");
  return answer.entry;
}

/** The published entry, signed by the hub, verified, and parsed: nothing less counts. */
const proves = (published) => (entry) =>
  entry.what === "post" && entry.kind === "delivery" && Boolean(entry.signatureMethod) && Array.isArray(entry.items) && entry.items.includes(published);

async function attempt(step) {
  try {
    await step();
  } catch (error) {
    fail(error.message);
  }
}

await attempt(async () => {
  await ask("subscribe");
  const verified = await waitFor("the hub's check", ({ subscription }) => subscription?.active);
  console.log("verified:", verified.subscription.active);
  const published = await publish();
  const delivered = await waitFor("a signed delivery of the new entry", ({ log }) => log.some(proves(published)));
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
