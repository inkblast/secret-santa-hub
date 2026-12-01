import { prisma } from "@/lib/db";
import { api, HttpError, json } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { issueCode } from "@/lib/codes";

async function findPerson(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, participant: { select: { id: true } } } });
  if (!user || user.role !== "participant") throw new HttpError(404, "That person is no longer on the list.");
  return user;
}

/**
 * Reissue a person's code (lost device or code). It replaces any unused code and signs them out everywhere,
 * so a takeover is visible to the person: they get signed out.
 */
export const POST = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  await requireOrganizer();
  const user = await findPerson((await ctx.params).id);
  await prisma.session.deleteMany({ where: { userId: user.id } });
  const code = await issueCode(user.id);
  return json({ name: user.name, code });
});

/** Remove a person from the list. Only possible before they have joined; joined people are removed from the people table. */
export const DELETE = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  await requireOrganizer();
  const user = await findPerson((await ctx.params).id);
  if (user.participant) throw new HttpError(409, "This person has already joined. Remove them from the people table instead.");
  await prisma.user.delete({ where: { id: user.id } });
  return json({ ok: true });
});
