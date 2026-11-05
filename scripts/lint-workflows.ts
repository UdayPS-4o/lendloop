/**
 * Static checks on the exported n8n workflows (n8n/workflows/*.json).
 * Runs in CI so a workflow edited in the n8n UI and re-exported can't quietly
 * drop a security or reliability property.
 *
 *   npm run n8n:lint
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Node = {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  credentials?: Record<string, { id: string; name: string }>;
  retryOnFail?: boolean;
  maxTries?: number;
};
type Workflow = {
  id: string;
  name: string;
  nodes: Node[];
  connections: Record<string, { main: { node: string }[][] }>;
  settings: Record<string, unknown>;
};

const DIR = process.argv[2] ?? join(__dirname, "..", "n8n", "workflows");
const ERROR_WORKFLOW_ID = "LendLoopErrors01";
const KNOWN_CREDENTIALS = new Set(["LendLoopSmtpCred", "LendLoopHookAuth"]);

// Anything that looks like a literal secret. Expressions ({{ ... }}) and $env
// references are fine; literal tokens, keys and passwords are not.
const SECRET_PATTERNS: [string, RegExp][] = [
  ["hex secret", /\b[a-f0-9]{40,}\b/i],
  ["bearer token", /Bearer\s+(?!\{\{)[A-Za-z0-9._~+/-]{16,}/],
  ["keyring literal", /\b[A-Za-z0-9_-]{1,32}:[A-Za-z0-9+/=_-]{32,}\b/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["slack/discord webhook", /hooks\.slack\.com\/services\/|discord(app)?\.com\/api\/webhooks\//],
];

const problems: string[] = [];
const fail = (wf: string, msg: string) => problems.push(`${wf}: ${msg}`);

function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  }
  return [];
}

const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
if (files.length === 0) problems.push("no workflows found — run `npm run n8n:build`");

for (const file of files) {
  const wf = JSON.parse(readFileSync(join(DIR, file), "utf8")) as Workflow;
  const label = `${file} (${wf.name})`;
  const names = new Set(wf.nodes.map((n) => n.name));

  // 1. No literal secrets anywhere (code, parameters, sticky notes).
  for (const [path, s] of strings(wf)) {
    if (path.endsWith(".id") || path === "id" || path.endsWith("webhookId") || path === "versionId") continue;
    for (const [what, re] of SECRET_PATTERNS) {
      if (re.test(s)) fail(label, `possible ${what} at ${path}`);
    }
  }

  // 2. Failures go somewhere, successful executions (which hold emails) aren't stored.
  const isErrorWorkflow = wf.id === ERROR_WORKFLOW_ID;
  if (!isErrorWorkflow && wf.settings.errorWorkflow !== ERROR_WORKFLOW_ID) {
    fail(label, `settings.errorWorkflow must be ${ERROR_WORKFLOW_ID}`);
  }
  if (wf.settings.saveDataSuccessExecution !== "none") {
    fail(label, "settings.saveDataSuccessExecution must be \"none\" (executions contain personal data)");
  }

  for (const node of wf.nodes) {
    const where = `${label} › "${node.name}"`;
    const p = node.parameters;

    // 3. Credentials only by reference, and only ones the bootstrap provisions.
    for (const cred of Object.values(node.credentials ?? {})) {
      if (!KNOWN_CREDENTIALS.has(cred.id)) problems.push(`${where}: unknown credential id ${cred.id}`);
    }

    // 4. Webhooks: bearer auth + raw body + manual response, then signature check.
    if (node.type === "n8n-nodes-base.webhook") {
      if (p.authentication !== "headerAuth") problems.push(`${where}: webhook must use headerAuth`);
      if ((p.options as Record<string, unknown>)?.rawBody !== true) problems.push(`${where}: webhook needs options.rawBody for HMAC verification`);
      if (p.responseMode !== "responseNode") problems.push(`${where}: respond only after verifying (responseMode=responseNode)`);
      const next = wf.connections[node.name]?.main?.[0]?.map((c) => c.node) ?? [];
      const nextCode = next.map((n) => wf.nodes.find((x) => x.name === n)).find((n) => n?.type === "n8n-nodes-base.code");
      const verifies = nextCode && /\bverify\(/.test(String(nextCode.parameters.jsCode));
      if (!verifies) problems.push(`${where}: first step after a webhook must verify the signature`);
    }

    // 5. Outbound HTTP: retries and a timeout; calls to Convex are signed.
    if (node.type === "n8n-nodes-base.httpRequest") {
      if (!node.retryOnFail || (node.maxTries ?? 0) < 3) problems.push(`${where}: HTTP nodes need retryOnFail with maxTries ≥ 3`);
      if (!(p.options as Record<string, unknown>)?.timeout) problems.push(`${where}: HTTP nodes need an explicit timeout`);
      if (String(p.url).includes("LENDLOOP_CONVEX_SITE_URL")) {
        const headers = ((p.headerParameters as { parameters?: { name: string }[] })?.parameters ?? []).map((h) => h.name.toLowerCase());
        if (!headers.includes("x-lendloop-signature")) problems.push(`${where}: calls to Convex must send x-lendloop-signature`);
      }
    }

    // 6. Email: retried; Code nodes never reach for the network or filesystem.
    if (node.type === "n8n-nodes-base.emailSend" && !node.retryOnFail) problems.push(`${where}: email nodes need retryOnFail`);
    if (node.type === "n8n-nodes-base.code") {
      const js = String(p.jsCode);
      const banned = js.match(/require\(\s*['"](?!crypto['"])[^'"]+['"]\s*\)/);
      if (banned) problems.push(`${where}: Code node requires ${banned[0]} (only crypto is allowed)`);
      if (/\bfetch\(|\$http|helpers\.httpRequest/.test(js)) problems.push(`${where}: Code nodes must not make HTTP calls; use an HTTP Request node`);
    }
  }

  // 7. Wiring sanity: every connection points at a node that exists.
  for (const [from, outs] of Object.entries(wf.connections)) {
    if (!names.has(from)) fail(label, `connection from missing node "${from}"`);
    for (const branch of outs.main ?? []) for (const c of branch ?? []) if (!names.has(c.node)) fail(label, `connection to missing node "${c.node}"`);
  }
}

if (problems.length) {
  console.error(`✗ ${problems.length} workflow problem(s):\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}
console.log(`✓ ${files.length} workflows pass: no literal secrets, signed + authenticated webhooks, retries, error workflow, private executions.`);
