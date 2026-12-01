import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ getSession: vi.fn(), startSession: vi.fn(), endSession: vi.fn() }));

import { prisma } from "@/lib/db";
import { generateCode, hashCode, matchOrganizerCode, normalizeCode, redeemInviteCode } from "@/lib/codes";
import { adminCtx, makeUser, req, resetDb, signInAs } from "./helpers";
import { POST as postInvites } from "@/app/api/admin/invites/route";
import { DELETE as deleteInvite, POST as reissueInvite } from "@/app/api/admin/invites/[id]/route";
import { POST as postDeviceCode } from "@/app/api/me/device-code/route";
import { GET as getState } from "@/app/api/state/route";

beforeEach(async () => { await resetDb(); });

describe("codes", () => {
  it("generates readable, unique-looking codes and normalises typing differences", () => {
    const a = generateCode();
    expect(a).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
    expect(a).not.toBe(generateCode());
    expect(normalizeCode(` ${a.toLowerCase().replace("-", " ")} `)).toBe(normalizeCode(a));
    expect(hashCode(a.toLowerCase())).toBe(hashCode(a));
  });

  it("matches organizer codes from the environment, exactly", () => {
    expect(matchOrganizerCode("organizer-secret-code")?.name).toBe("Organizer");
    expect(matchOrganizerCode("  organizer-secret-code ")?.name).toBe("Organizer");
    expect(matchOrganizerCode("Organizer-secret-code")).toBeNull();
    expect(matchOrganizerCode("")).toBeNull();
  });
});

describe("invites", () => {
  it("organizer creates people; codes are returned once and only hashes are stored", async () => {
    const org = await makeUser("Organizer", { participant: false });
    signInAs(org);
    const res = await postInvites(req("POST", "/api/admin/invites", { names: ["Ada", "Ben"] }), undefined);
    const { invites } = await res.json();
    expect(invites).toHaveLength(2);
    const rows = await prisma.user.findMany({ where: { name: { in: ["Ada", "Ben"] } } });
    expect(rows).toHaveLength(2);
    for (const i of invites) {
      expect(JSON.stringify(rows)).not.toContain(i.code);
      expect(JSON.stringify(rows)).not.toContain(normalizeCode(i.code));
    }
  });

  it("a personal code works exactly once, even when two requests race", async () => {
    const org = await makeUser("Organizer", { participant: false });
    signInAs(org);
    const { invites } = await (await postInvites(req("POST", "/api/admin/invites", { names: ["Ada"] }), undefined)).json();
    const code: string = invites[0].code;
    const results = await Promise.all([redeemInviteCode(code), redeemInviteCode(code.toLowerCase())]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await redeemInviteCode(code)).toBeNull();
    expect(await redeemInviteCode("AAAAA-AAAAA")).toBeNull();
    expect(await redeemInviteCode("short")).toBeNull();
  });

  it("reissue replaces the code and signs the person out everywhere", async () => {
    const org = await makeUser("Organizer", { participant: false });
    const ada = await makeUser("Ada", { participant: false });
    await prisma.session.create({ data: { sessionToken: "t1", userId: ada.user.id, expires: new Date(Date.now() + 1e9) } });
    signInAs(org);
    const res = await reissueInvite(req("POST", "/x"), adminCtx(ada.user.id));
    const { code } = await res.json();
    expect(await prisma.session.count({ where: { userId: ada.user.id } })).toBe(0);
    expect((await redeemInviteCode(code))?.id).toBe(ada.user.id);
  });

  it("cannot reissue for, or remove, an organizer; cannot remove someone who has joined", async () => {
    const org = await makeUser("Organizer", { participant: false });
    const joined = await makeUser("Joined");
    signInAs(org);
    expect((await reissueInvite(req("POST", "/x"), adminCtx(org.user.id))).status).toBe(404);
    expect((await deleteInvite(req("DELETE", "/x"), adminCtx(joined.user.id))).status).toBe(409);
    const idle = await makeUser("Idle", { participant: false });
    expect((await deleteInvite(req("DELETE", "/x"), adminCtx(idle.user.id))).status).toBe(200);
  });

  it("participants cannot use invite routes", async () => {
    const ada = await makeUser("Ada");
    signInAs(ada);
    expect((await postInvites(req("POST", "/api/admin/invites", { names: ["X"] }), undefined)).status).toBe(403);
    expect((await reissueInvite(req("POST", "/x"), adminCtx(ada.user.id))).status).toBe(403);
    expect((await deleteInvite(req("DELETE", "/x"), adminCtx(ada.user.id))).status).toBe(403);
  });

  it("a person can make their own device code; the organizer cannot", async () => {
    const ada = await makeUser("Ada");
    signInAs(ada);
    const { code } = await (await postDeviceCode(req("POST", "/api/me/device-code"), undefined)).json();
    expect((await redeemInviteCode(code))?.id).toBe(ada.user.id);
    const org = await makeUser("Organizer", { participant: false });
    signInAs(org);
    expect((await postDeviceCode(req("POST", "/api/me/device-code"), undefined)).status).toBe(409);
  });

  it("the organizer's roster shows status but never a code or hash; participants get no roster", async () => {
    const org = await makeUser("Organizer", { participant: false });
    signInAs(org);
    const { invites } = await (await postInvites(req("POST", "/api/admin/invites", { names: ["Ada"] }), undefined)).json();
    const text = JSON.stringify(await (await getState(req("GET", "/api/state"), undefined)).json());
    expect(text).toContain('"status":"invited"');
    expect(text).not.toContain(invites[0].code);
    expect(text).not.toContain(hashCode(invites[0].code));
    const ada = await makeUser("Adaa");
    signInAs(ada);
    expect((await (await getState(req("GET", "/api/state"), undefined)).json()).admin).toBeNull();
  });

  it("organizer status follows the environment on every request", async () => {
    const org = await makeUser("Organizer", { participant: false });
    signInAs(org);
    expect((await postInvites(req("POST", "/api/admin/invites", { names: ["A"] }), undefined)).status).toBe(200);
    vi.stubEnv("ORGANIZER_CODES", "");
    expect((await postInvites(req("POST", "/api/admin/invites", { names: ["B"] }), undefined)).status).toBe(403);
    vi.unstubAllEnvs();
  });
});
