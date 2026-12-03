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
declare const previous: Subscription | null, options: SubscribeOptions, net: Net, hubRequest: Request;
declare function save(state: Subscription): Promise<void>;
declare function load(callbackId: string): Promise<Subscription>;
declare function sendAgain(request: OutboundRequest, sentRev: number, url: string | undefined): void;
declare function keepPolling(topic: string): void;`,
    answerType: 'HubResponseOutcome["next"]',
  },
  receive: {
    declarations: `
import { parseFeed, type ParseResult } from "@pubmahub/feeds";
import { handleDelivery, type DeliveryResult, type Subscription } from "@pubmahub/websub";
declare const hubRequest: Request, state: Subscription;
declare function savePushed(result: ParseResult): Promise<void>;
declare function schedulePoll(topic: string): Promise<void>;
declare function log(message: string): void;`,
    answerType: 'DeliveryResult["kind"]',
  },
  renew: {
    declarations: `
import { expirePending, needsRenewal, prepareSubscribe, type PreparedRequest, type Subscription } from "@pubmahub/websub";
declare const state: Subscription, callbackBase: string;
declare function save(state: Subscription): Promise<void>;
declare function send(prepared: PreparedRequest): Promise<void>;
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

test("every step and answer is in the page's HTML, so it reads without a script", () => {
  const html = homePage();
  for (const step of STEPS) {
    assert.ok(html.includes(`id="${step.id}"`), step.id);
    for (const answer of step.answers) {
      assert.ok(html.includes(answer.title), answer.title);
    }
  }
  assert.doesNotMatch(html, / hidden[ >]/);
});
