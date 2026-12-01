import { prisma } from "@/lib/db";
import { api, json, readBody } from "@/lib/http";
import { requireOrganizer } from "@/lib/guard";
import { generateCode, hashCode, randomInviteEmail } from "@/lib/codes";
import { invitesBodySchema } from "@/lib/validation";

/** Creates one person per name, each with a one-time sign-in code. The codes are returned once; only hashes are stored. */
export const POST = api(async (req) => {
  await requireOrganizer();
  const { names } = await readBody(req, invitesBodySchema);
  const issued = new Date();
  const invites = names.map((name) => ({ name, code: generateCode() }));
  await prisma.user.createMany({
    data: invites.map((i) => ({
      email: randomInviteEmail(), name: i.name, role: "participant", codeHash: hashCode(i.code), codeIssuedAt: issued,
    })),
  });
  return json({ invites });
});
