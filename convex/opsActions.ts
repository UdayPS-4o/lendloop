import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { audit } from "./lib/audit";
import { forbidden, unauthenticated } from "./lib/errors";
import { getViewer, isActiveMember } from "./lib/functions";
import { N8N_PATHS, n8nAuthHeaders, n8nUrl } from "./lib/n8n";
import { policy } from "./lib/policy";
import { AUDIENCES, parseKeyring, SIGNATURE_HEADER, signRequest } from "./lib/signing";

/**
 * Admin button: run the overdue-reminder workflow now instead of waiting for
 * its daily schedule. It triggers the *same* n8n workflow through a second,
 * signed webhook trigger, so the demo exercises the real production path.
 */

export const viewerForAction = internalQuery({
  args: {},
  handler: async (ctx) => {
    const user = await getViewer(ctx);
    return user && isActiveMember(user) ? { _id: user._id, role: user.role } : null;
  },
});

export const auditRunRequested = internalMutation({
  args: { userId: v.id("users"), status: v.number() },
  handler: async (ctx, { userId, status }) => {
    const user = await ctx.db.get(userId);
    await audit(ctx, {
      actor: user,
      action: "ops.reminders_run_requested",
      targetType: "workflow",
      targetId: "overdue-reminders",
      details: { status },
    });
  },
});

export const runRemindersNow = action({
  args: {},
  returns: v.object({ ok: v.boolean(), status: v.number(), message: v.string() }),
  handler: async (ctx) => {
    const viewer = await ctx.runQuery(internal.opsActions.viewerForAction, {});
    if (!viewer) throw unauthenticated();
    if (!policy.viewOperations({ id: viewer._id, role: viewer.role })) throw forbidden("Admins only.");

    const url = n8nUrl(N8N_PATHS.overdueRun);
    if (!url) return { ok: false, status: 0, message: "N8N_BASE_URL is not configured." };
    const body = JSON.stringify({ requestedAt: new Date().toISOString() });
    const signature = signRequest({
      keyring: parseKeyring(process.env.N8N_EVENTS_SIGNING_KEYS),
      audience: AUDIENCES.n8nOverdueRun,
      body,
    });
    let status = 0;
    let message: string;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...n8nAuthHeaders(), [SIGNATURE_HEADER]: signature },
        body,
      });
      status = res.status;
      message = res.ok ? "Reminder run started in n8n." : `n8n answered HTTP ${res.status}.`;
    } catch (e) {
      message = `Could not reach n8n: ${(e as Error).message}`;
    }
    await ctx.runMutation(internal.opsActions.auditRunRequested, { userId: viewer._id, status });
    return { ok: status >= 200 && status < 300, status, message };
  },
});
