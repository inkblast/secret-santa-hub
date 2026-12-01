import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { voteBodySchema } from "@/lib/validation";

export const PUT = api(async (req) => {
  const user = await requireUser();
  const { optionId } = await readBody(req, voteBodySchema);
  const participant = await requireParticipant(user.id);
  const event = await getEvent();
  if (event.finalOptionId) throw new HttpError(409, "Voting is closed because the plan is locked.");
  const option = await prisma.option.findUnique({ where: { id: optionId }, select: { id: true } });
  if (!option) throw new HttpError(404, "That option no longer exists. Reload to see the current options.");
  await prisma.vote.upsert({
    where: { participantId: participant.id },
    create: { participantId: participant.id, optionId },
    update: { optionId },
  });
  return json({ optionId });
});
