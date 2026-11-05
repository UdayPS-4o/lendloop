import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { LIMITS, REPORT_REASON_LABELS } from "./lib/domain";
import { appError, conflict, invalid, notFound } from "./lib/errors";
import { adminMutation, adminQuery, authorize, isActiveMember, userMutation } from "./lib/functions";
import { publicName } from "./lib/people";
import { policy } from "./lib/policy";
import { enforceRateLimit } from "./lib/rateLimit";
import { vReportReason } from "./lib/validators";

/**
 * "Something's wrong" — members flag a listing or a neighbour; admins act.
 * Reports are private: the person reported never sees who reported them.
 * One open report per reporter per target, so a single person can't pile on.
 */

export const create = userMutation({
  args: {
    toolId: v.optional(v.id("tools")),
    userId: v.optional(v.id("users")),
    reason: vReportReason,
    note: v.optional(v.string()),
  },
  returns: v.id("reports"),
  handler: async (ctx, { toolId, userId, reason, note }) => {
    if (!!toolId === !!userId) throw invalid("Report either a listing or a neighbour.");
    let targetOwnerId: string;
    if (toolId) {
      const tool = await ctx.db.get(toolId);
      if (!tool || tool.status !== "active") throw notFound("Listing");
      targetOwnerId = tool.ownerId;
    } else {
      const user = await ctx.db.get(userId!);
      if (!user || !isActiveMember(user)) throw notFound("Neighbour");
      targetOwnerId = user._id;
    }
    if (!policy.report(ctx.actor, targetOwnerId)) throw invalid("You can't report yourself.");
    const text = note?.trim() || undefined;
    if (text && text.length > LIMITS.reportNote.max) throw invalid(`Keep it under ${LIMITS.reportNote.max} characters.`);
    await enforceRateLimit(ctx, "report", ctx.user._id);

    const mineOpen = await ctx.db
      .query("reports")
      .withIndex("by_reporter", (q) => q.eq("reporterId", ctx.user._id).eq("status", "open"))
      .collect();
    if (mineOpen.some((r) => (toolId ? r.toolId === toolId : r.userId === userId))) {
      throw conflict("You've already reported this. An admin will look at it.");
    }
    const id = await ctx.db.insert("reports", {
      reporterId: ctx.user._id,
      targetType: toolId ? "tool" : "user",
      toolId,
      userId,
      reason,
      note: text,
      status: "open",
    });
    // No free text in the audit log: ids and the reason code only.
    await audit(ctx, { actor: ctx.user, action: "report.created", targetType: "report", targetId: id, details: { reason } });
    return id;
  },
});

const vReport = v.object({
  _id: v.id("reports"),
  createdAt: v.number(),
  status: v.union(v.literal("open"), v.literal("resolved"), v.literal("dismissed")),
  reason: vReportReason,
  reasonLabel: v.string(),
  note: v.union(v.string(), v.null()),
  reporter: v.string(),
  target: v.object({
    type: v.union(v.literal("tool"), v.literal("user")),
    toolId: v.union(v.id("tools"), v.null()),
    userId: v.union(v.id("users"), v.null()),
    label: v.string(),
    /** Who it's about (the listing's lender, or the neighbour). */
    personId: v.union(v.id("users"), v.null()),
    personName: v.string(),
    personRole: v.string(),
    stillActive: v.boolean(),
  }),
  resolvedAt: v.union(v.number(), v.null()),
});

export const list = adminQuery({
  args: { status: v.optional(v.union(v.literal("open"), v.literal("closed"))) },
  returns: v.array(vReport),
  handler: async (ctx, { status = "open" }) => {
    authorize(policy.handleReports(ctx.actor));
    let rows: Doc<"reports">[];
    if (status === "open") {
      rows = await ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "open")).order("desc").take(200);
    } else {
      const [resolved, dismissed] = await Promise.all(
        (["resolved", "dismissed"] as const).map((s) =>
          ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", s)).order("desc").take(50),
        ),
      );
      rows = [...resolved, ...dismissed].sort((a, b) => b._creationTime - a._creationTime);
    }
    return await Promise.all(
      rows.map(async (r) => {
        const reporter = await ctx.db.get(r.reporterId);
        const tool = r.toolId ? await ctx.db.get(r.toolId) : null;
        const personId = tool ? tool.ownerId : (r.userId ?? null);
        const person = personId ? await ctx.db.get(personId) : null;
        return {
          _id: r._id,
          createdAt: r._creationTime,
          status: r.status,
          reason: r.reason,
          reasonLabel: REPORT_REASON_LABELS[r.reason],
          note: r.note ?? null,
          reporter: publicName(reporter),
          target: {
            type: r.targetType,
            toolId: r.toolId ?? null,
            userId: r.userId ?? null,
            label: tool ? tool.name : publicName(person),
            personId,
            personName: person?.name ?? "Former neighbour",
            personRole: person?.role ?? "user",
            stillActive: tool ? tool.status === "active" : isActiveMember(person),
          },
          resolvedAt: r.resolvedAt ?? null,
        };
      }),
    );
  },
});

/** Close a report. The action itself (remove listing, suspend) is a separate, audited step. */
export const resolve = adminMutation({
  args: { reportId: v.id("reports"), outcome: v.union(v.literal("resolved"), v.literal("dismissed")) },
  returns: v.null(),
  handler: async (ctx, { reportId, outcome }) => {
    authorize(policy.handleReports(ctx.actor));
    const report = await ctx.db.get(reportId);
    if (!report) throw notFound("Report");
    if (report.status !== "open") throw appError("INVALID_TRANSITION", "This report is already closed.");
    await ctx.db.patch(reportId, { status: outcome, resolvedBy: ctx.user._id, resolvedAt: Date.now() });
    await audit(ctx, { actor: ctx.user, action: `report.${outcome}`, targetType: "report", targetId: reportId });
    return null;
  },
});
