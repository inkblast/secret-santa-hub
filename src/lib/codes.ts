import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { organizerEntries, type OrganizerEntry } from "./env";

// No I, L, O, 0 or 1, so codes survive being read aloud or typed from a chat message.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 10; // 31^10, about 49 bits

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Fresh random code, shown as XXXXX-XXXXX. */
export function generateCode(): string {
  let raw = "";
  for (let i = 0; i < CODE_LENGTH; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/** Case, spaces and dashes do not matter when typing a code. */
export const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const hashCode = (display: string) => sha256(normalizeCode(display));

/** Give a user a new one-time code (replacing any older one). Only the hash is stored. */
export async function issueCode(userId: string): Promise<string> {
  const code = generateCode();
  await prisma.user.update({ where: { id: userId }, data: { codeHash: hashCode(code), codeIssuedAt: new Date() } });
  return code;
}

/** Consumes the code: it works exactly once, even if two requests race. */
export async function redeemInviteCode(input: string): Promise<{ id: string } | null> {
  if (normalizeCode(input).length !== CODE_LENGTH) return null;
  const hash = hashCode(input);
  const user = await prisma.user.findUnique({ where: { codeHash: hash }, select: { id: true } });
  if (!user) return null;
  const { count } = await prisma.user.updateMany({ where: { id: user.id, codeHash: hash }, data: { codeHash: null } });
  return count === 1 ? user : null;
}

/** Constant-time match against the organizer codes from the environment. Organizer codes are reusable. */
export function matchOrganizerCode(input: string): OrganizerEntry | null {
  const given = createHash("sha256").update(input.trim()).digest();
  let found: OrganizerEntry | null = null;
  for (const entry of organizerEntries()) {
    const want = createHash("sha256").update(entry.code).digest();
    if (timingSafeEqual(given, want)) found = entry;
  }
  return found;
}

export async function ensureOrganizerUser(entry: OrganizerEntry): Promise<{ id: string }> {
  return prisma.user.upsert({
    where: { email: entry.email },
    update: { role: "organizer", name: entry.name },
    create: { email: entry.email, name: entry.name, role: "organizer" },
    select: { id: true },
  });
}

export const randomInviteEmail = () => `invite+${randomBytes(8).toString("hex")}@invite.local`;
