import { describe, expect, it } from "vitest";
import { countdown, currentStep, dayNumber, daysUntil, formatLongDate, todayInColombo } from "@/lib/dates";

// 18 Dec 2026, 15:00 in Colombo is 09:30 UTC.
const date = "2026-12-18";
const at = (iso: string) => new Date(iso);

describe("todayInColombo", () => {
  it("uses the Colombo calendar day, not UTC", () => {
    // 19:00 UTC on 17 Dec is already 00:30 on 18 Dec in Colombo.
    expect(todayInColombo(at("2026-12-17T19:00:00Z"))).toBe("2026-12-18");
    expect(todayInColombo(at("2026-12-17T18:00:00Z"))).toBe("2026-12-17");
  });
});

describe("countdown", () => {
  it("counts days before the date", () => {
    expect(countdown(date, at("2026-12-01T04:00:00Z"))).toMatchObject({ kind: "days", big: "17", small: "days to go" });
    expect(countdown(date, at("2026-12-17T04:00:00Z"))).toMatchObject({ big: "1", small: "day to go" });
  });
  it("says Today on the day", () => {
    expect(countdown(date, at("2026-12-18T09:30:00Z"))).toMatchObject({ kind: "today", big: "Today" });
  });
  it("says See you next year after the date", () => {
    const c = countdown(date, at("2026-12-19T04:00:00Z"));
    expect(c.kind).toBe("past");
    expect(`${c.big} ${c.small}`).toBe("See you next year");
  });
  it("shows -- for empty or invalid dates", () => {
    for (const bad of [null, undefined, "", "not-a-date", "2026-13-40", "2026-02-30"]) {
      expect(countdown(bad, at("2026-12-01T00:00:00Z")).big).toBe("--");
    }
  });
});

describe("currentStep", () => {
  const now = at("2026-12-01T04:00:00Z");
  it("is step 1 while open and step 3 once drawn", () => {
    expect(currentStep("open", date, now)).toBe(1);
    expect(currentStep("drawn", date, now)).toBe(3);
  });
  it("is step 4 on and after the exchange date", () => {
    expect(currentStep("drawn", date, at("2026-12-18T04:00:00Z"))).toBe(4);
    expect(currentStep("drawn", date, at("2026-12-20T04:00:00Z"))).toBe(4);
  });
  it("is step 3 the day before", () => {
    expect(currentStep("drawn", date, at("2026-12-17T04:00:00Z"))).toBe(3);
  });
  it("falls back to the stage when the date is invalid", () => {
    expect(currentStep("open", "", now)).toBe(1);
    expect(currentStep("drawn", "bad", now)).toBe(3);
  });
});

describe("misc", () => {
  it("daysUntil is negative after the date", () => {
    expect(daysUntil(date, at("2026-12-21T04:00:00Z"))).toBe(-3);
  });
  it("dayNumber rejects impossible dates", () => {
    expect(dayNumber("2026-02-29")).toBeNull();
    expect(dayNumber("2028-02-29")).not.toBeNull();
  });
  it("formats the long date", () => {
    expect(formatLongDate(date)).toBe("Friday 18 December 2026");
    expect(formatLongDate("")).toBe("Date to be confirmed");
  });
});
