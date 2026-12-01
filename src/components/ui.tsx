"use client";

import { useState } from "react";

export const RSVP_LABEL: Record<string, string> = {
  in_person: "In person",
  remote: "Remote",
  unsure: "Not sure",
};

export function RsvpPill({ rsvp }: { rsvp: string }) {
  const cls = rsvp === "in_person" ? "pill-good" : rsvp === "remote" ? "pill-plain" : "pill-warn";
  return <span className={`pill ${cls}`}>{RSVP_LABEL[rsvp] ?? rsvp}</span>;
}

export function RsvpSelect({
  value, onChange, disabled, name = "rsvp",
}: { value: string; onChange: (v: "in_person" | "remote" | "unsure") => void; disabled?: boolean; name?: string }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="label">Attendance</legend>
      <div className="grid grid-cols-3 gap-2">
        {(["in_person", "remote", "unsure"] as const).map((v) => (
          <label
            key={v}
            className={`flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-2 text-center text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-accent ${
              value === v ? "border-accent bg-accent text-accent-ink" : "border-line bg-field"
            }`}
          >
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            {RSVP_LABEL[v]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Two-step confirm: first click reveals the confirm label, second click does the thing. */
export function ConfirmButton({
  label, confirmLabel, onConfirm, disabled, busy, danger, warning, className = "",
}: {
  label: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean; busy?: boolean;
  danger?: boolean; warning?: string; className?: string;
}) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" disabled={disabled || busy} onClick={() => setArmed(true)} className={`btn ${danger ? "btn-danger" : "btn-primary"} ${className}`}>
        {label}
      </button>
    );
  }
  return (
    <div className="space-y-2" role="group" aria-label="Confirm">
      {warning && <p className="notice notice-warn">{warning}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button" disabled={busy}
          onClick={() => { onConfirm(); setArmed(false); }}
          className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn" onClick={() => setArmed(false)}>Cancel</button>
      </div>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent font-display text-lg font-extrabold text-accent-ink">
      {initial}
    </span>
  );
}
