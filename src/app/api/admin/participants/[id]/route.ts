import { prisma } from "@/lib/db";
import { api, HttpError, json } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { getEvent } from "@/lib/event";

export const DELETE = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  await requireOrganizer();
  const { id } = await ctx.params;
  const event = await getEvent();
  if (event.stage === "drawn") throw new HttpError(409, "People cannot be removed after the draw. Reset the draw first.");
  // The vote goes with the participant (cascade).
  const { count } = await prisma.participant.deleteMany({ where: { id } });
  if (count === 0) throw new HttpError(404, "That person has already been removed.");
  return json({ ok: true });
});
