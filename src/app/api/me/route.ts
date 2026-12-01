import { prisma } from "@/lib/db";
import { api, HttpError, json, readBody } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { getEvent } from "@/lib/event";
import { isE2E } from "@/lib/env";
import { encryptedKeySchema, profileSchema, publicKeySchema } from "@/lib/validation";

const SELECT = {
  id: true, displayName: true, team: true, wishlist: true, loves: true,
  avoid: true, dietary: true, rsvp: true, giftReady: true,
} as const;

export const PUT = api(async (req) => {
  const user = await requireUser();
  const { publicKey, encryptedKey, ...data } = await readBody(req, profileSchema);
  const event = await getEvent();
  const existing = await prisma.participant.findUnique({ where: { userId: user.id }, select: { id: true } });

  if (!existing && event.stage === "drawn") {
    throw new HttpError(409, "Sign-up is closed. Ask the organizer to reset the draw if you still want to join.");
  }

  if (!existing) {
    // Encrypted draw: a new profile must come with a key pair made in the browser.
    const keys = isE2E()
      ? {
          publicKey: publicKeySchema.safeParse(publicKey),
          encryptedKey: encryptedKeySchema.safeParse(encryptedKey),
        }
      : null;
    if (keys && (!keys.publicKey.success || !keys.encryptedKey.success)) {
      throw new HttpError(400, "Choose a passphrase of at least 8 characters so your keys can be created.");
    }
    const created = await prisma.participant.create({
      data: {
        userId: user.id,
        ...data,
        ...(keys && keys.publicKey.success && keys.encryptedKey.success
          ? { publicKey: keys.publicKey.data, encryptedKey: keys.encryptedKey.data }
          : {}),
      },
      select: SELECT,
    });
    return json({ me: created });
  }

  const saved = await prisma.participant.update({ where: { userId: user.id }, data, select: SELECT });
  return json({ me: saved });
});
