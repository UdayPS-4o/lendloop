/**
 * Calendar-date helpers. Loans use ISO calendar dates ("YYYY-MM-DD") which
 * compare correctly as strings and are immune to timezone drift.
 *
 * "Today" is the community's local date: LENDLOOP_TIMEZONE (an IANA zone,
 * e.g. "Asia/Kolkata"), set by `npm run setup` on Convex and n8n alike so the
 * 09:00 reminder run and the server agree on what day it is.
 */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function todayUtc(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The community's IANA timezone (falls back to UTC if unset or invalid). */
export function communityTimeZone(): string {
  const tz = process.env.LENDLOOP_TIMEZONE?.trim();
  return tz && isTimeZone(tz) ? tz : "UTC";
}

/** Calendar date in a timezone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now: number = Date.now()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Today in the community's timezone. Use this for every business rule. */
export function localToday(now: number = Date.now()): string {
  return todayIn(communityTimeZone(), now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Inclusive range overlap. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
