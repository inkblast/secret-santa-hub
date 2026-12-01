import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { readyBodySchema } from "@/lib/validation";

export const POST = api(async (req) => {
  const user = await requireUser();
  const { ready } = await readBody(req, readyBodySchema);
  const participant = await requireParticipant(user.id);
  const event = await getEvent();
  if (event.stage !== "drawn") throw new HttpError(409, "You can mark your gift as ready after the draw.");
  await prisma.participant.update({ where: { id: participant.id }, data: { giftReady: ready } });
  return json({ giftReady: ready });
});
