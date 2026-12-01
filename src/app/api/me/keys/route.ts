import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { isE2E } from "@/lib/env";
import { keysBodySchema } from "@/lib/validation";

/** Set or replace my key pair (new or forgotten passphrase). Only while sign-up is open, never after a draw. */
export const PUT = api(async (req) => {
  const user = await requireUser();
  if (!isE2E()) throw new HttpError(404, "The encrypted draw is not turned on.");
  const { publicKey, encryptedKey } = await readBody(req, keysBodySchema);
  const participant = await requireParticipant(user.id);
  const event = await getEvent();
  if (event.stage !== "open") {
    throw new HttpError(409, "Keys can only change before the draw. Ask the organizer to reset the draw first.");
  }
  await prisma.participant.update({ where: { id: participant.id }, data: { publicKey, encryptedKey } });
  return json({ ok: true });
});
