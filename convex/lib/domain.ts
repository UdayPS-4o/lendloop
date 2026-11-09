/**
 * Domain constants shared by the Convex backend and the Next.js client.
 * Pure data, no runtime dependencies, safe to import anywhere.
 */

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "ladders",
  "automotive",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  ladders: "Ladders",
  automotive: "Automotive",
  other: "Other",
};

export const CONDITIONS = ["new", "like_new", "good", "fair", "worn"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well-loved",
};

export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const ROLES = ["user", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const OUTBOX_EVENT_TYPES = [
  "loan.requested",
  "loan.approved",
  "loan.declined",
  "loan.cancelled",
  "loan.returned",
  "loan.message",
  "member.requested",
  "member.approved",
] as const;
export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];

export const OUTBOX_STATUSES = [
  "pending",
  "delivering",
  "retrying",
  "delivered",
  "dead",
  /** Recipient opted out or left before delivery: nothing to send, not a failure. */
  "skipped",
] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/**
 * Membership lifecycle.
 *   new       signed in, hasn't asked to join yet (sees the join screen)
 *   pending   asked to join, waiting for an admin
 *   active    a member: everything in the app requires this
 *   suspended removed by an admin (can still export or delete their data)
 *   rejected  join request declined
 *   left      deleted their account (record anonymised, kept for loan history)
 */
export const MEMBER_STATUSES = ["new", "pending", "active", "suspended", "rejected", "left"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

/** approval: an admin approves each new member (invite links skip the queue). open: anyone who signs in can join. */
export const JOIN_POLICIES = ["approval", "open"] as const;
export type JoinPolicy = (typeof JOIN_POLICIES)[number];

export const REPORT_REASONS = ["unsafe", "not_as_described", "no_show", "inappropriate", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  unsafe: "Unsafe or broken tool",
  not_as_described: "Not as described",
  no_show: "Didn't show up / didn't return",
  inappropriate: "Inappropriate content or behaviour",
  spam: "Spam or selling",
  other: "Something else",
};

export const NOTIFY_DEFAULTS = { requests: true, updates: true, messages: true, reminders: true } as const;
export type NotifyPrefs = { requests: boolean; updates: boolean; messages: boolean; reminders: boolean };
/** The switches that gate loan/chat emails. `reminders` (the day-before heads-up) is read by the due-soon claim instead. */
export type EventPref = Exclude<keyof NotifyPrefs, "reminders">;

export const DEFAULT_GUIDELINES = [
  "Lend what you'd be happy to lend a friend: clean, working, with any safety gear it needs.",
  "Agree pickup and return in the loan's message thread, and stick to the dates.",
  "Bring things back clean and on time. If you break something, say so and sort it out with the lender.",
  "Be kind. No selling, no spam, no harassment. Admins can remove listings and members who don't follow this.",
].join("\n");

/** Input limits, enforced server-side (and mirrored client-side for UX). */
export const LIMITS = {
  toolName: { min: 2, max: 60 },
  description: { min: 10, max: 500 },
  pickupNote: { max: 280 },
  loanMessage: { max: 280 },
  decisionNote: { max: 280 },
  removalReason: { min: 5, max: 200 },
  threadMessage: { max: 600 },
  area: { max: 60 },
  joinNote: { max: 280 },
  reportNote: { max: 500 },
  statusReason: { max: 200 },
  communityName: { min: 2, max: 60 },
  tagline: { max: 120 },
  guidelines: { max: 4000 },
  photo: { maxBytes: 2_000_000, types: ["image/jpeg", "image/webp", "image/png"] as readonly string[] },
  maxLoanDays: 30,
  maxAdvanceDays: 180,
  maxActiveListingsPerUser: 50,
} as const;
