export function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export function organizerEmails(): string[] {
  return parseList(process.env.ORGANIZER_EMAILS);
}

export function allowedDomains(): string[] {
  return parseList(process.env.ALLOWED_EMAIL_DOMAINS);
}

export function isOrganizerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return organizerEmails().includes(email.trim().toLowerCase());
}

/** Allowed = listed organizer, or an address on one of the allowed domains. */
export function isEmailAllowed(email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  if (isOrganizerEmail(e)) return true;
  const at = e.lastIndexOf("@");
  if (at < 1) return false;
  return allowedDomains().includes(e.slice(at + 1));
}

/** Optional hardening: the draw runs in the organizer's browser and assignments are end-to-end encrypted. */
export function isE2E(): boolean {
  return process.env.NEXT_PUBLIC_E2E_DRAW === "true";
}
