import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { headingId } from "../../site/markdown.mjs";
import { homePage } from "../../site/pages.mjs";
import { STEPS } from "../../site/pipeline.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

// What each step's code may use: the real packages, and stand-ins for the reader's own functions.
// `answerType` names the package type whose values the step's answers must cover, no more and no less.
const CONTEXT = {
  find: {
    declarations: `
import { discoverFeeds, type FoundFeed } from "@pubmahub/feeds";
import type { Net } from "@pubmahub/safe-fetch";
declare const siteUrl: string, net: Net;
declare function choose(feeds: FoundFeed[]): void;
declare function askForAddress(): void;
declare function show(error: string): void;`,
  },
  poll: {
    declarations: `
import { pollFeed, type Item, type PollResult, type PollState } from "@pubmahub/feeds";
import type { Net } from "@pubmahub/safe-fetch";
declare const state: PollState, net: Net;
declare function saveItems(items: Item[]): Promise<void>;
declare function saveState(state: PollState, when: { onlyIfRevisionIs: number }): Promise<void>;
declare function log(message: string): void;
declare function schedule(time: PollState["nextPollAt"]): void;
declare function stopPolling(url: string): void;`,
    answerType: 'PollResult["outcome"]',
  },
  subscribe: {
    declarations: `
import { safeFetch, type Net, type OutboundRequest } from "@pubmahub/safe-fetch";
import { handleVerification, prepareSubscribe, recordHubResponse, type HubResponseOutcome, type SubscribeOptions, type Subscription } from "@pubmahub/websub";
declare const options: SubscribeOptions, net: Net, hubRequest: Request, callbackIdFromPath: string;
declare function save(state: Subscription, over?: { onlyIfRevisionIs: number | undefined }): Promise<void>;
declare function load(callbackId: string): Promise<Subscription | null>;
declare function sendAgain(request: OutboundRequest, sentRev: number, url: string | undefined): void;
declare function keepPolling(topic: string): void;`,
    answerType: 'HubResponseOutcome["next"]',
  },
  receive: {
    declarations: `
import { parseFeed, type Item } from "@pubmahub/feeds";
import { handleDelivery, type DeliveryResult, type Subscription } from "@pubmahub/websub";
declare const hubRequest: Request, callbackIdFromPath: string;
declare function load(callbackId: string): Promise<Subscription | null>;
declare function saveItems(items: Item[]): Promise<void>;
declare function schedulePoll(topic: string): Promise<void>;
declare function log(message: string): void;`,
    answerType: 'DeliveryResult["kind"]',
  },
  renew: {
    declarations: `
import { safeFetch, type Net } from "@pubmahub/safe-fetch";
import { expirePending, needsRenewal, prepareSubscribe, type Subscription } from "@pubmahub/websub";
declare const state: Subscription, callbackBase: string, net: Net;
declare function save(state: Subscription, over: { onlyIfRevisionIs: number }): Promise<void>;
declare function keepPolling(topic: string): void;`,
  },
};

/** One TypeScript module per answer, holding exactly the code the page shows for it. */
function modules() {
  const files = new Map();
  for (const step of STEPS) {
    const { declarations, answerType } = CONTEXT[step.id];
    for (const answer of step.answers) {
      files.set(`${step.id}-${headingId(answer.name)}.ts`, `${declarations}\nexport async function shown() {\n${step.sharedCode}\n${answer.code}\n}\n`);
    }
    if (answerType) {
      const names = step.answers.map((answer) => `${JSON.stringify(answer.name)}: true`).join(", ");
      files.set(`${step.id}-answers.ts`, `${declarations}\nexport const covered: Record<${answerType}, true> = { ${names} };\n`);
    }
  }
  return files;
}

test("the home page's code type-checks, and its answers are the ones the packages give", async (t) => {
  // Inside the repository, so that the compiler finds the installed types.
  const folder = await mkdtemp(join(ROOT, ".typecheck-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const [name, source] of modules()) {
    await writeFile(join(folder, name), source);
  }
  await writeFile(join(folder, "package.json"), JSON.stringify({ type: "module" }));
  await writeFile(join(folder, "tsconfig.json"), JSON.stringify({ extends: "../tsconfig.json", compilerOptions: { noEmit: true }, include: ["*.ts"] }));
  const compiler = join(ROOT, "node_modules", ".bin", "tsc");
  const errors = await promisify(execFile)(compiler, ["-p", folder], { cwd: ROOT }).then(
    () => "",
    (failure) => failure.stdout || failure.message,
  );
  assert.equal(errors, "");
});

function shownCode(stepId, answerName) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  return `${step.sharedCode}\n${step.answers.find((answer) => answer.name === answerName).code}`;
}

function assertInOrder(code, first, second) {
  assert.ok(code.includes(first) && code.indexOf(first) < code.indexOf(second), `${first} must come before ${second}`);
}

test("an answer that tests the package's value tests its own", () => {
  for (const step of STEPS.filter(({ id }) => CONTEXT[id].answerType)) {
    for (const answer of step.answers) {
      for (const [, tested] of answer.code.matchAll(/\.(?:outcome|next|kind) === "([^"]+)"/g)) {
        assert.equal(tested, answer.name, `${step.id}: ${answer.name}`);
      }
    }
  }
});

test("the code saves in the order the packages ask for", () => {
  assertInOrder(shownCode("poll", "updated"), "await saveItems(", "await saveState(");
  assertInOrder(shownCode("subscribe", "await"), "await save(state)", "await safeFetch(");
  assertInOrder(shownCode("renew", "due"), "await save(prepared.state", "await safeFetch(");
});

// The revision each shown save must name: the one its state was loaded or prepared from.
const GUARDED_SAVES = [
  ["poll", "updated", "saveState(result.state, { onlyIfRevisionIs: state.rev })"],
  ["subscribe", "await", "save(recorded.state, { onlyIfRevisionIs: current.rev })"],
  ["subscribe", "await", "save(outcome.state, { onlyIfRevisionIs: stored?.rev })"],
  ["renew", "due", "save(next, { onlyIfRevisionIs: state.rev })"],
  ["renew", "due", "save(prepared.state, { onlyIfRevisionIs: next.rev })"],
];

test("a loaded state is saved only over the revision it came from", () => {
  for (const [stepId, answerName, save] of GUARDED_SAVES) {
    assert.ok(shownCode(stepId, answerName).includes(save), save);
  }
  const allowed = new Set([...GUARDED_SAVES.map(([, , save]) => `await ${save};`), "await save(state);"]);
  for (const step of STEPS) {
    for (const answer of step.answers) {
      for (const [save] of shownCode(step.id, answer.name).matchAll(/await save(State)?\([^;]*;/g)) {
        // Every poll answer saves the state the same way.
        assert.ok(allowed.has(save), `${step.id}: ${answer.name}: ${save}`);
      }
    }
  }
});

test("every step and answer is in the page's HTML, in order, so it reads without a script", () => {
  const html = homePage();
  let readUpTo = 0;
  for (const step of STEPS) {
    for (const answer of step.answers) {
      for (const text of [answer.title, answer.meaning, answer.nextMove]) {
        const at = html.indexOf(text, readUpTo);
        assert.ok(at >= 0, `${step.id}: ${text}`);
        readUpTo = at;
      }
    }
  }
  assert.doesNotMatch(html, /\shidden(\s|=|>)/);
});

test("the home page's script can pick its default step", () => {
  assert.match(homePage(), /data-step="poll"/);
});
