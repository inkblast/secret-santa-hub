export type OrganizerEntry = { name: string; code: string; email: string };

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "organizer";

/** Synthetic address used as the organizer's unique user key. Nothing is ever sent to it. */
export const organizerEmailFor = (name: string) => `organizer+${slug(name)}@invite.local`;

export const MIN_ORGANIZER_CODE = 8;

/**
 * ORGANIZER_CODES="Alex=first-secret-code,Sam=second-secret-code"
 * Each entry is a name and a secret code (at least 8 characters). Entries that do not fit are ignored.
 */
export function organizerEntries(): OrganizerEntry[] {
  return (process.env.ORGANIZER_CODES ?? "")
    .split(",")
    .map((part) => {
      const i = part.indexOf("=");
      if (i < 1) return null;
      const name = part.slice(0, i).trim();
      const code = part.slice(i + 1).trim();
      if (!name || code.length < MIN_ORGANIZER_CODE) return null;
      return { name, code, email: organizerEmailFor(name) };
    })
    .filter((e): e is OrganizerEntry => e !== null);
}

/** Organizer status is re-checked against the env var on every request, so removing an entry revokes it. */
export function isOrganizerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return organizerEntries().some((o) => o.email === e);
}

/** Optional hardening: the draw runs in the organizer's browser and assignments are end-to-end encrypted. */
export function isE2E(): boolean {
  return process.env.NEXT_PUBLIC_E2E_DRAW === "true";
}
