import { prisma } from "@/lib/db";
import { api, json, readBody } from "@/lib/http";
import { requireParticipant, requireUser } from "@/lib/guard";
import { rsvpBodySchema } from "@/lib/validation";

export const PUT = api(async (req) => {
  const user = await requireUser();
  const { rsvp } = await readBody(req, rsvpBodySchema);
  const participant = await requireParticipant(user.id);
  await prisma.participant.update({ where: { id: participant.id }, data: { rsvp } });
  return json({ rsvp });
});
