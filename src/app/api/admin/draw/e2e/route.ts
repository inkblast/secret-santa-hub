import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { isE2E } from "@/lib/env";
import { e2eDrawBodySchema } from "@/lib/validation";
import { EVENT_ID } from "@/lib/defaults";

/**
 * Stores a draw that the organizer's browser computed and encrypted. The server only sees one opaque
 * ciphertext per giver, so it cannot validate the ring; it checks that every participant is covered once.
 * Returns only { count }. Nothing about the body is logged.
 */
export const POST = api(async (req) => {
  await requireOrganizer();
  if (!isE2E()) throw new HttpError(404, "The encrypted draw is not turned on.");
  const { assignments } = await readBody(req, e2eDrawBodySchema);
  await getEvent();

  const count = await prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ stage: string }[]>`
        SELECT "stage" FROM "Event" WHERE "id" = ${EVENT_ID} FOR UPDATE`;
      if (locked[0]?.stage !== "open") throw new HttpError(409, "The draw has already happened.");

      const people = await tx.participant.findMany({ select: { id: true } });
      if (people.length < 3) throw new HttpError(409, "At least 3 people need to join before you can draw.");
      const ids = new Set(people.map((p) => p.id));
      const givers = new Set(assignments.map((a) => a.giverId));
      if (givers.size !== assignments.length || givers.size !== ids.size || [...givers].some((g) => !ids.has(g))) {
        throw new HttpError(409, "The list of people changed while you were drawing. Reload and draw again.");
      }

      await tx.assignment.createMany({
        data: assignments.map((a) => ({ giverParticipantId: a.giverId, ciphertext: a.ciphertext })),
      });
      await tx.event.update({ where: { id: EVENT_ID }, data: { stage: "drawn", drawnAt: new Date() } });
      return assignments.length;
    },
    { timeout: 20_000 },
  );
  return json({ count });
});
