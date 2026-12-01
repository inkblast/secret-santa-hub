import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { eventBodySchema, parseSettings } from "@/lib/validation";
import { EVENT_ID } from "@/lib/defaults";

export const PUT = api(async (req) => {
  await requireOrganizer();
  const body = await readBody(req, eventBodySchema);
  const event = await getEvent();

  const touchesDrawRules = body.excludedPairs !== undefined || body.avoidSameTeam !== undefined;
  if (touchesDrawRules && event.stage === "drawn") {
    throw new HttpError(409, "Draw rules can only change before the draw. Reset the draw first.");
  }

  const current = parseSettings(event.settings);
  const settings = {
    excludedPairs: body.excludedPairs ?? current.excludedPairs,
    avoidSameTeam: body.avoidSameTeam ?? current.avoidSameTeam,
  };

  await prisma.event.update({
    where: { id: EVENT_ID },
    data: {
      title: body.title,
      exchangeDate: body.exchangeDate ? new Date(`${body.exchangeDate}T00:00:00.000Z`) : null,
      exchangeTime: body.exchangeTime,
      budget: body.budget,
      note: body.note,
      settings: settings as Prisma.InputJsonValue,
    },
  });
  return json({ ok: true });
});
