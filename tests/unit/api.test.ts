import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), handlers: {} }));

import { prisma } from "@/lib/db";
import { adminCtx, makeUser, req, resetDb, signInAs } from "./helpers";
import { GET as getState } from "@/app/api/state/route";
import { PUT as putMe } from "@/app/api/me/route";
import { POST as postGiftee } from "@/app/api/me/giftee/route";
import { POST as postReady } from "@/app/api/me/ready/route";
import { PUT as putVote } from "@/app/api/vote/route";
import { PUT as putAdminEvent } from "@/app/api/admin/event/route";
import { PUT as putAdminOptions } from "@/app/api/admin/options/route";
import { PUT as putAdminPlan } from "@/app/api/admin/plan/route";
import { POST as postDraw } from "@/app/api/admin/draw/route";
import { POST as postReset } from "@/app/api/admin/draw/reset/route";
import { DELETE as deleteParticipant } from "@/app/api/admin/participants/[id]/route";

const validEvent = { title: "T", exchangeDate: "2026-12-18", exchangeTime: "15:00", budget: "LKR 1", note: "" };

async function setup(n = 4) {
  await resetDb();
  const people = [];
  for (let i = 0; i < n; i++) people.push(await makeUser(`User${i}`));
  const organizer = await makeUser("Organizer");
  return { people, organizer };
}

beforeEach(async () => { await resetDb(); });

describe("authorisation", () => {
  it("rejects anonymous callers", async () => {
    signInAs(null);
    expect((await getState(req("GET", "/api/state"), undefined)).status).toBe(401);
    expect((await postGiftee(req("POST", "/api/me/giftee"), undefined)).status).toBe(401);
  });

  it("blocks a participant from every /api/admin route", async () => {
    const { people } = await setup();
    signInAs(people[0]);
    const results = await Promise.all([
      putAdminEvent(req("PUT", "/api/admin/event", validEvent), undefined),
      putAdminOptions(req("PUT", "/api/admin/options", { options: [{ label: "a" }, { label: "b" }] }), undefined),
      putAdminPlan(req("PUT", "/api/admin/plan", { action: "reopen" }), undefined),
      postDraw(req("POST", "/api/admin/draw"), undefined),
      postReset(req("POST", "/api/admin/draw/reset"), undefined),
      deleteParticipant(req("DELETE", "/api/admin/participants/x"), adminCtx(people[1].participant!.id)),
    ]);
    expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
    expect(await prisma.participant.count()).toBe(5); // nothing was deleted
  });

  it("rejects mutating requests from another origin", async () => {
    const { people } = await setup();
    signInAs(people[0]);
    const res = await putVote(req("PUT", "/api/vote", { optionId: "x" }, { origin: "https://evil.example" }), undefined);
    expect(res.status).toBe(403);
  });

  it("rejects sign-in sessions for addresses off the allowlist", async () => {
    const stranger = await prisma.user.create({ data: { email: "someone@elsewhere.test" } });
    signInAs({ user: stranger, email: stranger.email });
    expect((await getState(req("GET", "/api/state"), undefined)).status).toBe(403);
  });
});

describe("draw, giftee and privacy", () => {
  it("draws, then each participant gets only their own giftee, never themselves", async () => {
    const { people, organizer } = await setup(4);
    signInAs(organizer);
    const res = await postDraw(req("POST", "/api/admin/draw"), undefined);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 5 }); // 4 users + organizer; the response is only { count }

    const seen = new Set<string>();
    for (const p of [...people, organizer]) {
      signInAs(p);
      const r = await postGiftee(req("POST", "/api/me/giftee"), undefined);
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const body = await r.json();
      expect(Object.keys(body)).toEqual(["giftee"]);
      expect(Object.keys(body.giftee).sort()).toEqual(["avoid", "displayName", "loves", "team", "wishlist"]);
      expect(body.giftee.displayName).not.toBe(p.participant!.displayName);
      seen.add(body.giftee.displayName);
    }
    expect(seen.size).toBe(5); // everyone is somebody's giftee exactly once
  });

  it("refuses the draw for fewer than 3 people and a second draw", async () => {
    await resetDb();
    const o = await makeUser("Organizer");
    await makeUser("Solo");
    signInAs(o);
    expect((await postDraw(req("POST", "/api/admin/draw"), undefined)).status).toBe(409);
    await makeUser("Third");
    expect((await postDraw(req("POST", "/api/admin/draw"), undefined)).status).toBe(200);
    expect((await postDraw(req("POST", "/api/admin/draw"), undefined)).status).toBe(409);
  });

  it("two simultaneous draws: one wins, one fails cleanly, assignments stay consistent", async () => {
    const { organizer } = await setup(5);
    signInAs(organizer);
    const [a, b] = await Promise.all([
      postDraw(req("POST", "/api/admin/draw"), undefined),
      postDraw(req("POST", "/api/admin/draw"), undefined),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await prisma.assignment.count()).toBe(6);
  });

  it("/api/state never contains assignment data, for participants or the organizer", async () => {
    const { people, organizer } = await setup(4);
    signInAs(organizer);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    const assignments = await prisma.assignment.findMany();
    for (const who of [people[0], organizer]) {
      signInAs(who);
      const text = JSON.stringify(await (await getState(req("GET", "/api/state"), undefined)).json());
      expect(text).not.toMatch(/assignment|giver|receiver|giftee/i);
      // No assignment row id appears anywhere in the payload.
      for (const a of assignments) expect(text).not.toContain(a.id);
    }
  });

  it("only exposes food needs to the organizer", async () => {
    const { people, organizer } = await setup(3);
    signInAs(people[0]);
    const mine = await (await getState(req("GET", "/api/state"), undefined)).json();
    expect(mine.admin).toBeNull();
    expect(JSON.stringify(mine.participants)).not.toContain("diet");
    signInAs(organizer);
    const adm = await (await getState(req("GET", "/api/state"), undefined)).json();
    expect(JSON.stringify(adm.admin.people)).toContain("User0 diet");
  });

  it("rejects giftee lookups before the draw and for non-participants", async () => {
    const { people } = await setup(3);
    signInAs(people[0]);
    expect((await postGiftee(req("POST", "/api/me/giftee"), undefined)).status).toBe(409);
    const outsider = await makeUser("Outsider", { participant: false });
    signInAs(outsider);
    expect((await postGiftee(req("POST", "/api/me/giftee"), undefined)).status).toBe(409);
  });

  it("rate limits the unwrap endpoint", async () => {
    const { people, organizer } = await setup(3);
    signInAs(organizer);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    signInAs(people[0]);
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) statuses.push((await postGiftee(req("POST", "/api/me/giftee"), undefined)).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  it("reset clears assignments and gift-ready flags and reopens sign-up", async () => {
    const { people, organizer } = await setup(3);
    signInAs(organizer);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    signInAs(people[0]);
    expect((await postReady(req("POST", "/api/me/ready", { ready: true }), undefined)).status).toBe(200);
    signInAs(organizer);
    expect((await postReset(req("POST", "/api/admin/draw/reset"), undefined)).status).toBe(200);
    expect(await prisma.assignment.count()).toBe(0);
    expect(await prisma.participant.count({ where: { giftReady: true } })).toBe(0);
    expect((await prisma.event.findUnique({ where: { id: "event" } }))!.stage).toBe("open");
    expect(await prisma.participant.count()).toBe(4); // profiles are kept
  });

  it("gift-ready only works after the draw", async () => {
    const { people } = await setup(3);
    signInAs(people[0]);
    expect((await postReady(req("POST", "/api/me/ready", { ready: true }), undefined)).status).toBe(409);
  });

  it("refuses new sign-ups after the draw but still lets members edit", async () => {
    const { people, organizer } = await setup(3);
    signInAs(organizer);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    const late = await makeUser("Late", { participant: false });
    signInAs(late);
    expect((await putMe(req("PUT", "/api/me", { displayName: "Late" }), undefined)).status).toBe(409);
    signInAs(people[0]);
    expect((await putMe(req("PUT", "/api/me", { displayName: "Renamed", wishlist: "socks" }), undefined)).status).toBe(200);
  });

  it("constrained draw respects excluded pairs via event settings", async () => {
    const { people, organizer } = await setup(4);
    signInAs(organizer);
    const [a, b] = [people[0].participant!.id, people[1].participant!.id];
    expect((await putAdminEvent(req("PUT", "/api/admin/event", { ...validEvent, excludedPairs: [[a, b]], avoidSameTeam: false }), undefined)).status).toBe(200);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    const rows = await prisma.assignment.findMany();
    for (const r of rows) {
      expect(`${r.giverParticipantId}|${r.receiverParticipantId}`).not.toBe(`${a}|${b}`);
      expect(`${r.giverParticipantId}|${r.receiverParticipantId}`).not.toBe(`${b}|${a}`);
    }
  });

  it("fails with a clear message when constraints are impossible", async () => {
    await resetDb();
    const organizer = await makeUser("Organizer", { team: "Ops" });
    for (let i = 0; i < 3; i++) await makeUser(`U${i}`, { team: "Ops" });
    signInAs(organizer);
    await putAdminEvent(req("PUT", "/api/admin/event", { ...validEvent, avoidSameTeam: true, excludedPairs: [] }), undefined);
    const res = await postDraw(req("POST", "/api/admin/draw"), undefined);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/No valid draw/);
    expect((await prisma.event.findUnique({ where: { id: "event" } }))!.stage).toBe("open");
    expect(await prisma.assignment.count()).toBe(0);
  });

  it("database rejects self-assignment", async () => {
    const { people } = await setup(3);
    const id = people[0].participant!.id;
    await expect(prisma.assignment.create({ data: { giverParticipantId: id, receiverParticipantId: id } })).rejects.toThrow();
  });
});

describe("voting, options and removal", () => {
  it("votes are one per person, changeable, and closed once the plan is locked", async () => {
    const { people, organizer } = await setup(3);
    const options = await prisma.option.findMany({ orderBy: { sortOrder: "asc" } });
    signInAs(people[0]);
    expect((await putVote(req("PUT", "/api/vote", { optionId: options[0].id }), undefined)).status).toBe(200);
    expect((await putVote(req("PUT", "/api/vote", { optionId: options[1].id }), undefined)).status).toBe(200);
    expect(await prisma.vote.count()).toBe(1);
    signInAs(organizer);
    expect((await putAdminPlan(req("PUT", "/api/admin/plan", { action: "lock", optionId: options[1].id, venue: "Cafe", address: "", timings: "" }), undefined)).status).toBe(200);
    signInAs(people[0]);
    expect((await putVote(req("PUT", "/api/vote", { optionId: options[0].id }), undefined)).status).toBe(409);
    signInAs(organizer);
    await putAdminPlan(req("PUT", "/api/admin/plan", { action: "reopen" }), undefined);
    signInAs(people[0]);
    expect((await putVote(req("PUT", "/api/vote", { optionId: options[0].id }), undefined)).status).toBe(200);
  });

  it("refuses votes from people who have not joined", async () => {
    await resetDb();
    const outsider = await makeUser("Outsider", { participant: false });
    const option = await prisma.option.findFirstOrThrow();
    signInAs(outsider);
    expect((await putVote(req("PUT", "/api/vote", { optionId: option.id }), undefined)).status).toBe(409);
  });

  it("editing options drops votes for removed options and keeps a minimum of two", async () => {
    const { people, organizer } = await setup(3);
    const [o1, o2] = await prisma.option.findMany({ orderBy: { sortOrder: "asc" } });
    signInAs(people[0]);
    await putVote(req("PUT", "/api/vote", { optionId: o2.id }), undefined);
    signInAs(organizer);
    expect((await putAdminOptions(req("PUT", "/api/admin/options", { options: [{ id: o1.id, label: "Only one" }] }), undefined)).status).toBe(400);
    expect((await putAdminOptions(req("PUT", "/api/admin/options", { options: [{ id: o1.id, label: "Tea" }, { label: "Picnic" }] }), undefined)).status).toBe(200);
    expect(await prisma.vote.count()).toBe(0);
    expect((await prisma.option.findMany()).map((o) => o.label).sort()).toEqual(["Picnic", "Tea"]);
  });

  it("removing a participant before the draw deletes their vote; after the draw it is refused", async () => {
    const { people, organizer } = await setup(3);
    const option = await prisma.option.findFirstOrThrow();
    signInAs(people[0]);
    await putVote(req("PUT", "/api/vote", { optionId: option.id }), undefined);
    signInAs(organizer);
    expect((await deleteParticipant(req("DELETE", "/x"), adminCtx(people[0].participant!.id))).status).toBe(200);
    expect(await prisma.vote.count()).toBe(0);
    await postDraw(req("POST", "/api/admin/draw"), undefined);
    expect((await deleteParticipant(req("DELETE", "/x"), adminCtx(people[1].participant!.id))).status).toBe(409);
  });
});

describe("validation", () => {
  it("trims and length-limits profile text, and rejects bad input", async () => {
    const { people } = await setup(3);
    signInAs(people[0]);
    const ok = await putMe(req("PUT", "/api/me", { displayName: "  Padded  ", team: " Ops ", rsvp: "remote" }), undefined);
    expect(ok.status).toBe(200);
    const row = await prisma.participant.findUniqueOrThrow({ where: { id: people[0].participant!.id } });
    expect(row.displayName).toBe("Padded");
    expect(row.team).toBe("Ops");
    expect(row.rsvp).toBe("remote");
    for (const bad of [{ displayName: "" }, { displayName: "x".repeat(61) }, { displayName: "ok", wishlist: "x".repeat(601) }, { displayName: "ok", rsvp: "maybe" }]) {
      expect((await putMe(req("PUT", "/api/me", bad), undefined)).status).toBe(400);
    }
  });

  it("validates event settings", async () => {
    const { organizer } = await setup(3);
    signInAs(organizer);
    for (const bad of [{ ...validEvent, exchangeTime: "25:00" }, { ...validEvent, exchangeDate: "tomorrow" }, { ...validEvent, title: "" }]) {
      expect((await putAdminEvent(req("PUT", "/api/admin/event", bad), undefined)).status).toBe(400);
    }
    expect((await putAdminEvent(req("PUT", "/api/admin/event", { ...validEvent, exchangeDate: "" }), undefined)).status).toBe(200);
  });
});
