import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { optionsBodySchema } from "@/lib/validation";

/** Replace the option list. Options missing from the list are deleted and their votes cascade away. */
export const PUT = api(async (req) => {
  await requireOrganizer();
  const { options } = await readBody(req, optionsBodySchema);

  await prisma.$transaction(async (tx) => {
    const event = await getEvent();
    const existing = await tx.option.findMany({ select: { id: true } });
    const existingIds = new Set(existing.map((o) => o.id));
    const keepIds = new Set(options.map((o) => o.id).filter((id): id is string => !!id && existingIds.has(id)));

    if (event.finalOptionId && !keepIds.has(event.finalOptionId)) {
      throw new HttpError(409, "The locked plan uses an option you removed. Reopen voting first.");
    }

    const removed = [...existingIds].filter((id) => !keepIds.has(id));
    if (removed.length) await tx.option.deleteMany({ where: { id: { in: removed } } });

    for (const [index, o] of options.entries()) {
      if (o.id && keepIds.has(o.id)) {
        await tx.option.update({
          where: { id: o.id },
          data: { label: o.label, description: o.description, sortOrder: index },
        });
      } else {
        await tx.option.create({ data: { label: o.label, description: o.description, sortOrder: index } });
      }
    }
  });
  return json({ ok: true });
});
