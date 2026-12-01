export const TZ = "Asia/Colombo";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** YYYY-MM-DD for "now" in Asia/Colombo. */
export function todayInColombo(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Days since epoch for a YYYY-MM-DD string, or null if empty or not a real date. */
export function dayNumber(date: string | null | undefined): number | null {
  if (!date) return null;
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return Math.round(t / 86_400_000);
}

/** Whole days from today (Colombo) to the exchange date. Negative when past, null when invalid. */
export function daysUntil(exchangeDate: string | null | undefined, now: Date): number | null {
  const target = dayNumber(exchangeDate);
  const today = dayNumber(todayInColombo(now));
  if (target === null || today === null) return null;
  return target - today;
}

export type Countdown = {
  kind: "days" | "today" | "past" | "unknown";
  /** The big text on the tag. */
  big: string;
  /** The small caption under it. */
  small: string;
};

export function countdown(exchangeDate: string | null | undefined, now: Date): Countdown {
  const days = daysUntil(exchangeDate, now);
  if (days === null) return { kind: "unknown", big: "--", small: "date to be set" };
  if (days === 0) return { kind: "today", big: "Today", small: "see you there" };
  if (days < 0) return { kind: "past", big: "See you", small: "next year" };
  return { kind: "days", big: String(days), small: days === 1 ? "day to go" : "days to go" };
}

export type Step = 1 | 2 | 3 | 4;

/**
 * Current step of the 4-step strip, derived from real state:
 * open -> 1 (Sign up), drawn -> 3 (Unwrap), on or after the exchange date -> 4 (Party day).
 */
export function currentStep(stage: string, exchangeDate: string | null | undefined, now: Date): Step {
  const days = daysUntil(exchangeDate, now);
  if (days !== null && days <= 0) return 4;
  return stage === "drawn" ? 3 : 1;
}

export const STEP_LABELS = ["Sign up", "Draw", "Unwrap", "Party day"] as const;

export function formatLongDate(date: string | null | undefined): string {
  const n = dayNumber(date);
  if (n === null) return "Date to be confirmed";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(new Date(n * 86_400_000));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`;
}

export function isValidTime(hhmm: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm);
}
