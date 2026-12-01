"use client";

import { formatLongDate } from "@/lib/dates";
import { request, useBusy } from "./client";
import { useApp } from "./context";
import { RsvpSelect } from "./ui";

export function PartyDay() {
  const { state, refresh, toast } = useApp();
  const { event, options, me, myVote, participants } = state;
  const vote = useBusy();
  const rsvp = useBusy();

  const finalOption = options.find((o) => o.id === event.finalOptionId) ?? null;
  const totalVotes = options.reduce((n, o) => n + o.votes, 0);
  const counts = {
    in_person: participants.filter((p) => p.rsvp === "in_person").length,
    remote: participants.filter((p) => p.rsvp === "remote").length,
    unsure: participants.filter((p) => p.rsvp === "unsure").length,
  };

  const cast = (optionId: string) =>
    void vote.run(async () => {
      const res = await request("PUT", "/api/vote", { optionId });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Your vote is in. You can change it until the plan is locked.", "good");
    });

  const setRsvp = (value: "in_person" | "remote" | "unsure") =>
    void rsvp.run(async () => {
      const res = await request("PUT", "/api/me/rsvp", { rsvp: value });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
    });

  const when = `${formatLongDate(event.exchangeDate)}, ${event.exchangeTime}`;

  return (
    <div className="space-y-4">
      {finalOption ? (
        <section className="card border-accent" aria-labelledby="plan-h">
          <p className="muted font-semibold uppercase tracking-wide">The plan</p>
          <h2 id="plan-h" className="font-display text-2xl font-extrabold">{finalOption.label}</h2>
          <dl className="mt-3 space-y-2">
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">When</dt><dd>{when}</dd></div>
            {event.finalDetails?.venue && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Venue</dt><dd>{event.finalDetails.venue}</dd></div>}
            {event.finalDetails?.address && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Address</dt><dd className="whitespace-pre-wrap">{event.finalDetails.address}</dd></div>}
            {event.finalDetails?.timings && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Timings</dt><dd className="whitespace-pre-wrap">{event.finalDetails.timings}</dd></div>}
          </dl>
          {event.exchangeDate && (
            <a href="/api/calendar" className="btn mt-4" download>Add to my calendar</a>
          )}
        </section>
      ) : (
        <section className="card" aria-labelledby="vote-h">
          <h2 id="vote-h" className="card-title">Vote for the party</h2>
          <p className="muted mt-1">{when}. One vote each, and you can change it until the organizer locks the plan.</p>
          {!me && <p className="notice notice-warn mt-3">Join the exchange from the My Santa tab to vote.</p>}
          <ul className="mt-4 space-y-3">
            {options.map((o) => {
              const pct = totalVotes ? Math.round((o.votes / totalVotes) * 100) : 0;
              const mine = myVote === o.id;
              return (
                <li key={o.id}>
                  <button
                    type="button" aria-pressed={mine}
                    disabled={!me || vote.busy}
                    onClick={() => cast(o.id)}
                    className={`relative w-full overflow-hidden rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed ${mine ? "border-accent" : "border-line"} bg-field`}
                  >
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-accent opacity-15" style={{ width: `${pct}%` }} />
                    <span className="relative flex items-center justify-between gap-3">
                      <span>
                        <span className="block font-semibold">{o.label}{mine && <span className="pill pill-good ml-2">Your vote</span>}</span>
                        {o.description && <span className="muted block">{o.description}</span>}
                      </span>
                      <span className="shrink-0 font-display text-lg font-bold" aria-label={`${o.votes} votes`}>{o.votes}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="rsvp-h">
        <h2 id="rsvp-h" className="card-title">Who is coming</h2>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-good-bg p-2 text-good"><p className="font-display text-2xl font-extrabold">{counts.in_person}</p><p className="text-xs font-semibold">In person</p></div>
          <div className="rounded-xl border border-line p-2"><p className="font-display text-2xl font-extrabold">{counts.remote}</p><p className="text-xs font-semibold text-muted">Remote</p></div>
          <div className="rounded-xl bg-warn-bg p-2 text-warn"><p className="font-display text-2xl font-extrabold">{counts.unsure}</p><p className="text-xs font-semibold">Not sure</p></div>
        </div>
        {me ? (
          <div className="mt-4">
            <RsvpSelect value={me.rsvp} onChange={setRsvp} disabled={rsvp.busy} name="rsvp-party" />
            {me.rsvp === "remote" && (
              <p className="notice notice-good mt-3">The organizer will arrange how your gift reaches your giftee.</p>
            )}
          </div>
        ) : (
          <p className="muted mt-3">Join the exchange to set your attendance.</p>
        )}
      </section>
    </div>
  );
}
