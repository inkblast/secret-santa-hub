import { prisma } from "@/lib/db";
import { api, json } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { EVENT_ID } from "@/lib/defaults";

/** Deletes all assignments, clears every gift-ready flag and reopens sign-up. */
export const POST = api(async () => {
  await requireOrganizer();
  await prisma.$transaction([
    prisma.assignment.deleteMany({}),
    prisma.participant.updateMany({ data: { giftReady: false } }),
    prisma.event.updateMany({ where: { id: EVENT_ID }, data: { stage: "open", drawnAt: null } }),
  ]);
  return json({ ok: true });
});
