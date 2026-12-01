import { prisma } from "@/lib/db";
import { api, HttpError, json } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { rateLimit } from "@/lib/rate-limit";
import { getEvent } from "@/lib/event";

export const dynamic = "force-dynamic";

/**
 * The only place an assignment is read, and only for the signed-in giver. Nothing here is logged.
 * Server draw: returns the giftee's gift fields (never an id).
 * Encrypted draw: returns the ciphertext and my encrypted private key; the browser decrypts both.
 */
export const POST = api(async () => {
  const user = await requireUser();
  const limit = await rateLimit(`unwrap:${user.id}`, 30, 10 * 60);
  if (!limit.ok) throw new HttpError(429, `Too many tries. Wait ${Math.ceil(limit.retryAfterSec / 60)} minute(s) and try again.`);

  const participant = await requireParticipant(user.id);
  const event = await getEvent();
  if (event.stage !== "drawn") throw new HttpError(409, "The draw has not happened yet.");

  const assignment = await prisma.assignment.findUnique({
    where: { giverParticipantId: participant.id },
    select: {
      ciphertext: true,
      receiver: { select: { displayName: true, team: true, wishlist: true, loves: true, avoid: true } },
    },
  });
  const none = new HttpError(404, "You do not have a giftee yet. Ask the organizer to run the draw again.");
  if (!assignment) throw none;

  if (assignment.ciphertext) {
    return json({ encrypted: true, ciphertext: assignment.ciphertext, encryptedKey: participant.encryptedKey });
  }
  if (!assignment.receiver) throw none;
  return json({ giftee: assignment.receiver });
});
