/**
 * Act as n8n against the Convex HTTP endpoints — handy for verifying the
 * integration without running n8n, and for showing what each security check
 * does. Uses the exact signing code the backend verifies with.
 *
 *   npx tsx scripts/n8n-sim.ts claim
 *   npx tsx scripts/n8n-sim.ts settle <idempotencyKey> sent|failed
 *   npx tsx scripts/n8n-sim.ts attack        # tampered / stale / replayed / wrong-audience
 *
 * Env: CONVEX_SITE_URL (default http://127.0.0.1:3211),
 *      N8N_CALLBACK_SIGNING_KEYS (same value as the Convex deployment; read
 *      from n8n/.env, which `npm run setup` writes, when not set).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIENCES, parseKeyring, SIGNATURE_HEADER, signRequest } from "../convex/lib/signing";

const site = (process.env.CONVEX_SITE_URL ?? "http://127.0.0.1:3211").replace(/\/$/, "");
const envFile = join(__dirname, "..", "n8n", ".env");
const fromSetup = () => (existsSync(envFile) ? readFileSync(envFile, "utf8").match(/^LENDLOOP_CALLBACK_SIGNING_KEYS=(.+)$/m)?.[1].trim() : undefined);
const keyring = parseKeyring(process.env.N8N_CALLBACK_SIGNING_KEYS ?? fromSetup());

async function post(path: string, audience: string, payload: unknown, opts: { nowMs?: number; tamper?: boolean } = {}) {
  const body = JSON.stringify(payload);
  const signature = signRequest({ keyring, audience, body, nowMs: opts.nowMs });
  const sent = opts.tamper ? body.replace(/"sent"|"failed"|"runId":"/, (m) => (m === '"sent"' ? '"failed"' : m === '"failed"' ? '"sent"' : '"runId":"x')) : body;
  const res = await fetch(`${site}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signature },
    body: sent,
  });
  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}

const [cmd, ...rest] = process.argv.slice(2);

async function main() {
  switch (cmd) {
    case "claim": {
      const r = await post("/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: rest[0] ?? `sim-${Date.now()}` });
      console.log(JSON.stringify(r, null, 2));
      break;
    }
    case "settle": {
      const [key, status = "sent"] = rest;
      const r = await post("/integrations/n8n/reminders", AUDIENCES.convexReminders, {
        idempotencyKey: key,
        status,
        channel: "simulator",
        executionId: "sim",
      });
      console.log(JSON.stringify(r, null, 2));
      break;
    }
    case "attack": {
      const runId = `attack-${Date.now()}`;
      const checks: [string, Promise<{ status: number; json: unknown }>][] = [
        ["valid request", post("/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId })],
        ["body tampered after signing", post("/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId }, { tamper: true })],
        ["timestamp 10 minutes old", post("/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId }, { nowMs: Date.now() - 600_000 })],
        ["signed for a different endpoint", post("/integrations/n8n/overdue/claim", AUDIENCES.convexReminders, { runId })],
      ];
      for (const [label, p] of checks) {
        const r = await p;
        console.log(`${r.status === 200 ? "✔ accepted" : "✖ rejected"}  ${String(r.status).padEnd(4)} ${label}`);
      }
      const unsigned = await fetch(`${site}/integrations/n8n/overdue/claim`, { method: "POST", body: JSON.stringify({ runId }) });
      console.log(`${unsigned.status === 200 ? "✔ accepted" : "✖ rejected"}  ${String(unsigned.status).padEnd(4)} no signature at all`);
      break;
    }
    default:
      console.log("usage: n8n-sim.ts claim [runId] | settle <key> [sent|failed] | attack");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
