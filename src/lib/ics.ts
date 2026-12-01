import { dayNumber } from "./dates";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    out.push(rest.slice(0, 73));
    rest = " " + rest.slice(73);
  }
  out.push(rest);
  return out.join("\r\n");
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Colombo is UTC+05:30 all year, so the local time converts to UTC with a fixed offset. */
export function buildIcs(input: {
  title: string;
  date: string;
  time: string;
  location?: string;
  description?: string;
  now?: Date;
  durationHours?: number;
}): string | null {
  const day = dayNumber(input.date);
  const m = /^(\d{2}):(\d{2})$/.exec(input.time);
  if (day === null || !m) return null;
  const startMs = day * 86_400_000 + (Number(m[1]) * 60 + Number(m[2]) - 330) * 60_000;
  const start = new Date(startMs);
  const end = new Date(startMs + (input.durationHours ?? 2) * 3_600_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Secret Santa Hub//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:secret-santa-${input.date}@secret-santa-hub`,
    `DTSTAMP:${stamp(input.now ?? new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(input.title)}`,
  ];
  if (input.location) lines.push(`LOCATION:${esc(input.location)}`);
  if (input.description) lines.push(`DESCRIPTION:${esc(input.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
