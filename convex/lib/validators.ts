import { v, type Validator } from "convex/values";
import {
  CATEGORIES,
  CONDITIONS,
  LOAN_STATUSES,
  OUTBOX_EVENT_TYPES,
  OUTBOX_STATUSES,
  ROLES,
} from "./domain";

function literals<T extends readonly [string, string, ...string[]]>(values: T) {
  const [a, b, ...rest] = values.map((x) => v.literal(x));
  return v.union(a, b, ...rest) as unknown as Validator<T[number]>;
}

export const vCategory = literals(CATEGORIES);
export const vCondition = literals(CONDITIONS);
export const vLoanStatus = literals(LOAN_STATUSES);
export const vRole = literals(ROLES);
export const vOutboxEventType = literals(OUTBOX_EVENT_TYPES);
export const vOutboxStatus = literals(OUTBOX_STATUSES);
