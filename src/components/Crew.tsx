"use client";

import { useApp } from "./context";
import { Avatar, RsvpPill } from "./ui";

export function Crew() {
  const { state } = useApp();
  const { participants } = state;
  if (participants.length === 0) {
    return (
      <section className="card">
        <h2 className="card-title">The crew</h2>
        <p className="muted mt-2">Nobody has joined yet. Be the first from the My Santa tab.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="crew-h">
      <h2 id="crew-h" className="card-title mb-3">The crew ({participants.length})</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {participants.map((p) => (
          <li key={p.id} className="card flex items-center gap-3 !p-3">
            <Avatar name={p.displayName} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.displayName}</p>
              {p.team && <p className="muted truncate">{p.team}</p>}
              <div className="mt-1 flex flex-wrap gap-1.5">
                <RsvpPill rsvp={p.rsvp} />
                {p.giftReady && <span className="pill pill-good">Gift ready</span>}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
