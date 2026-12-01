import { prisma } from "./db";
import { DEFAULT_EVENT, DEFAULT_OPTIONS, EVENT_ID } from "./defaults";

/** Returns the single Event row, creating it (and the default options) if the seed has not run. */
export async function getEvent() {
  const existing = await prisma.event.findUnique({ where: { id: EVENT_ID } });
  if (existing) return existing;
  return seedEvent();
}

export async function seedEvent() {
  const event = await prisma.event.upsert({
    where: { id: EVENT_ID },
    update: {},
    create: { ...DEFAULT_EVENT, settings: {} },
  });
  if ((await prisma.option.count()) === 0) {
    await prisma.option.createMany({ data: DEFAULT_OPTIONS.map((o) => ({ ...o })) });
  }
  return event;
}

export const toDateString = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
