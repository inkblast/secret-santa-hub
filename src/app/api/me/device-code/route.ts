import { prisma } from "@/lib/db";
import { api, HttpError, json } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { issueCode } from "@/lib/codes";
import { rateLimit } from "@/lib/rate-limit";

/** A signed-in person makes their own one-time code for another device. The organizer never sees it. */
export const POST = api(async () => {
  const user = await requireUser();
  if (user.isOrganizer) throw new HttpError(409, "Organizers sign in with the organizer code on every device.");
  const limit = await rateLimit(`device-code:${user.id}`, 5, 3600);
  if (!limit.ok) throw new HttpError(429, "Too many codes. Try again in a while.");
  const exists = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } });
  if (!exists) throw new HttpError(401, "Sign in to continue.");
  return json({ code: await issueCode(user.id) });
});
