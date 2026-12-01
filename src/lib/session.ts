import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { sha256 } from "./codes";

const MAX_AGE_SEC = 30 * 24 * 60 * 60; // sessions last 30 days

const cookieName = () => (process.env.NODE_ENV === "production" ? "__Host-santa_session" : "santa_session");

export type SessionInfo = { user: { id: string; email: string } };

/** Creates a session row (only the token's hash is stored) and sets the cookie. Call from a server action. */
export async function startSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: { sessionToken: sha256(token), userId, expires: new Date(Date.now() + MAX_AGE_SEC * 1000) },
  });
  (await cookies()).set(cookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
}

export async function getSession(): Promise<SessionInfo | null> {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token) return null;
  const row = await prisma.session.findUnique({
    where: { sessionToken: sha256(token) },
    select: { expires: true, user: { select: { id: true, email: true } } },
  });
  if (!row || row.expires.getTime() <= Date.now()) return null;
  return { user: row.user };
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (token) await prisma.session.deleteMany({ where: { sessionToken: sha256(token) } });
  jar.delete(cookieName());
}
