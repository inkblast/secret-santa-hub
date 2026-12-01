import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { planBodySchema } from "@/lib/validation";
import { EVENT_ID } from "@/lib/defaults";

/** Lock or update the plan ({action:"lock"}) or reopen voting ({action:"reopen"}). */
export const PUT = api(async (req) => {
  await requireOrganizer();
  const body = await readBody(req, planBodySchema);

  if (body.action === "reopen") {
    await prisma.event.update({ where: { id: EVENT_ID }, data: { finalOptionId: null, finalDetails: Prisma.DbNull } });
    return json({ ok: true });
  }

  const option = await prisma.option.findUnique({ where: { id: body.optionId }, select: { id: true } });
  if (!option) throw new HttpError(404, "That option no longer exists. Reload and choose again.");
  await prisma.event.update({
    where: { id: EVENT_ID },
    data: {
      finalOptionId: option.id,
      finalDetails: { venue: body.venue, address: body.address, timings: body.timings },
    },
  });
  return json({ ok: true });
});
