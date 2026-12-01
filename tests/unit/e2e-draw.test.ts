import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ getSession: vi.fn(), startSession: vi.fn(), endSession: vi.fn() }));

import { prisma } from "@/lib/db";
import { drawRing } from "@/lib/draw";
import { decryptWith, encryptFor, generateKeyBundle, unlockPrivateKey, PBKDF2_ITERATIONS } from "@/lib/e2e-crypto";
import { makeUser, req, resetDb, signInAs } from "./helpers";
import { GET as getState } from "@/app/api/state/route";
import { PUT as putMe } from "@/app/api/me/route";
import { PUT as putKeys } from "@/app/api/me/keys/route";
import { POST as postGiftee } from "@/app/api/me/giftee/route";
import { POST as postCard } from "@/app/api/me/giftee/card/route";
import { POST as postDraw } from "@/app/api/admin/draw/route";
import { POST as postDrawE2E } from "@/app/api/admin/draw/e2e/route";

const ITER = 2000; // fast key derivation for tests; one test below uses the real 600,000

type Person = Awaited<ReturnType<typeof makeUser>>;

async function setup(n = 4) {
  await resetDb();
  const people: Person[] = [];
  for (let i = 0; i < n; i++) people.push(await makeUser(`User${i}`));
  const organizer = await makeUser("Organizer");
  const everyone = [...people, organizer];
  const pass = new Map<string, string>();
  for (const p of everyone) {
    const passphrase = `pass-${p.email}`;
    pass.set(p.participant!.id, passphrase);
    const bundle = await generateKeyBundle(passphrase, ITER);
    await prisma.participant.update({ where: { id: p.participant!.id }, data: { publicKey: bundle.publicKey as object, encryptedKey: bundle.encryptedKey } });
  }
  return { people, organizer, everyone, pass };
}

/** What the organizer's browser does. */
async function browserDraw(everyone: Person[]) {
  const rows = await prisma.participant.findMany({ select: { id: true, team: true, publicKey: true } });
  const pairs = drawRing(rows.map((r) => ({ id: r.id, team: r.team })));
  const key = new Map(rows.map((r) => [r.id, r.publicKey as JsonWebKey]));
  return Promise.all(pairs.map(async (p) => ({ giverId: p.giver, ciphertext: await encryptFor(key.get(p.giver)!, p.receiver) })));
}

beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_E2E_DRAW", "true"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("crypto", () => {
  it("round-trips, rejects a wrong passphrase, and uses the spec's 600,000 PBKDF2 iterations by default", async () => {
    expect(PBKDF2_ITERATIONS).toBe(600_000);
    const b = await generateKeyBundle("correct horse battery");
    expect(JSON.parse(b.encryptedKey).i).toBe(600_000);
    const ct = await encryptFor(b.publicKey, "participant-id-123");
    expect(ct).not.toContain("participant-id-123");
    expect(await decryptWith(await unlockPrivateKey(b.encryptedKey, "correct horse battery"), ct)).toBe("participant-id-123");
    await expect(unlockPrivateKey(b.encryptedKey, "wrong passphrase")).rejects.toThrow();
  }, 30_000);

  it("produces different ciphertext each time (OAEP is randomised)", async () => {
    const b = await generateKeyBundle("passphrase-1", ITER);
    expect(await encryptFor(b.publicKey, "x")).not.toBe(await encryptFor(b.publicKey, "x"));
  });
});

describe("encrypted draw", () => {
  it("stores only ciphertext; each person decrypts a different giftee that is not themselves", async () => {
    const { organizer, everyone, pass } = await setup(4);
    signInAs(organizer);
    const assignments = await browserDraw(everyone);
    const res = await postDrawE2E(req("POST", "/api/admin/draw/e2e", { assignments }), undefined);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 5 });

    const rows = await prisma.assignment.findMany();
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.receiverParticipantId).toBeNull(); // the database never learns who has whom
      expect(r.ciphertext).toBeTruthy();
    }

    const seen = new Set<string>();
    for (const p of everyone) {
      signInAs(p);
      const g = await postGiftee(req("POST", "/api/me/giftee"), undefined);
      const body = await g.json();
      expect(body.encrypted).toBe(true);
      const key = await unlockPrivateKey(body.encryptedKey, pass.get(p.participant!.id)!);
      const id = await decryptWith(key, body.ciphertext);
      expect(id).not.toBe(p.participant!.id);
      seen.add(id);
      const card = await (await postCard(req("POST", "/api/me/giftee/card", { participantId: id }), undefined)).json();
      expect(card.giftee.displayName).toBeTruthy();
      // Someone else's passphrase cannot open my ciphertext.
      const other = everyone.find((o) => o !== p)!;
      await expect(unlockPrivateKey(body.encryptedKey, pass.get(other.participant!.id)!)).rejects.toThrow();
    }
    expect(seen.size).toBe(5);
  });

  it("refuses the plaintext server draw, and the encrypted route when the mode is off", async () => {
    const { organizer, everyone } = await setup(3);
    signInAs(organizer);
    expect((await postDraw(req("POST", "/api/admin/draw"), undefined)).status).toBe(409);
    const assignments = await browserDraw(everyone);
    vi.stubEnv("NEXT_PUBLIC_E2E_DRAW", "false");
    expect((await postDrawE2E(req("POST", "/api/admin/draw/e2e", { assignments }), undefined)).status).toBe(404);
  });

  it("rejects a draw that does not cover every participant exactly once", async () => {
    const { organizer, everyone } = await setup(3);
    signInAs(organizer);
    const full = await browserDraw(everyone);
    for (const bad of [full.slice(1), [...full.slice(1), full[1]], [...full.slice(1), { ...full[0], giverId: "nobody" }]]) {
      expect((await postDrawE2E(req("POST", "/api/admin/draw/e2e", { assignments: bad }), undefined)).status).toBeGreaterThanOrEqual(400);
    }
    expect(await prisma.assignment.count()).toBe(0);
    expect((await prisma.event.findUnique({ where: { id: "event" } }))!.stage).toBe("open");
  });

  it("only the organizer may submit a draw", async () => {
    const { people, everyone } = await setup(3);
    signInAs(people[0]);
    const assignments = await browserDraw(everyone);
    expect((await postDrawE2E(req("POST", "/api/admin/draw/e2e", { assignments }), undefined)).status).toBe(403);
  });

  it("state exposes public keys to the organizer only, and never ciphertext or private keys", async () => {
    const { people, organizer, everyone } = await setup(3);
    signInAs(organizer);
    await postDrawE2E(req("POST", "/api/admin/draw/e2e", { assignments: await browserDraw(everyone) }), undefined);
    const adminState = await (await getState(req("GET", "/api/state"), undefined)).json();
    expect(adminState.e2e).toBe(true);
    expect(adminState.admin.people.every((p: { publicKey: unknown }) => p.publicKey)).toBe(true);
    const cts = (await prisma.assignment.findMany()).map((a) => a.ciphertext!);
    const keys = (await prisma.participant.findMany()).map((p) => p.encryptedKey!);
    signInAs(people[0]);
    const text = JSON.stringify(await (await getState(req("GET", "/api/state"), undefined)).json());
    for (const secret of [...cts, ...keys]) expect(text).not.toContain(secret);
    expect(JSON.parse(text).admin).toBeNull();
    expect(JSON.parse(text).me.hasKey).toBe(true);
  });

  it("requires keys to join in this mode, and keys cannot change after the draw", async () => {
    await resetDb();
    const fresh = await makeUser("Fresh", { participant: false });
    signInAs(fresh);
    expect((await putMe(req("PUT", "/api/me", { displayName: "Fresh" }), undefined)).status).toBe(400);
    const b = await generateKeyBundle("a-good-passphrase", ITER);
    const ok = await putMe(req("PUT", "/api/me", { displayName: "Fresh", publicKey: b.publicKey, encryptedKey: b.encryptedKey }), undefined);
    expect(ok.status).toBe(200);
    const b2 = await generateKeyBundle("another-passphrase", ITER);
    expect((await putKeys(req("PUT", "/api/me/keys", b2), undefined)).status).toBe(200);
    await prisma.event.update({ where: { id: "event" }, data: { stage: "drawn" } });
    expect((await putKeys(req("PUT", "/api/me/keys", b2), undefined)).status).toBe(409);
  });

  it("the card endpoint is unavailable when the mode is off", async () => {
    const { people } = await setup(3);
    vi.stubEnv("NEXT_PUBLIC_E2E_DRAW", "false");
    signInAs(people[0]);
    expect((await postCard(req("POST", "/api/me/giftee/card", { participantId: "x" }), undefined)).status).toBe(404);
  });
});
