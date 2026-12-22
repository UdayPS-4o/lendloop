/**
 * One-command wiring for the Convex ⇄ n8n integration.
 *
 *   npm run setup                 # first run: generate secrets, configure both sides
 *   npm run setup                 # again: idempotent, keeps existing secrets
 *   npm run setup -- --rotate     # rotate signing keys with zero downtime (see below)
 *   npm run setup -- --dry-run    # show what would change, secrets masked
 *   npm run setup -- --n8n-url=https://n8n.example.com   # Convex cloud → public n8n
 *   npm run setup -- --timezone=Europe/London            # the community's clock
 *   npm run setup -- --admin-email=you@example.com       # who becomes the first admin
 *
 * Production (see docs/DEPLOY.md): configures the Convex *production*
 * deployment and writes deploy/.env for the n8n server instead of n8n/.env.
 *
 *   npm run setup -- --prod \
 *     --app-url=https://tools.example.org \
 *     --n8n-url=https://n8n.example.org \
 *     --convex-site-url=https://<deployment>.convex.site \
 *     --timezone=Europe/London --admin-email=you@example.org
 *
 * Writes n8n/.env (git-ignored, mode 600) and sets the matching Convex
 * deployment env vars. Secrets are never printed and never written anywhere
 * else.
 *
 * Rotation, in three steps, with no window where a signature is rejected:
 *   1. --rotate          prepend a new key to both keyrings. Convex starts
 *                        *accepting* n8n's new key at once but keeps *signing*
 *                        events with the old one, because n8n doesn't know the
 *                        new key until it restarts.
 *   2. docker compose up -d n8n (recreates it with the new env; a plain
 *                        `restart` would keep the old keys), then
 *                        `npm run setup` again: n8n now accepts
 *                        both, so Convex switches to signing with the new key.
 *   3. --drop-old-keys   once in-flight requests have drained (minutes), then
 *                        `docker compose up -d n8n` once more.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : "true"] as const;
  }),
);
const dryRun = args.has("dry-run");
const prod = args.has("prod");
const N8N_ENV = prod ? join(ROOT, "deploy", ".env") : join(ROOT, "n8n", ".env");
const N8N_ENV_EXAMPLE = join(ROOT, "n8n", ".env.example");
const DEPLOY_ENV_EXAMPLE = join(ROOT, "deploy", ".env.example");
// The Convex CLI to call: the installed one, run with this same Node. Going through `npx` would fail on
// Windows, where it's a .cmd file that can't be spawned without a shell.
// Override for self-hosted setups, e.g. CONVEX_CLI="node node_modules/convex/bin/main.js --url ...".
const CONVEX_CLI = process.env.CONVEX_CLI?.split(" ") ?? [process.execPath, join(ROOT, "node_modules", "convex", "bin", "main.js")];
/** `convex env …` against the right deployment. */
const convexEnv = (...rest: string[]) => [...CONVEX_CLI.slice(1), "env", ...rest, ...(prod ? ["--prod"] : [])];

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url");
const newKid = () => `k${new Date().toISOString().slice(0, 10).replaceAll("-", "")}${randomBytes(2).toString("hex")}`;
const mask = (v: string) =>
  /^[A-Za-z0-9_-]+:/.test(v)
    ? `keys ${v.split(",").map((e) => e.split(":")[0]).join(", ")} (secrets hidden)`
    : `••••(${v.length} chars)`;

function readEnvFile(path: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out.set(m[1], m[2]);
  }
  return out;
}

function rotateKeyring(current: string | undefined): string {
  const fresh = `${newKid()}:${secret()}`;
  if (!current) return fresh;
  const keys = current.split(",").filter(Boolean);
  if (args.has("drop-old-keys")) return keys[0];
  return [fresh, ...keys].slice(0, 3).join(","); // at most 3 live keys
}

// --- 1. Work out where things are ------------------------------------------
const local = readEnvFile(join(ROOT, ".env.local"));
const deployment = prod ? "production" : (local.get("CONVEX_DEPLOYMENT") ?? "");
const isLocalConvex = !prod && (/^(anonymous|local):/.test(deployment) || /127\.0\.0\.1|localhost/.test(local.get("NEXT_PUBLIC_CONVEX_URL") ?? ""));
if (!prod && !deployment && !local.get("NEXT_PUBLIC_CONVEX_URL")) {
  console.error("✗ No Convex deployment found in .env.local. Run `npx convex dev` once first, then re-run setup.");
  process.exit(1);
}
const httpsUrl = (name: string) => {
  const value = args.get(name)?.replace(/\/+$/, "");
  if (!value || !/^https:\/\/[^/\s]+$/.test(value)) {
    console.error(`✗ --prod needs --${name}=https://host (no path). See docs/DEPLOY.md.`);
    process.exit(1);
  }
  return value;
};
const convexSite = prod
  ? httpsUrl("convex-site-url")
  : isLocalConvex
    ? "http://host.docker.internal:3211" // n8n runs in Docker; the local backend is on the host
    : (local.get("NEXT_PUBLIC_CONVEX_SITE_URL") ?? local.get("NEXT_PUBLIC_CONVEX_URL")!.replace(".convex.cloud", ".convex.site"));
const n8nUrl = prod ? httpsUrl("n8n-url") : (args.get("n8n-url") ?? "http://127.0.0.1:5678");
if (!prod && !isLocalConvex && !args.has("n8n-url")) {
  console.warn("! Convex cloud can't reach n8n on your localhost. Expose n8n (e.g. a tunnel) and pass --n8n-url=https://…");
}
const appUrl = prod ? httpsUrl("app-url") : (args.get("app-url") ?? "http://localhost:3000");
if (prod && !args.get("timezone")) {
  console.error("✗ --prod needs --timezone=<IANA name>, e.g. Europe/London: it decides when tools are overdue.");
  process.exit(1);
}

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
const adminEmails = args.get("admin-email")?.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
if (adminEmails?.some((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) {
  console.error("✗ --admin-email must be an email address (comma-separate several).");
  process.exit(1);
}

// --- 2. Secrets: keep, generate or rotate ----------------------------------
const existing = readEnvFile(N8N_ENV);
const rotate = args.has("rotate") || args.has("drop-old-keys");
const previousEventsKeys = existing.get("LENDLOOP_EVENTS_SIGNING_KEYS");
// Step 1 of a rotation: Convex keeps signing events with the key n8n already knows.
const holdEventsKey = args.has("rotate") && !args.has("drop-old-keys") && !!previousEventsKeys;
const env = new Map(readEnvFile(N8N_ENV_EXAMPLE));
for (const [k, v] of existing) env.set(k, v);

const ensure = (key: string, make: () => string) => {
  if (!env.get(key)) env.set(key, make());
};
ensure("N8N_ENCRYPTION_KEY", () => secret(32)); // never rotated here: n8n needs it to decrypt credentials
ensure("LENDLOOP_WEBHOOK_TOKEN", () => secret(32));
for (const key of ["LENDLOOP_EVENTS_SIGNING_KEYS", "LENDLOOP_CALLBACK_SIGNING_KEYS"]) {
  env.set(key, rotate || !env.get(key) ? rotateKeyring(env.get(key) || undefined) : env.get(key)!);
}
env.set("LENDLOOP_CONVEX_SITE_URL", convexSite);
env.set("LENDLOOP_APP_URL", appUrl);
if (prod) {
  // The server's compose file reads these; see deploy/docker-compose.yml.
  for (const [k, v] of readEnvFile(DEPLOY_ENV_EXAMPLE)) if (!env.has(k)) env.set(k, v);
  env.set("N8N_DOMAIN", new URL(n8nUrl).host);
  ensure("POSTGRES_PASSWORD", () => secret(24));
  if (!env.get("ACME_EMAIL") && adminEmails?.[0]) env.set("ACME_EMAIL", adminEmails[0]);
  if (/@lendloop\.local>?$/.test(env.get("LENDLOOP_MAIL_FROM") ?? "")) env.set("LENDLOOP_MAIL_FROM", `LendLoop <no-reply@${new URL(appUrl).hostname}>`);
  // No Mailpit in production: SMTP must be filled in by hand.
  if (env.get("SMTP_HOST") === "mailpit") {
    env.set("SMTP_HOST", "");
    env.set("SMTP_PORT", "587");
    env.set("SMTP_SECURE", "false");
  }
}

// Timezone: --timezone, else what's already configured, else this machine's.
const requestedTz = args.get("timezone");
if (requestedTz && !isTimeZone(requestedTz)) {
  console.error(`✗ "${requestedTz}" isn't an IANA timezone. Try e.g. Europe/London, Asia/Kolkata, America/New_York.`);
  process.exit(1);
}
const configuredTz = existing.get("GENERIC_TIMEZONE");
const timeZone =
  requestedTz ??
  (configuredTz && configuredTz !== "Etc/UTC" ? configuredTz : Intl.DateTimeFormat().resolvedOptions().timeZone || "Etc/UTC");
env.set("GENERIC_TIMEZONE", timeZone);
env.set("TZ", timeZone);

// --- 3. Write n8n/.env (or deploy/.env) -------------------------------------
const template = readFileSync(N8N_ENV_EXAMPLE, "utf8") + (prod ? "\n" + readFileSync(DEPLOY_ENV_EXAMPLE, "utf8").replace(/^#[^\n]*\n(#[^\n]*\n)*\n?/, "") : "");
const rendered = template.replace(/^([A-Z0-9_]+)=.*$/gm, (_m, k: string) => `${k}=${env.get(k) ?? ""}`);
const header = "# Generated by `npm run setup`. Contains secrets — never commit (it's git-ignored).\n";
const body = header + rendered.replace(/^# n8n container environment[\s\S]*?\n\n/, "");

// --- 4. Convex side --------------------------------------------------------
const convexVars: [string, string][] = [
  ["N8N_BASE_URL", n8nUrl],
  ["N8N_WEBHOOK_TOKEN", env.get("LENDLOOP_WEBHOOK_TOKEN")!],
  ["N8N_EVENTS_SIGNING_KEYS", holdEventsKey ? previousEventsKeys! : env.get("LENDLOOP_EVENTS_SIGNING_KEYS")!],
  ["N8N_CALLBACK_SIGNING_KEYS", env.get("LENDLOOP_CALLBACK_SIGNING_KEYS")!],
  ["APP_URL", appUrl],
  ["LENDLOOP_TIMEZONE", timeZone],
  ...(adminEmails?.length ? ([["ADMIN_EMAILS", adminEmails.join(",")]] as [string, string][]) : []),
  // Convex posts its own alerts (e.g. "n8n has gone quiet") to the same chat, so they don't depend on n8n.
  ...(env.get("LENDLOOP_ALERT_WEBHOOK_URL") ? ([["ALERT_WEBHOOK_URL", env.get("LENDLOOP_ALERT_WEBHOOK_URL")!]] as [string, string][]) : []),
  ...(isLocalConvex ? ([["DEMO_MODE", "true"]] as [string, string][]) : []),
];
const SECRET_VARS = new Set(["N8N_WEBHOOK_TOKEN", "N8N_EVENTS_SIGNING_KEYS", "N8N_CALLBACK_SIGNING_KEYS", "ALERT_WEBHOOK_URL"]);

console.log(`Convex: ${isLocalConvex ? "local deployment" : deployment || "cloud"} · n8n reaches it at ${convexSite} · Convex reaches n8n at ${n8nUrl}`);
const envPath = prod ? "deploy/.env" : "n8n/.env";
if (dryRun) {
  console.log(`\n[dry run] ${envPath} would contain:`);
  for (const [k, v] of env) console.log(`  ${k}=${/KEY|TOKEN|PASSWORD|SECRET|WEBHOOK_URL/.test(k) && v ? mask(v) : v}`);
  console.log("\n[dry run] Convex env would be set:");
  for (const [k, v] of convexVars) console.log(`  ${k}=${SECRET_VARS.has(k) ? mask(v) : v}`);
  process.exit(0);
}

writeFileSync(N8N_ENV, body, { mode: 0o600 });
chmodSync(N8N_ENV, 0o600);
console.log(`✓ wrote ${envPath} (mode 600)${rotate ? " — signing keys rotated" : existing.size ? " — existing secrets kept" : ""}`);

for (const [name, value] of convexVars) {
  // The value goes in on stdin: never through a shell, never in the process list.
  const res = spawnSync(CONVEX_CLI[0], convexEnv("set", name), { cwd: ROOT, input: value, stdio: ["pipe", "ignore", "pipe"], encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`✗ couldn't set ${name} on Convex: ${(res.stderr || res.error?.message || "").trim().split("\n").pop()}`);
    process.exit(1);
  }
  console.log(`✓ Convex ${name} ${SECRET_VARS.has(name) ? "(secret)" : `= ${value}`}`);
}

const admins = spawnSync(CONVEX_CLI[0], convexEnv("get", "ADMIN_EMAILS"), { cwd: ROOT, encoding: "utf8" });
if (!admins.stdout?.trim()) {
  console.warn("! No admin configured. The first admin is whoever signs in with a verified email listed here:\n    npm run setup -- --admin-email=you@example.com");
}

const issuer = spawnSync(CONVEX_CLI[0], convexEnv("get", "CLERK_JWT_ISSUER_DOMAIN"), { cwd: ROOT, encoding: "utf8" });
if (!issuer.stdout?.trim()) {
  console.warn(`! CLERK_JWT_ISSUER_DOMAIN isn't set on Convex yet. Clerk Dashboard → Integrations → Convex → copy the Frontend API URL, then:\n    npx convex env set${prod ? " --prod" : ""} CLERK_JWT_ISSUER_DOMAIN https://<your-clerk-frontend-api>`);
}
if (prod) {
  const clerkSecret = spawnSync(CONVEX_CLI[0], convexEnv("get", "CLERK_SECRET_KEY"), { cwd: ROOT, encoding: "utf8" });
  if (!clerkSecret.stdout?.trim()) {
    console.warn("! CLERK_SECRET_KEY isn't set on Convex. Without it, deleting an account erases the data but leaves the Clerk sign-in behind:\n    npx convex env set --prod CLERK_SECRET_KEY   # asks for the sk_live_… key without echoing it, so it stays out of your shell history");
  }
  console.log(
    "\nNext (docs/DEPLOY.md, step 5):\n  1. Fill in SMTP_* and LENDLOOP_MAIL_FROM in deploy/.env\n  2. Copy the repo's deploy/ and n8n/ folders to the server, with deploy/.env (scp, mode 600)\n  3. On the server: cd deploy && docker compose up -d",
  );
  process.exit(0);
}

if (holdEventsKey) {
  console.log("\nRotation step 1 done. Convex accepts the new n8n key; it keeps signing events with the old key until n8n knows the new one.\nNext:\n  docker compose up -d n8n     # recreates n8n with the new keys (it still accepts the old). `restart` would NOT reload them.\n  npm run setup                # Convex switches to signing with the new key\n  npm run setup -- --drop-old-keys && docker compose up -d n8n   # a few minutes later");
} else {
  console.log(`\nNext:\n  docker compose up -d     # (re)creates n8n with the current env; it imports the workflows and credentials on start\n  npm run dev`);
}
