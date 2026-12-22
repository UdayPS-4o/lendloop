import { httpRouter } from "convex/server";
import { z } from "zod";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { type Audience, AUDIENCES, parseKeyring, SIGNATURE_HEADER, verifyRequest } from "./lib/signing";

/**
 * Inbound HTTP surface for n8n. Every route:
 *  1. caps the body size,
 *  2. verifies the HMAC signature (timestamp + per-route audience + key id)
 *     over the *raw* body before parsing anything,
 *  3. validates the JSON strictly (unknown fields are rejected),
 *  4. delegates to an idempotent internal mutation.
 * Failures return a generic error; the specific reason is recorded as a
 * bucketed security event visible in the admin control room.
 */

const MAX_BODY_BYTES = 64 * 1024;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function readVerified(
  ctx: ActionCtx,
  request: Request,
  audience: Audience,
): Promise<{ ok: true; body: string } | { ok: false; response: Response }> {
  const endpoint = new URL(request.url).pathname;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return { ok: false, response: json(413, { error: "payload_too_large" }) };
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) return { ok: false, response: json(413, { error: "payload_too_large" }) };

  let keyring;
  try {
    keyring = parseKeyring(process.env.N8N_CALLBACK_SIGNING_KEYS);
  } catch (e) {
    console.error(`[http] ${endpoint}: signing keyring misconfigured: ${(e as Error).message}`);
    return { ok: false, response: json(503, { error: "integration_not_configured" }) };
  }
  const result = verifyRequest({ header: request.headers.get(SIGNATURE_HEADER), keyring, audience, body });
  if (!result.ok) {
    await ctx.runMutation(internal.integrations.recordSecurityEvent, { kind: result.reason, endpoint });
    console.warn(`[http] ${endpoint}: rejected request (${result.reason})`);
    return { ok: false, response: json(401, { error: "invalid_signature" }) };
  }
  return { ok: true, body };
}

function signedRoute<S extends z.ZodType>(
  audience: Audience,
  schema: S,
  handle: (ctx: ActionCtx, input: z.infer<S>) => Promise<{ httpStatus: number; body: unknown }>,
) {
  return httpAction(async (ctx, request) => {
    const verified = await readVerified(ctx, request, audience);
    if (!verified.ok) return verified.response;
    let raw: unknown;
    try {
      raw = JSON.parse(verified.body);
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return json(400, {
        error: "invalid_body",
        issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 5),
      });
    }
    const result = await handle(ctx, parsed.data);
    return json(result.httpStatus, result.body);
  });
}

const executionId = z.string().min(1).max(64);
const shortText = (max: number) => z.string().max(max);

const http = httpRouter();

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => json(200, { ok: true, service: "lendloop-convex" })),
});

http.route({
  path: "/integrations/n8n/overdue/claim",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexOverdueClaim,
    z.strictObject({ runId: executionId }),
    async (ctx, input) => ({
      httpStatus: 200,
      body: await ctx.runMutation(internal.integrations.claimOverdue, input),
    }),
  ),
});

http.route({
  path: "/integrations/n8n/due-soon/claim",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexDueSoonClaim,
    z.strictObject({ runId: executionId }),
    async (ctx, input) => ({
      httpStatus: 200,
      body: await ctx.runMutation(internal.integrations.claimDueSoon, input),
    }),
  ),
});

http.route({
  path: "/integrations/n8n/reminders",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexReminders,
    z.strictObject({
      idempotencyKey: z.string().regex(/^(reminder|duesoon):[a-z0-9]+:\d{4}-\d{2}-\d{2}$/),
      status: z.enum(["sent", "failed"]),
      channel: shortText(40).optional(),
      executionId: executionId.optional(),
      error: shortText(1000).optional(),
    }),
    (ctx, input) => ctx.runMutation(internal.integrations.settleReminder, input),
  ),
});

http.route({
  path: "/integrations/n8n/receipts",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexReceipts,
    z.strictObject({
      eventId: z.uuid(),
      channel: shortText(40),
      executionId: executionId.optional(),
    }),
    (ctx, input) => ctx.runMutation(internal.integrations.recordReceipt, input),
  ),
});

http.route({
  path: "/integrations/n8n/failures",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexFailures,
    z.strictObject({
      executionId,
      workflow: shortText(200),
      node: shortText(200).optional(),
      message: shortText(5000),
      mode: shortText(40).optional(),
    }),
    (ctx, input) => ctx.runMutation(internal.integrations.recordFailure, input),
  ),
});

http.route({
  path: "/integrations/n8n/runs",
  method: "POST",
  handler: signedRoute(
    AUDIENCES.convexRuns,
    z.strictObject({
      executionId,
      workflow: z.enum(["overdue-reminders", "due-soon-reminders"]),
      startedAt: z.number().int().positive(),
      finishedAt: z.number().int().positive(),
      claimed: z.number().int().min(0),
      sent: z.number().int().min(0),
      failed: z.number().int().min(0),
    }),
    (ctx, input) => ctx.runMutation(internal.integrations.recordRun, input),
  ),
});

export default http;
