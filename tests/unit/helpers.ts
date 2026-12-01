import { vi } from "vitest";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { seedEvent } from "@/lib/event";

export const ORIGIN = "http://localhost:3000";

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Assignment","Vote","Participant","Session","Account","User","Option","Event","RateLimit" RESTART IDENTITY CASCADE',
  );
  await seedEvent();
}

export async function makeUser(name: string, opts: { participant?: boolean; team?: string } = {}) {
  const email = `${name.toLowerCase()}@example.test`;
  const user = await prisma.user.create({ data: { email } });
  const participant =
    opts.participant === false
      ? null
      : await prisma.participant.create({
          data: { userId: user.id, displayName: name, team: opts.team ?? "", wishlist: `${name} wishlist`, dietary: `${name} diet` },
        });
  return { user, participant, email };
}

export function signInAs(who: { user: { id: string }; email: string } | null) {
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(
    who ? { user: { id: who.user.id, email: who.email }, expires: "2999-01-01" } : null,
  );
}

export function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const adminCtx = (id = "x") => ({ params: Promise.resolve({ id }) });
