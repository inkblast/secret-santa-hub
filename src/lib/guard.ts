import { auth } from "@/auth";
import { prisma } from "./db";
import { isEmailAllowed, isOrganizerEmail } from "./env";
import { HttpError } from "./http";

export type AuthedUser = { id: string; email: string; isOrganizer: boolean };

export async function requireUser(): Promise<AuthedUser> {
  const session = await auth();
  const id = session?.user?.id;
  const email = session?.user?.email;
  if (!id || !email) throw new HttpError(401, "Sign in to continue.");
  if (!isEmailAllowed(email)) throw new HttpError(403, "This email address is not allowed to use this site.");
  return { id, email, isOrganizer: isOrganizerEmail(email) };
}

/** Checked on every /api/admin/* call; the UI hiding the tab is not authorisation. */
export async function requireOrganizer(): Promise<AuthedUser> {
  const user = await requireUser();
  if (!user.isOrganizer) throw new HttpError(403, "Only the organizer can do this.");
  return user;
}

export async function requireParticipant(userId: string) {
  const participant = await prisma.participant.findUnique({ where: { userId } });
  if (!participant) throw new HttpError(409, "Join the exchange first.");
  return participant;
}
