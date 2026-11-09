/**
 * Workflows as code.
 *
 * The exported n8n JSON in n8n/workflows/ is GENERATED from this file plus
 * the Code-node sources in n8n/src/code/. Why:
 *  - Code-node JavaScript lives in real files that are reviewed, linted and
 *    unit-tested (tests/n8n-code.test.ts runs them against the backend's
 *    signing library), instead of hiding inside JSON strings.
 *  - Output is deterministic (stable ids), so diffs are reviewable.
 *  - CI runs `npm run n8n:check` to fail if the JSON drifts from the source.
 * You can still edit in the n8n UI and export; then port the change here.
 *
 *   npm run n8n:build     # regenerate n8n/workflows/*.json
 *   npm run n8n:check     # verify they are up to date
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const CODE = join(ROOT, "src", "code");
const OUT = join(ROOT, "workflows");

export const WORKFLOW_IDS = {
  notify: "LendLoopNotify01",
  overdue: "LendLoopOverdue1",
  dueSoon: "LendLoopDueSoon01",
  errors: "LendLoopErrors01",
} as const;

export const CREDENTIALS = {
  smtp: { id: "LendLoopSmtpCred", name: "LendLoop SMTP" },
  webhookToken: { id: "LendLoopHookAuth", name: "LendLoop webhook token" },
} as const;

const SIGNING = readFileSync(join(CODE, "_signing.js"), "utf8");

function code(file: string, opts: { signing?: boolean } = {}) {
  const src = readFileSync(join(CODE, file), "utf8");
  return opts.signing ? `${SIGNING}\n${src}` : src;
}

function uuid(seed: string) {
  const h = createHash("sha256").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type N8nNode = {
  id: string;
  name: string;
  type: string;
  typeVersion: number;
  position: [number, number];
  parameters: Record<string, unknown>;
  [extra: string]: unknown;
};

class Workflow {
  nodes: N8nNode[] = [];
  connections: Record<string, { main: { node: string; type: "main"; index: number }[][] }> = {};
  constructor(
    readonly id: string,
    readonly name: string,
    readonly settings: Record<string, unknown>,
  ) {}

  add(name: string, type: string, typeVersion: number, position: [number, number], parameters: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    this.nodes.push({ id: uuid(`${this.id}:${name}`), name, type, typeVersion, position, parameters, ...extra });
    return name;
  }

  connect(from: string, to: string, output = 0) {
    const entry = (this.connections[from] ??= { main: [] });
    while (entry.main.length <= output) entry.main.push([]);
    entry.main[output].push({ node: to, type: "main", index: 0 });
  }

  note(name: string, position: [number, number], content: string, size: [number, number], color = 7) {
    this.add(name, "n8n-nodes-base.stickyNote", 1, position, { content, width: size[0], height: size[1], color });
  }

  toJSON() {
    const body = {
      id: this.id,
      name: this.name,
      active: false,
      isArchived: false,
      nodes: this.nodes,
      connections: this.connections,
      settings: this.settings,
      pinData: {},
      meta: { templateCredsSetupCompleted: true },
      tags: [],
    };
    return { ...body, versionId: uuid(JSON.stringify(body)) };
  }
}

// ---------------------------------------------------------------------------
// Shared node builders
// ---------------------------------------------------------------------------

const RETRY = { retryOnFail: true, maxTries: 4, waitBetweenTries: 3000 };

function codeNode(wf: Workflow, name: string, position: [number, number], jsCode: string, mode: "all" | "each" = "all") {
  return wf.add(name, "n8n-nodes-base.code", 2, position, {
    ...(mode === "each" ? { mode: "runOnceForEachItem" } : {}),
    jsCode,
  });
}

function signedWebhook(wf: Workflow, name: string, position: [number, number], path: string) {
  return wf.add(
    name,
    "n8n-nodes-base.webhook",
    2.1,
    position,
    {
      httpMethod: "POST",
      path,
      authentication: "headerAuth",
      responseMode: "responseNode",
      options: { rawBody: true },
    },
    {
      webhookId: uuid(`${wf.id}:webhook:${path}`),
      credentials: { httpHeaderAuth: CREDENTIALS.webhookToken },
    },
  );
}

function ifTrue(wf: Workflow, name: string, position: [number, number], leftValue: string) {
  return wf.add(name, "n8n-nodes-base.if", 2.2, position, {
    conditions: {
      options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
      conditions: [
        {
          id: uuid(`${wf.id}:${name}:cond`),
          leftValue,
          rightValue: "",
          operator: { type: "boolean", operation: "true", singleValue: true },
        },
      ],
      combinator: "and",
    },
    looseTypeValidation: true,
    options: {},
  });
}

function respond(wf: Workflow, name: string, position: [number, number], code: number, body: string) {
  return wf.add(name, "n8n-nodes-base.respondToWebhook", 1.4, position, {
    respondWith: "json",
    responseBody: body,
    options: { responseCode: code },
  });
}

/** POST a pre-signed body ({ body, signature } on the item) to Convex. */
function postToConvex(wf: Workflow, name: string, position: [number, number], path: string, extra: Record<string, unknown> = {}) {
  return wf.add(
    name,
    "n8n-nodes-base.httpRequest",
    4.2,
    position,
    {
      method: "POST",
      url: `={{ $env.LENDLOOP_CONVEX_SITE_URL }}${path}`,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "x-lendloop-signature", value: "={{ $json.signature }}" }] },
      sendBody: true,
      contentType: "raw",
      rawContentType: "application/json",
      body: "={{ $json.body }}",
      options: { timeout: 10000 },
    },
    { ...RETRY, ...extra },
  );
}

function sendEmail(wf: Workflow, name: string, position: [number, number], extra: Record<string, unknown> = {}) {
  return wf.add(
    name,
    "n8n-nodes-base.emailSend",
    2.1,
    position,
    {
      fromEmail: "={{ $env.LENDLOOP_MAIL_FROM || 'LendLoop <no-reply@lendloop.local>' }}",
      toEmail: "={{ $json.to }}",
      subject: "={{ $json.subject }}",
      emailFormat: "both",
      text: "={{ $json.text }}",
      html: "={{ $json.html }}",
      options: { appendAttribution: false },
    },
    { credentials: { smtp: CREDENTIALS.smtp }, ...RETRY, ...extra },
  );
}

// Executions of successful runs contain recipient emails; don't keep them.
// Failed runs are kept (for debugging) and pruned by EXECUTIONS_DATA_MAX_AGE.
const PRIVACY_SETTINGS = {
  executionOrder: "v1",
  saveDataSuccessExecution: "none",
  saveDataErrorExecution: "all",
  saveManualExecutions: true,
  saveExecutionProgress: false,
  executionTimeout: 300,
  callerPolicy: "workflowsFromSameOwner",
  errorWorkflow: WORKFLOW_IDS.errors,
};

// ---------------------------------------------------------------------------
// 1. Loan event notifications
// ---------------------------------------------------------------------------

function notifyWorkflow() {
  const wf = new Workflow(WORKFLOW_IDS.notify, "LendLoop · Loan event notifications", PRIVACY_SETTINGS);
  wf.note(
    "About",
    [-80, -320],
    [
      "## Loan event notifications",
      "Convex outbox → **signed webhook** → notify the one person who needs to know → **receipt** back to Convex.",
      "",
      "1. Webhook rejects requests without the bearer token (n8n credential).",
      "2. *Verify signature* checks HMAC over the raw body, audience `n8n:loan-events`, ±5 min clock skew, key id rotation.",
      "3. Accept (202) fast, then dedupe on `eventId` across executions — Convex retries are safe.",
      "4. Email via SMTP credential (Mailpit locally), or a mock notification when no address is on file.",
      "5. Signed receipt → `/integrations/n8n/receipts` so the app can show *“Notified 2m ago”*.",
      "",
      "Failures → **LendLoop · Error handler**. Successful executions are not stored (they contain emails).",
    ].join("\n"),
    [520, 300],
    5,
  );
  const hook = signedWebhook(wf, "Loan event webhook", [0, 0], "lendloop-loan-events");
  const verify = codeNode(wf, "Verify signature", [220, 0], code("notify/verify-event.js", { signing: true }));
  const valid = ifTrue(wf, "Signature valid?", [440, 0], "={{ $json.valid }}");
  const accept = respond(wf, "Accept (202)", [660, -100], 202, '={{ { "accepted": true, "eventId": $json.eventId } }}');
  const reject = respond(wf, "Reject (401)", [660, 120], 401, '={"error":"invalid_signature"}');
  const dedupe = wf.add("Drop redelivered events", "n8n-nodes-base.removeDuplicates", 2, [880, -100], {
    operation: "removeItemsSeenInPreviousExecutions",
    dedupeValue: "={{ $json.eventId }}",
    options: { scope: "workflow", historySize: 10000 },
  });
  const compose = codeNode(wf, "Compose notification", [1100, -100], code("notify/compose.js"), "each");
  const hasEmail = ifTrue(wf, "Has email address?", [1320, -100], "={{ $json.channel === 'email' }}");
  const email = sendEmail(wf, "Send email", [1540, -200]);
  const log = codeNode(wf, "Log mock notification", [1540, 0], code("notify/log-mock.js"), "each");
  const signReceipt = codeNode(wf, "Sign receipt", [1760, -100], code("notify/sign-receipt.js", { signing: true }), "each");
  const receipt = postToConvex(wf, "Confirm delivery to Convex", [1980, -100], "/integrations/n8n/receipts");

  wf.connect(hook, verify);
  wf.connect(verify, valid);
  wf.connect(valid, accept, 0);
  wf.connect(valid, reject, 1);
  wf.connect(accept, dedupe);
  wf.connect(dedupe, compose);
  wf.connect(compose, hasEmail);
  wf.connect(hasEmail, email, 0);
  wf.connect(hasEmail, log, 1);
  wf.connect(email, signReceipt);
  wf.connect(log, signReceipt);
  wf.connect(signReceipt, receipt);
  return wf;
}

// ---------------------------------------------------------------------------
// 2. Overdue reminders (daily + on demand)
// ---------------------------------------------------------------------------

function overdueWorkflow() {
  const wf = new Workflow(WORKFLOW_IDS.overdue, "LendLoop · Overdue reminders (daily)", PRIVACY_SETTINGS);
  wf.note(
    "About",
    [-80, -420],
    [
      "## Overdue reminders",
      "Daily at 09:00 (missed runs are **coalesced** and run when n8n comes back), or on demand from the LendLoop admin control room.",
      "",
      "1. **Claim**: Convex *leases* today's overdue reminders to this execution — concurrent runs can't double-send.",
      "2. Per reminder: dedupe (`key#attempt`) → email → signed write-back (`sent` / `failed`). Idempotent on `reminder:<loan>:<date>`.",
      "3. **Always** post a run summary — Convex uses it as a dead-man's switch and alerts if a day is missed.",
      "4. Any failed reminder fails the execution → error workflow → alert in the app.",
    ].join("\n"),
    [560, 260],
    5,
  );
  const schedule = wf.add("Every day at 09:00", "n8n-nodes-base.scheduleTrigger", 1.4, [0, 0], {
    rule: { interval: [{ field: "cronExpression", expression: "0 9 * * *" }] },
    // If n8n was down at 09:00, run the missed execution when it comes back.
    misfirePolicy: "coalesce",
  });
  const runHook = signedWebhook(wf, "Run-now webhook", [0, 220], "lendloop-overdue-run");
  const verifyRun = codeNode(wf, "Verify run request", [220, 220], code("overdue/verify-run-request.js", { signing: true }));
  const runValid = ifTrue(wf, "Run request valid?", [440, 220], "={{ $json.valid }}");
  const runAccepted = respond(wf, "Run accepted (202)", [660, 160], 202, '={"accepted":true}');
  const runRejected = respond(wf, "Run rejected (401)", [660, 320], 401, '={"error":"invalid_signature"}');

  const signClaim = codeNode(wf, "Sign claim", [880, 0], code("overdue/sign-claim.js", { signing: true }));
  const claim = postToConvex(wf, "Claim overdue loans", [1100, 0], "/integrations/n8n/overdue/claim");
  const fanOut = codeNode(wf, "One item per reminder", [1320, -120], code("overdue/fan-out.js"));
  const dedupe = wf.add("Skip already-processed", "n8n-nodes-base.removeDuplicates", 2, [1540, -120], {
    operation: "removeItemsSeenInPreviousExecutions",
    dedupeValue: "={{ $json.dedupeKey }}",
    options: { scope: "workflow", historySize: 10000 },
  });
  const compose = codeNode(wf, "Compose reminder", [1760, -120], code("overdue/compose-reminder.js"), "each");
  const hasEmail = ifTrue(wf, "Borrower has email?", [1980, -120], "={{ $json.channel === 'email' }}");
  const email = sendEmail(wf, "Email reminder", [2200, -220], { onError: "continueErrorOutput" });
  const log = codeNode(wf, "Log mock reminder", [2200, -20], code("overdue/log-mock.js"), "each");
  const sent = codeNode(wf, "Mark sent", [2420, -260], code("overdue/mark-sent.js"), "each");
  const failed = codeNode(wf, "Mark failed", [2420, -140], code("overdue/mark-failed.js"), "each");
  const signWb = codeNode(wf, "Sign write-back", [2640, -120], code("overdue/sign-writeback.js", { signing: true }), "each");
  const writeBack = postToConvex(wf, "Write reminder status", [2860, -120], "/integrations/n8n/reminders");

  // Lower branch: executionOrder v1 runs it after the upper branch completes.
  const summarize = codeNode(wf, "Summarize run", [1320, 160], code("overdue/summarize-run.js", { signing: true }));
  const postRun = postToConvex(wf, "Report run to Convex", [1540, 160], "/integrations/n8n/runs");
  const failIfErrors = codeNode(wf, "Fail if any reminder failed", [1760, 160], code("overdue/fail-if-errors.js"));

  wf.connect(schedule, signClaim);
  wf.connect(runHook, verifyRun);
  wf.connect(verifyRun, runValid);
  wf.connect(runValid, runAccepted, 0);
  wf.connect(runValid, runRejected, 1);
  wf.connect(runAccepted, signClaim);
  wf.connect(signClaim, claim);
  wf.connect(claim, fanOut);
  wf.connect(claim, summarize);
  wf.connect(fanOut, dedupe);
  wf.connect(dedupe, compose);
  wf.connect(compose, hasEmail);
  wf.connect(hasEmail, email, 0);
  wf.connect(hasEmail, log, 1);
  wf.connect(email, sent, 0);
  wf.connect(email, failed, 1);
  wf.connect(log, sent);
  wf.connect(sent, signWb);
  wf.connect(failed, signWb);
  wf.connect(signWb, writeBack);
  wf.connect(summarize, postRun);
  wf.connect(postRun, failIfErrors);
  return wf;
}

// ---------------------------------------------------------------------------
// 3. Due-tomorrow heads-up (daily)
// ---------------------------------------------------------------------------

function dueSoonWorkflow() {
  const wf = new Workflow(WORKFLOW_IDS.dueSoon, "LendLoop · Due-tomorrow heads-up (daily)", PRIVACY_SETTINGS);
  wf.note(
    "About",
    [-80, -300],
    [
      "## Due-tomorrow heads-up",
      "Daily at 09:05 (missed runs are **coalesced**). Same pull → lease → write-back design as the overdue workflow.",
      "",
      "1. **Claim**: Convex leases tomorrow's heads-ups to this execution. Borrowers who opted out (Settings → Emails) are filtered out *in Convex*, so n8n never sees their address.",
      "2. Per loan: dedupe (`key#attempt`) → email → signed write-back (`sent` / `failed`), idempotent on `duesoon:<loan>:<date>`.",
      "3. **Always** post a run summary; any failed email fails the execution → error workflow → alert in the app.",
    ].join("\n"),
    [560, 260],
    5,
  );
  const schedule = wf.add("Every day at 09:05", "n8n-nodes-base.scheduleTrigger", 1.4, [0, 0], {
    rule: { interval: [{ field: "cronExpression", expression: "5 9 * * *" }] },
    // If n8n was down at 09:05, run the missed execution when it comes back.
    misfirePolicy: "coalesce",
  });
  const signClaim = codeNode(wf, "Sign claim", [220, 0], code("duesoon/sign-claim.js", { signing: true }));
  const claim = postToConvex(wf, "Claim due-soon loans", [440, 0], "/integrations/n8n/due-soon/claim");
  const fanOut = codeNode(wf, "One item per reminder", [660, -120], code("overdue/fan-out.js"));
  const dedupe = wf.add("Skip already-processed", "n8n-nodes-base.removeDuplicates", 2, [880, -120], {
    operation: "removeItemsSeenInPreviousExecutions",
    dedupeValue: "={{ $json.dedupeKey }}",
    options: { scope: "workflow", historySize: 10000 },
  });
  const compose = codeNode(wf, "Compose reminder", [1100, -120], code("duesoon/compose-reminder.js"), "each");
  const hasEmail = ifTrue(wf, "Borrower has email?", [1320, -120], "={{ $json.channel === 'email' }}");
  const email = sendEmail(wf, "Email heads-up", [1540, -220], { onError: "continueErrorOutput" });
  const log = codeNode(wf, "Log mock reminder", [1540, -20], code("duesoon/log-mock.js"), "each");
  const sent = codeNode(wf, "Mark sent", [1760, -260], code("overdue/mark-sent.js"), "each");
  const failed = codeNode(wf, "Mark failed", [1760, -140], code("overdue/mark-failed.js"), "each");
  const signWb = codeNode(wf, "Sign write-back", [1980, -120], code("overdue/sign-writeback.js", { signing: true }), "each");
  const writeBack = postToConvex(wf, "Write reminder status", [2200, -120], "/integrations/n8n/reminders");

  // Lower branch: executionOrder v1 runs it after the upper branch completes.
  const summarize = codeNode(wf, "Summarize run", [660, 160], code("duesoon/summarize-run.js", { signing: true }));
  const postRun = postToConvex(wf, "Report run to Convex", [880, 160], "/integrations/n8n/runs");
  const failIfErrors = codeNode(wf, "Fail if any reminder failed", [1100, 160], code("duesoon/fail-if-errors.js"));

  wf.connect(schedule, signClaim);
  wf.connect(signClaim, claim);
  wf.connect(claim, fanOut);
  wf.connect(claim, summarize);
  wf.connect(fanOut, dedupe);
  wf.connect(dedupe, compose);
  wf.connect(compose, hasEmail);
  wf.connect(hasEmail, email, 0);
  wf.connect(hasEmail, log, 1);
  wf.connect(email, sent, 0);
  wf.connect(email, failed, 1);
  wf.connect(log, sent);
  wf.connect(sent, signWb);
  wf.connect(failed, signWb);
  wf.connect(signWb, writeBack);
  wf.connect(summarize, postRun);
  wf.connect(postRun, failIfErrors);
  return wf;
}

// ---------------------------------------------------------------------------
// 4. Error handler
// ---------------------------------------------------------------------------

function errorWorkflow() {
  const wf = new Workflow(WORKFLOW_IDS.errors, "LendLoop · Error handler", {
    executionOrder: "v1",
    saveDataErrorExecution: "all",
    // Its input is the raw error payload, which can echo recipient emails.
    // The scrubbed report lives in Convex; don't keep a second, unscrubbed copy.
    saveDataSuccessExecution: "none",
    callerPolicy: "workflowsFromSameOwner",
  });
  wf.note(
    "About",
    [-80, -300],
    [
      "## Error handler",
      "Set as the *error workflow* of every LendLoop workflow. Nothing fails silently:",
      "",
      "- Redacted, signed report → Convex → **alert in the admin control room**.",
      "- The failed execution itself is kept in n8n (7-day retention) for debugging.",
      "- Optional chat alert if `LENDLOOP_ALERT_WEBHOOK_URL` (Slack/Discord) is set.",
      "",
      "If n8n itself is down this can't run — Convex's dead-man's switch covers that case.",
    ].join("\n"),
    [480, 240],
    3,
  );
  const trigger = wf.add("On workflow error", "n8n-nodes-base.errorTrigger", 1, [0, 0], {});
  const build = codeNode(wf, "Build redacted report", [220, 0], code("errors/build-report.js", { signing: true }));
  const report = postToConvex(wf, "Report to Convex", [440, -100], "/integrations/n8n/failures", {
    maxTries: 5,
    waitBetweenTries: 5000,
    onError: "continueRegularOutput",
  });
  const hasChat = ifTrue(wf, "Chat alert configured?", [440, 120], "={{ !!$env.LENDLOOP_ALERT_WEBHOOK_URL }}");
  const chat = wf.add(
    "Post chat alert",
    "n8n-nodes-base.httpRequest",
    4.2,
    [660, 60],
    {
      method: "POST",
      url: "={{ $env.LENDLOOP_ALERT_WEBHOOK_URL }}",
      sendBody: true,
      specifyBody: "json",
      jsonBody: "={{ JSON.stringify({ text: $('Build redacted report').item.json.alertText, content: $('Build redacted report').item.json.alertText }) }}",
      options: { timeout: 10000 },
    },
    { ...RETRY, onError: "continueRegularOutput" },
  );
  wf.connect(trigger, build);
  wf.connect(build, report);
  wf.connect(build, hasChat);
  wf.connect(hasChat, chat, 0);
  return wf;
}

// ---------------------------------------------------------------------------

const FILES: Record<string, () => Workflow> = {
  "loan-event-notifications.json": notifyWorkflow,
  "overdue-reminders.json": overdueWorkflow,
  "due-soon-reminders.json": dueSoonWorkflow,
  "error-handler.json": errorWorkflow,
};

export function buildAll(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(FILES).map(([file, make]) => [file, `${JSON.stringify(make().toJSON(), null, 2)}\n`]),
  );
}

if (require.main === module) {
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const [file, content] of Object.entries(buildAll())) {
    const path = join(OUT, file);
    if (check) {
      let current = "";
      try {
        current = readFileSync(path, "utf8");
      } catch {}
      if (current !== content) {
        console.error(`✖ ${file} is out of date — run \`npm run n8n:build\``);
        stale++;
      } else {
        console.log(`✔ ${file}`);
      }
    } else {
      writeFileSync(path, content);
      console.log(`wrote n8n/workflows/${file}`);
    }
  }
  if (stale) process.exit(1);
}
