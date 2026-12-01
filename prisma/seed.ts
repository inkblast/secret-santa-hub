import { PrismaClient } from "@prisma/client";
import { DEFAULT_EVENT, DEFAULT_OPTIONS } from "../src/lib/defaults";

const prisma = new PrismaClient();

async function main() {
  await prisma.event.upsert({
    where: { id: DEFAULT_EVENT.id },
    update: {},
    create: { ...DEFAULT_EVENT, settings: {} },
  });
  if ((await prisma.option.count()) === 0) {
    await prisma.option.createMany({ data: DEFAULT_OPTIONS.map((o) => ({ ...o })) });
  }
  console.log("Seeded the event and default options.");
}

main().finally(() => prisma.$disconnect());
