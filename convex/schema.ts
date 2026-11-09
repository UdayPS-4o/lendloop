import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vCategory,
  vCondition,
  vJoinPolicy,
  vLoanStatus,
  vMemberStatus,
  vOutboxStatus,
  vOutboxEventType,
  vReportReason,
  vRole,
} from "./lib/validators";

/**
 * Data model.
 *
 * Design notes
 * - Every table that holds personal data is listed in docs/SECURITY.md with
 *   its retention policy. PII lives in exactly one place: `users`.
 * - The outbox stores *references* (ids), not PII. Payloads are assembled at
 *   send time from the minimum fields each event needs.
 * - Dates for loans are calendar dates ("YYYY-MM-DD"), not instants: a loan
 *   "until Friday" should not shift with the viewer's timezone.
 */
export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    email: v.optional(v.string()),
    name: v.string(),
    imageUrl: v.optional(v.string()),
    role: vRole,
    trustedLender: v.boolean(),
    trustedAt: v.optional(v.number()),
    trustedBy: v.optional(v.id("users")),
    /** Membership. Absent on records created before membership existed = active. */
    status: v.optional(vMemberStatus),
    /** Rough location shown to members ("Elm St, north end"). Never an address. */
    area: v.optional(v.string()),
    joinNote: v.optional(v.string()),
    joinRequestedAt: v.optional(v.number()),
    guidelinesAcceptedAt: v.optional(v.number()),
    memberSince: v.optional(v.number()),
    statusChangedBy: v.optional(v.id("users")),
    statusReason: v.optional(v.string()),
    notify: v.optional(
      v.object({
        requests: v.boolean(),
        updates: v.boolean(),
        messages: v.boolean(),
        /** "Due tomorrow" heads-up. Absent on older records = on. */
        reminders: v.optional(v.boolean()),
      }),
    ),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  /** Singleton: the community this deployment serves. Edited by admins. */
  community: defineTable({
    name: v.string(),
    tagline: v.string(),
    joinPolicy: vJoinPolicy,
    /** Secret part of the invite link; rotate to revoke old links. */
    inviteCode: v.string(),
    contactEmail: v.optional(v.string()),
    guidelines: v.string(),
    updatedAt: v.number(),
    updatedBy: v.optional(v.id("users")),
  }),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    status: v.union(v.literal("active"), v.literal("removed")),
    removedBy: v.optional(v.id("users")),
    removedReason: v.optional(v.string()),
    /** Private: where/how to collect. Shown only to the owner and an approved borrower. */
    pickupNote: v.optional(v.string()),
    photoId: v.optional(v.id("_storage")),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId", "status"])
    .index("by_status", ["status"])
    .index("by_status_category", ["status", "category"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["status", "category"],
    }),

  loans: defineTable({
    toolId: v.id("tools"),
    // Denormalised so access checks never need a second read and so the
    // owner keeps access to the history even if the tool is removed.
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
    status: vLoanStatus,
    decidedAt: v.optional(v.number()),
    decisionNote: v.optional(v.string()),
    returnedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    /** Denormalised automation summary for cheap list rendering. */
    lastReminderAt: v.optional(v.number()),
    reminderCount: v.optional(v.number()),
    /** Message thread: last activity and when each side last read it. */
    lastMessageAt: v.optional(v.number()),
    lastMessageBy: v.optional(v.id("users")),
    ownerReadAt: v.optional(v.number()),
    borrowerReadAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_end", ["status", "endDate"]),

  /**
   * Transactional outbox. Rows are inserted in the same transaction as the
   * state change they describe, so an event is emitted iff the change commits.
   */
  outbox: defineTable({
    eventId: v.string(),
    traceId: v.string(),
    type: vOutboxEventType,
    /** Absent for membership events, which aren't about a loan. */
    loanId: v.optional(v.id("loans")),
    recipientId: v.id("users"),
    actorId: v.optional(v.id("users")),
    status: vOutboxStatus,
    attempts: v.number(),
    nextAttemptAt: v.number(),
    leaseUntil: v.optional(v.number()),
    lastError: v.optional(v.string()),
    lastStatusCode: v.optional(v.number()),
    deliveredAt: v.optional(v.number()),
    /** Set when n8n confirms the notification actually went out. */
    receiptAt: v.optional(v.number()),
    receiptChannel: v.optional(v.string()),
    /** Admin chose to discard a dead letter instead of replaying it. */
    dismissedAt: v.optional(v.number()),
  })
    .index("by_event", ["eventId"])
    .index("by_status_next", ["status", "nextAttemptAt"])
    .index("by_loan", ["loanId"]),

  /**
   * Coordination between the two people on a loan (pickup time, place).
   * Only the lender and borrower can read it — not admins. Emails say "you
   * have a message", never what it says.
   */
  loanMessages: defineTable({
    loanId: v.id("loans"),
    authorId: v.id("users"),
    body: v.string(),
  })
    .index("by_loan", ["loanId"])
    .index("by_author", ["authorId"]),

  /** Member reports about a listing or a neighbour, handled by admins. */
  reports: defineTable({
    reporterId: v.id("users"),
    targetType: v.union(v.literal("tool"), v.literal("user")),
    toolId: v.optional(v.id("tools")),
    userId: v.optional(v.id("users")),
    reason: vReportReason,
    note: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("resolved"), v.literal("dismissed")),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_reporter", ["reporterId", "status"]),

  deliveryAttempts: defineTable({
    outboxId: v.id("outbox"),
    attempt: v.number(),
    ok: v.boolean(),
    statusCode: v.optional(v.number()),
    latencyMs: v.number(),
    error: v.optional(v.string()),
    chaos: v.optional(v.boolean()),
  }).index("by_outbox", ["outboxId"]),

  /**
   * Overdue reminders. One row per (loan, calendar day). The row is created as
   * a short *lease* when n8n claims the work, then settled to sent/failed by
   * the write-back. The natural key `reminder:<loanId>:<date>` makes the
   * whole flow idempotent: re-runs, retries and concurrent runs converge.
   */
  reminders: defineTable({
    key: v.string(),
    /** Absent = "overdue" (records from before the due-soon heads-up existed). */
    kind: v.optional(v.union(v.literal("overdue"), v.literal("due_soon"))),
    loanId: v.id("loans"),
    asOfDate: v.string(),
    status: v.union(
      v.literal("claimed"),
      v.literal("sent"),
      v.literal("failed"),
    ),
    leaseUntil: v.number(),
    /** n8n execution that holds (or last held) the lease. */
    claimedBy: v.string(),
    attempts: v.number(),
    channel: v.optional(v.string()),
    error: v.optional(v.string()),
    executionId: v.optional(v.string()),
    settledAt: v.optional(v.number()),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"])
    .index("by_status_lease", ["status", "leaseUntil"]),

  /** Run summaries posted by n8n, used as a dead-man's switch. */
  workflowRuns: defineTable({
    workflow: v.string(),
    executionId: v.string(),
    startedAt: v.number(),
    finishedAt: v.number(),
    claimed: v.number(),
    sent: v.number(),
    failed: v.number(),
  }).index("by_workflow", ["workflow", "finishedAt"]),

  /** Failures reported by the n8n error workflow. */
  workflowFailures: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
    mode: v.optional(v.string()),
    acknowledgedAt: v.optional(v.number()),
    acknowledgedBy: v.optional(v.id("users")),
  }).index("by_execution", ["executionId"]),

  /** Open/closed operational alerts surfaced in the admin control room. */
  alerts: defineTable({
    kind: v.string(),
    message: v.string(),
    openedAt: v.number(),
    lastSeenAt: v.number(),
    resolvedAt: v.optional(v.number()),
  }).index("by_kind_open", ["kind", "resolvedAt"]),

  /**
   * Aggregated security signals (bad signatures, replays, stale timestamps).
   * Bucketed per minute so a flood of bad requests cannot flood the database.
   */
  securityEvents: defineTable({
    bucket: v.number(),
    kind: v.string(),
    endpoint: v.string(),
    count: v.number(),
  }).index("by_bucket_kind", ["bucket", "kind", "endpoint"]),

  /**
   * Append-only, hash-chained audit log. Each entry commits to the previous
   * entry's hash, so editing or deleting history is detectable.
   */
  auditLog: defineTable({
    seq: v.number(),
    actorId: v.optional(v.id("users")),
    actorRole: v.string(),
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    details: v.optional(v.record(v.string(), v.union(v.string(), v.number(), v.boolean(), v.null()))),
    at: v.number(),
    prevHash: v.string(),
    hash: v.string(),
  }).index("by_seq", ["seq"]),

  rateLimits: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  }).index("by_key", ["key"]),

  settings: defineTable({
    key: v.string(),
    value: v.any(),
    updatedBy: v.optional(v.id("users")),
  }).index("by_key", ["key"]),
});
