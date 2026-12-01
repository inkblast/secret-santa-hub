import { prisma } from "@/lib/db";
import { api, HttpError } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { getEvent, toDateString } from "@/lib/event";
import { buildIcs } from "@/lib/ics";
import { parsePlanDetails } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  await requireUser();
  const event = await getEvent();
  const date = toDateString(event.exchangeDate);
  if (!date) throw new HttpError(404, "The organizer has not set a date yet.");
  const details = parsePlanDetails(event.finalDetails);
  const option = event.finalOptionId
    ? await prisma.option.findUnique({ where: { id: event.finalOptionId }, select: { label: true } })
    : null;
  const location = [details?.venue, details?.address].filter(Boolean).join(", ");
  const description = [option?.label, details?.timings, event.budget && `Budget: ${event.budget}`]
    .filter(Boolean)
    .join("\n");
  const ics = buildIcs({ title: event.title, date, time: event.exchangeTime, location, description });
  if (!ics) throw new HttpError(404, "The date or time is not valid yet.");
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="secret-santa.ics"',
      "Cache-Control": "no-store",
    },
  });
});
