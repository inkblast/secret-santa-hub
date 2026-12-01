import { z } from "zod";
import { dayNumber, isValidTime } from "./dates";

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);

export const RSVP_VALUES = ["in_person", "remote", "unsure"] as const;
export const rsvpSchema = z.enum(RSVP_VALUES, { message: "Choose in person, remote or not sure." });

export const profileSchema = z.object({
  // Only used when the encrypted draw is on, and only when creating a profile.
  publicKey: z.unknown().optional(),
  encryptedKey: z.unknown().optional(),
  displayName: z.string().trim().min(1, "Enter a display name.").max(60, "Keep your name under 60 characters."),
  team: text(60).default(""),
  wishlist: text(600).default(""),
  loves: text(300).default(""),
  avoid: text(300).default(""),
  dietary: text(200).default(""),
  rsvp: rsvpSchema.default("in_person"),
});

export const rsvpBodySchema = z.object({ rsvp: rsvpSchema });
export const readyBodySchema = z.object({ ready: z.boolean() });
export const voteBodySchema = z.object({ optionId: z.string().trim().min(1).max(100) });

const dateField = z
  .string()
  .trim()
  .refine((v) => v === "" || dayNumber(v) !== null, "Enter the date as YYYY-MM-DD.");

const pairSchema = z.tuple([z.string().max(100), z.string().max(100)]);

export const eventBodySchema = z.object({
  title: z.string().trim().min(1, "Enter an event title.").max(80),
  exchangeDate: dateField,
  exchangeTime: z.string().trim().refine(isValidTime, "Enter the time as HH:mm, for example 15:00."),
  budget: text(80),
  note: text(500),
  excludedPairs: z.array(pairSchema).max(200).optional(),
  avoidSameTeam: z.boolean().optional(),
});

export const optionsBodySchema = z.object({
  options: z
    .array(
      z.object({
        id: z.string().trim().max(100).optional(),
        label: z.string().trim().min(1, "Every option needs a name.").max(60),
        description: text(200).default(""),
      }),
    )
    .min(2, "Keep at least two options.")
    .max(10, "Use ten options or fewer."),
});

export const planBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("lock"),
    optionId: z.string().trim().min(1, "Choose an option."),
    venue: z.string().trim().min(1, "Enter the venue.").max(120),
    address: text(240),
    timings: text(300),
  }),
  z.object({ action: z.literal("reopen") }),
]);

export const settingsSchema = z.object({
  excludedPairs: z.array(pairSchema).catch([]).default([]),
  avoidSameTeam: z.boolean().catch(false).default(false),
});
export type EventSettings = z.infer<typeof settingsSchema>;

export function parseSettings(raw: unknown): EventSettings {
  const parsed = settingsSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : { excludedPairs: [], avoidSameTeam: false };
}

export const planDetailsSchema = z.object({
  venue: z.string().default(""),
  address: z.string().default(""),
  timings: z.string().default(""),
});
export type PlanDetails = z.infer<typeof planDetailsSchema>;

export function parsePlanDetails(raw: unknown): PlanDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const p = planDetailsSchema.safeParse(raw);
  return p.success ? p.data : null;
}

export const invitesBodySchema = z.object({
  names: z.array(z.string().trim().min(1, "Enter at least one name.").max(60, "Keep each name under 60 characters.")).min(1, "Enter at least one name.").max(200, "Add at most 200 people at a time."),
});

// ---- Encrypted-draw mode ----

export const publicKeySchema = z
  .object({
    kty: z.literal("RSA"),
    n: z.string().min(300).max(600),
    e: z.string().min(1).max(12),
  })
  .transform((k) => ({ kty: k.kty, n: k.n, e: k.e, alg: "RSA-OAEP-256", ext: true }));

export const encryptedKeySchema = z.string().min(20).max(6000);

export const keysBodySchema = z.object({ publicKey: publicKeySchema, encryptedKey: encryptedKeySchema });

export const e2eDrawBodySchema = z.object({
  assignments: z
    .array(z.object({ giverId: z.string().min(1).max(100), ciphertext: z.string().min(100).max(1000) }))
    .min(3)
    .max(500),
});

export const gifteeCardBodySchema = z.object({ participantId: z.string().min(1).max(100) });
