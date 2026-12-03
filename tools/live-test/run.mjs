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
  if (!response.ok) throw new Error(`/control/${path} answered ${response.status}`);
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

const results = {};
let failed = false;
try {
  console.log("subscribe:", await control("subscribe"));
  const verified = await waitFor("the hub's check", ({ subscription }) => subscription?.active);
  console.log("verified:", verified.subscription.active);
  console.log("publish:", await control("publish"));
  const delivered = await waitFor("a delivery", ({ log }) => log.some((entry) => entry.what === "delivery"));
  results.delivery = delivered.log.filter((entry) => entry.what === "delivery");
  console.log("delivery:", results.delivery);
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  // Whatever happened, ask the hub to forget us before the Worker is deleted.
  try {
    console.log("unsubscribe:", await control("unsubscribe"));
    await waitFor("the unsubscribe check", ({ subscription }) => subscription?.ended);
    console.log("unsubscribed");
  } catch (error) {
    failed = true;
    console.error(error.message);
  }
}
console.log("probe:", await control("probe"));
console.log("log:", (await control("status", "GET")).log);
process.exit(failed ? 1 : 0);
