/**
 * Where n8n lives and how we authenticate to it.
 *
 * Two independent layers protect every call into n8n:
 *  1. A bearer token checked by the n8n Webhook node itself (stored as an n8n
 *     *credential*), so junk traffic is rejected before an execution exists.
 *  2. The HMAC signature (lib/signing.ts), verified in the workflow's first
 *     Code node, which also gives integrity, audience binding and replay limits.
 */
export const N8N_PATHS = {
  loanEvents: "/webhook/lendloop-loan-events",
  overdueRun: "/webhook/lendloop-overdue-run",
} as const;

export function n8nUrl(path: string): string | null {
  const base = process.env.N8N_BASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}${path}`;
}

export function n8nAuthHeaders(): Record<string, string> {
  const token = process.env.N8N_WEBHOOK_TOKEN;
  return token ? { authorization: `Bearer ${token}` } : {};
}
