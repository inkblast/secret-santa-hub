import { formatLongDate } from "./dates";

export type AnnouncementInput = {
  title: string;
  exchangeDate: string | null;
  exchangeTime: string;
  budget: string;
  note: string;
  options: { label: string; description: string }[];
  finalOptionLabel: string | null;
  finalDetails: { venue: string; address: string; timings: string } | null;
  siteUrl: string;
};

export const LINK_PLACEHOLDER = "[paste link here]";

export function buildAnnouncement(i: AnnouncementInput): string {
  const lines: string[] = [];
  lines.push(`${i.title}`, "");
  lines.push(`When: ${formatLongDate(i.exchangeDate)}${i.exchangeTime ? `, ${i.exchangeTime}` : ""} (Sri Lanka time)`);
  if (i.budget) lines.push(`Budget: ${i.budget}`);
  if (i.note) lines.push("", i.note);
  lines.push("");
  if (i.finalOptionLabel) {
    lines.push(`Plan: ${i.finalOptionLabel}`);
    if (i.finalDetails?.venue) lines.push(`Venue: ${i.finalDetails.venue}`);
    if (i.finalDetails?.address) lines.push(`Address: ${i.finalDetails.address}`);
    if (i.finalDetails?.timings) lines.push(`Timings: ${i.finalDetails.timings}`);
  } else {
    lines.push("Vote for the party plan:");
    for (const o of i.options) lines.push(`- ${o.label}${o.description ? `: ${o.description}` : ""}`);
  }
  lines.push("", `Open ${LINK_PLACEHOLDER} and sign in with the personal code the organizer sent you. Then join and vote.`);
  const text = lines.join("\n");
  return i.siteUrl ? text.replaceAll(LINK_PLACEHOLDER, i.siteUrl) : text;
}
