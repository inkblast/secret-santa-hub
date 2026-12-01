import { describe, expect, it, vi } from "vitest";
import { buildAnnouncement } from "@/lib/announcement";
import { buildIcs } from "@/lib/ics";
import { isOrganizerEmail, organizerEmailFor, organizerEntries } from "@/lib/env";

const base = {
  title: "Secret Santa 2026", exchangeDate: "2026-12-18", exchangeTime: "15:00", budget: "LKR 3,000", note: "Wrap it nicely.",
  options: [{ label: "High tea party", description: "" }, { label: "Day out", description: "A day away" }],
  finalOptionLabel: null as string | null, finalDetails: null as null | { venue: string; address: string; timings: string },
  siteUrl: "https://santa.example.test",
};

describe("announcement", () => {
  it("lists the options to vote on and replaces the link placeholder", () => {
    const t = buildAnnouncement(base);
    expect(t).toContain("Friday 18 December 2026, 15:00");
    expect(t).toContain("LKR 3,000");
    expect(t).toContain("- High tea party");
    expect(t).toContain("https://santa.example.test");
    expect(t).not.toContain("[paste link here]");
  });
  it("shows the final plan once locked", () => {
    const t = buildAnnouncement({ ...base, finalOptionLabel: "Day out", finalDetails: { venue: "Galle Face", address: "Colombo 3", timings: "15:00 to 18:00" } });
    expect(t).toContain("Plan: Day out");
    expect(t).toContain("Venue: Galle Face");
    expect(t).not.toContain("Vote for");
  });
  it("keeps the placeholder when no site URL is known", () => {
    expect(buildAnnouncement({ ...base, siteUrl: "" })).toContain("[paste link here]");
  });
});

describe("ics", () => {
  it("converts Colombo time to UTC", () => {
    const ics = buildIcs({ title: "Santa, party", date: "2026-12-18", time: "15:00", now: new Date("2026-12-01T00:00:00Z") })!;
    expect(ics).toContain("DTSTART:20261218T093000Z");
    expect(ics).toContain("DTEND:20261218T113000Z");
    expect(ics).toContain("SUMMARY:Santa\\, party");
    expect(ics.endsWith("\r\n")).toBe(true);
  });
  it("returns null for an invalid date", () => {
    expect(buildIcs({ title: "x", date: "", time: "15:00" })).toBeNull();
  });
});

describe("organizer codes", () => {
  it("parses name=code entries from the environment and ignores short or malformed ones", () => {
    vi.stubEnv("ORGANIZER_CODES", "Alex=alex-secret-1, Sam Lee=sam-secret-22 ,Bad=short,=nocode,noequals");
    expect(organizerEntries().map((o) => o.name)).toEqual(["Alex", "Sam Lee"]);
    expect(isOrganizerEmail(organizerEmailFor("Sam Lee"))).toBe(true);
    expect(isOrganizerEmail(organizerEmailFor("Bad"))).toBe(false);
    expect(isOrganizerEmail("alex@example.test")).toBe(false);
    vi.unstubAllEnvs();
  });
});
