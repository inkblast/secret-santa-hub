import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { rateLimit } from "@/lib/rate-limit";
import { getEvent } from "@/lib/event";
import { isE2E } from "@/lib/env";
import { gifteeCardBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Encrypted draw only. After decrypting the ciphertext, the browser asks for that person's gift fields.
 * The server cannot tell whether the id is really the caller's giftee (it never learns the pairing), so any
 * signed-in participant can read these gift fields for a known id. Nothing is logged and no id is put in a URL.
 */
export const POST = api(async (req) => {
  const user = await requireUser();
  if (!isE2E()) throw new HttpError(404, "The encrypted draw is not turned on.");
  const limit = await rateLimit(`unwrap:${user.id}`, 30, 10 * 60);
  if (!limit.ok) throw new HttpError(429, `Too many tries. Wait ${Math.ceil(limit.retryAfterSec / 60)} minute(s) and try again.`);
  const { participantId } = await readBody(req, gifteeCardBodySchema);
  await requireParticipant(user.id);
  const event = await getEvent();
  if (event.stage !== "drawn") throw new HttpError(409, "The draw has not happened yet.");
  const giftee = await prisma.participant.findUnique({
    where: { id: participantId },
    select: { displayName: true, team: true, wishlist: true, loves: true, avoid: true },
  });
  if (!giftee) throw new HttpError(404, "That person is no longer in the exchange. Ask the organizer to reset the draw.");
  return json({ giftee });
});
