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
] as const;
export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];

export const OUTBOX_STATUSES = [
  "pending",
  "delivering",
  "retrying",
  "delivered",
  "dead",
] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** Input limits, enforced server-side (and mirrored client-side for UX). */
export const LIMITS = {
  toolName: { min: 2, max: 60 },
  description: { min: 10, max: 500 },
  loanMessage: { max: 280 },
  decisionNote: { max: 280 },
  removalReason: { min: 5, max: 200 },
  maxLoanDays: 30,
  maxAdvanceDays: 180,
  maxActiveListingsPerUser: 50,
} as const;
