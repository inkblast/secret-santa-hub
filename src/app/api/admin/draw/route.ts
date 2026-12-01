import { prisma } from "@/lib/db";
import { api, HttpError, json } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { isE2E } from "@/lib/env";
import { DrawError, MIN_PARTICIPANTS, drawRing } from "@/lib/draw";
import { getEvent } from "@/lib/event";
import { parseSettings } from "@/lib/validation";
import { EVENT_ID } from "@/lib/defaults";

/**
 * Runs the draw in one transaction. Returns only { count }.
 * No request data, assignment rows or error details are logged.
 */
export const POST = api(async () => {
  await requireOrganizer();
  if (isE2E()) throw new HttpError(409, "This site uses the encrypted draw. Run it from the Organizer tab in your browser.");
  await getEvent(); // make sure the single Event row exists

  try {
    const count = await prisma.$transaction(
      async (tx) => {
        // Lock the event row so two organizers cannot draw at once; the loser sees stage = drawn.
        const locked = await tx.$queryRaw<{ stage: string; settings: unknown }[]>`
          SELECT "stage", "settings" FROM "Event" WHERE "id" = ${EVENT_ID} FOR UPDATE`;
        if (locked[0]?.stage !== "open") throw new HttpError(409, "The draw has already happened.");

        const people = await tx.participant.findMany({ select: { id: true, team: true } });
        if (people.length < MIN_PARTICIPANTS) {
          throw new HttpError(409, `At least ${MIN_PARTICIPANTS} people need to join before you can draw.`);
        }

        const settings = parseSettings(locked[0].settings);
        const pairs = drawRing(people, settings);

        await tx.assignment.createMany({
          data: pairs.map((p) => ({ giverParticipantId: p.giver, receiverParticipantId: p.receiver })),
        });
        await tx.event.update({ where: { id: EVENT_ID }, data: { stage: "drawn", drawnAt: new Date() } });
        return pairs.length;
      },
      { timeout: 20_000 },
    );
    return json({ count });
  } catch (err) {
    if (err instanceof DrawError) throw new HttpError(422, err.message);
    throw err;
  }
});
