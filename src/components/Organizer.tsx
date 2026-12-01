"use client";

import { useEffect, useMemo, useState } from "react";
import { buildAnnouncement } from "@/lib/announcement";
import { request, useBusy } from "./client";
import { useApp } from "./context";
import { ConfirmButton, RsvpPill } from "./ui";
import { DrawError, drawRing } from "@/lib/draw";
import { encryptFor } from "@/lib/e2e-crypto";

/* ---------- Invites (one-time sign-in codes) ---------- */
type Issued = { name: string; code: string };

function InvitesCard() {
  const { state, refresh, toast } = useApp();
  const { busy, run } = useBusy();
  const [names, setNames] = useState("");
  // Codes live in component state only. They are shown once and the server keeps just a hash.
  const [issued, setIssued] = useState<Issued[]>([]);
  const roster = state.admin!.roster;

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    const list = names.split("\n").map((n) => n.trim()).filter(Boolean);
    if (list.length === 0) return toast("Enter at least one name.", "bad");
    void run(async () => {
      const res = await request<{ invites: Issued[] }>("POST", "/api/admin/invites", { names: list });
      if (!res.ok) return toast(res.error, "bad");
      setIssued((prev) => [...prev, ...res.data.invites]);
      setNames("");
      await refresh();
      toast(`Created ${res.data.invites.length} sign-in code(s). Copy them now.`, "good");
    });
  };
  const reissue = (id: string) =>
    void run(async () => {
      const res = await request<Issued>("POST", `/api/admin/invites/${encodeURIComponent(id)}`);
      if (!res.ok) return toast(res.error, "bad");
      setIssued((prev) => [...prev, res.data]);
      await refresh();
      toast(`New code for ${res.data.name}. They were signed out everywhere.`, "good");
    });
  const remove = (id: string) =>
    void run(async () => {
      const res = await request("DELETE", `/api/admin/invites/${encodeURIComponent(id)}`);
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
    });
  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(issued.map((i) => `${i.name}: ${i.code}`).join("\n"));
      toast("Codes copied.", "good");
    } catch {
      toast("Could not copy. Select the codes and copy them by hand.", "bad");
    }
  };

  const STATUS = { invited: ["pill-warn", "Not signed in yet"], signed_in: ["pill-plain", "Signed in"], joined: ["pill-good", "Joined"] } as const;

  return (
    <section className="card" aria-labelledby="inv-h">
      <h2 id="inv-h" className="card-title">Invite people</h2>
      <p className="muted mt-1">Each person gets a personal sign-in code. It works once, then it is used up. Send each code only to its owner.</p>
      <form onSubmit={create} className="mt-4 space-y-3">
        <div>
          <label htmlFor="inv-names" className="label">Names, one per line</label>
          <textarea id="inv-names" className="input min-h-[120px]" value={names} onChange={(e) => setNames(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>Create sign-in codes</button>
      </form>

      {issued.length > 0 && (
        <div className="mt-4 space-y-3" aria-live="polite">
          <p className="notice notice-warn">These codes are shown once. Copy them before you leave this tab.</p>
          <ul className="space-y-1">
            {issued.map((i, idx) => (
              <li key={`${i.name}-${idx}`} data-code-for={i.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-field px-3 py-2">
                <span className="font-semibold">{i.name}</span>
                <code className="font-mono tracking-wider">{i.code}</code>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={copyAll}>Copy all codes</button>
            <button type="button" className="btn btn-quiet" onClick={() => setIssued([])}>Hide codes</button>
          </div>
        </div>
      )}

      {roster.length > 0 && (
        <ul className="mt-4 divide-y divide-line">
          {roster.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{r.name}</span>
              <span className="flex flex-wrap items-center gap-2">
                <span className={`pill ${STATUS[r.status][0]}`}>{STATUS[r.status][1]}</span>
                <ConfirmButton label="New code" confirmLabel={`New code for ${r.name}`} busy={busy} onConfirm={() => reissue(r.id)}
                  warning="Their old code stops working and they are signed out on every device." className="btn-quiet !min-h-[44px]" />
                {r.status !== "joined" && (
                  <ConfirmButton label="Remove" confirmLabel={`Remove ${r.name}`} danger busy={busy} onConfirm={() => remove(r.id)} className="!min-h-[44px]" />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- Draw ---------- */
function DrawCard() {
  const { state, refresh, toast } = useApp();
  const { busy, run } = useBusy();
  const joined = state.participants.length;
  const drawn = state.event.stage === "drawn";
  const votes = state.options.reduce((n, o) => n + o.votes, 0);
  const ready = state.participants.filter((p) => p.giftReady).length;

  const e2e = state.e2e;
  const missingKeys = e2e ? state.admin!.people.filter((p) => !p.publicKey) : [];

  const draw = () =>
    void run(async () => {
      if (e2e) {
        // The pairing is computed and encrypted in this browser. It is never rendered or stored here.
        const people = state.admin!.people;
        try {
          const pairs = drawRing(people.map((p) => ({ id: p.id, team: p.team })), state.admin!.settings);
          const keyOf = new Map(people.map((p) => [p.id, p.publicKey as JsonWebKey]));
          const assignments = await Promise.all(
            pairs.map(async ({ giver, receiver }) => ({ giverId: giver, ciphertext: await encryptFor(keyOf.get(giver)!, receiver) })),
          );
          const res = await request<{ count: number }>("POST", "/api/admin/draw/e2e", { assignments });
          if (!res.ok) return toast(res.error, "bad");
          await refresh();
          return toast(`Encrypted draw done for ${res.data.count} people. Sign-up is closed.`, "good");
        } catch (err) {
          return toast(err instanceof DrawError ? err.message : "The draw failed. Reload and try again.", "bad");
        }
      }
      const res = await request<{ count: number }>("POST", "/api/admin/draw");
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast(`Draw done for ${res.data.count} people. Sign-up is closed.`, "good");
    });
  const reset = () =>
    void run(async () => {
      const res = await request("POST", "/api/admin/draw/reset");
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Draw reset. Sign-up is open again.", "good");
    });

  return (
    <section className="card" aria-labelledby="draw-h">
      <h2 id="draw-h" className="card-title">The draw</h2>
      <p className="mt-1">
        {joined} signed up. {drawn ? `${ready} of ${joined} gifts ready.` : `${votes} ${votes === 1 ? "vote" : "votes"} cast.`}
      </p>
      <p className="muted mt-1">You never see who has whom. Each person unwraps only their own giftee.{e2e && " The draw runs in this browser and is stored encrypted, so even the database owner cannot read it."}</p>
      <div className="mt-4">
        {drawn ? (
          <ConfirmButton
            label="Reset the draw" confirmLabel="Yes, reset the draw" danger busy={busy} onConfirm={reset}
            warning="This deletes every pairing, clears all gift-ready flags and reopens sign-up. Everyone keeps their profile."
          />
        ) : (
          <>
            <ConfirmButton
              label="Run the draw" confirmLabel="Draw now, closes sign-up" busy={busy} disabled={joined < 3 || missingKeys.length > 0} onConfirm={draw}
              warning="Sign-up closes and every person gets a giftee. You will not see the pairings."
            />
            {joined < 3 && <p className="hint">At least 3 people need to join first.</p>}
            {missingKeys.length > 0 && (
              <p className="notice notice-warn mt-2">These people need to set a passphrase before you can draw: {missingKeys.map((p) => p.displayName).join(", ")}.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- Party plan ---------- */
function PlanCard() {
  const { state, refresh, toast } = useApp();
  const { event, options } = state;
  const { busy, run } = useBusy();
  const [optionId, setOptionId] = useState(event.finalOptionId ?? options[0]?.id ?? "");
  const [venue, setVenue] = useState(event.finalDetails?.venue ?? "");
  const [address, setAddress] = useState(event.finalDetails?.address ?? "");
  const [timings, setTimings] = useState(event.finalDetails?.timings ?? "");
  const locked = Boolean(event.finalOptionId);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await request("PUT", "/api/admin/plan", { action: "lock", optionId, venue, address, timings });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast(locked ? "Plan updated." : "Plan locked. Voting is closed.", "good");
    });
  };
  const reopen = () =>
    void run(async () => {
      const res = await request("PUT", "/api/admin/plan", { action: "reopen" });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Voting is open again.", "good");
    });

  return (
    <section className="card" aria-labelledby="plan-ad-h">
      <h2 id="plan-ad-h" className="card-title">Party plan</h2>
      <p className="muted mt-1">{locked ? "The plan is locked and voting is closed." : "Voting is open. Lock the plan when you have decided."}</p>
      <form onSubmit={save} className="mt-4 space-y-3">
        <div>
          <label htmlFor="pl-opt" className="label">Chosen option</label>
          <select id="pl-opt" className="input" value={optionId} onChange={(e) => setOptionId(e.target.value)}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label} ({o.votes} votes)</option>)}
          </select>
        </div>
        <div><label htmlFor="pl-venue" className="label">Venue</label><input id="pl-venue" className="input" value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={120} required /></div>
        <div><label htmlFor="pl-addr" className="label">Address</label><textarea id="pl-addr" className="input" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} /></div>
        <div><label htmlFor="pl-time" className="label">Timings</label><textarea id="pl-time" className="input" value={timings} onChange={(e) => setTimings(e.target.value)} maxLength={300} /></div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>{locked ? "Update this plan" : "Lock this plan"}</button>
          {locked && <button type="button" className="btn" disabled={busy} onClick={reopen}>Reopen voting</button>}
        </div>
      </form>
    </section>
  );
}

/* ---------- Event settings + draw rules ---------- */
function SettingsCard() {
  const { state, refresh, toast } = useApp();
  const { event, participants } = state;
  const settings = state.admin!.settings;
  const drawn = event.stage === "drawn";
  const { busy, run } = useBusy();
  const [f, setF] = useState({
    title: event.title, exchangeDate: event.exchangeDate ?? "", exchangeTime: event.exchangeTime,
    budget: event.budget, note: event.note,
  });
  const [avoidSameTeam, setAvoidSameTeam] = useState(settings.avoidSameTeam);
  const [pairs, setPairs] = useState<[string, string][]>(settings.excludedPairs);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const nameOf = (id: string) => participants.find((p) => p.id === id)?.displayName ?? "Removed person";
  const livePairs = pairs.filter(([x, y]) => participants.some((p) => p.id === x) && participants.some((p) => p.id === y));

  const addPair = () => {
    if (!a || !b || a === b) return toast("Pick two different people.", "bad");
    if (livePairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return toast("That pair is already excluded.", "bad");
    setPairs([...livePairs, [a, b]]);
    setA(""); setB("");
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const body = drawn ? f : { ...f, avoidSameTeam, excludedPairs: livePairs };
      const res = await request("PUT", "/api/admin/event", body);
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Event settings saved.", "good");
    });
  };

  return (
    <section className="card" aria-labelledby="set-h">
      <h2 id="set-h" className="card-title">Event settings</h2>
      <form onSubmit={save} className="mt-4 space-y-3">
        <div><label htmlFor="ev-title" className="label">Event title</label><input id="ev-title" className="input" value={f.title} onChange={set("title")} maxLength={80} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="ev-date" className="label">Exchange date</label><input id="ev-date" type="date" className="input" value={f.exchangeDate} onChange={set("exchangeDate")} /></div>
          <div><label htmlFor="ev-time" className="label">Start time</label><input id="ev-time" type="time" className="input" value={f.exchangeTime} onChange={set("exchangeTime")} required /></div>
        </div>
        <p className="hint !mt-0">Times are Sri Lanka time (Asia/Colombo).</p>
        <div><label htmlFor="ev-budget" className="label">Budget</label><input id="ev-budget" className="input" value={f.budget} onChange={set("budget")} maxLength={80} /></div>
        <div><label htmlFor="ev-note" className="label">Message to everyone</label><textarea id="ev-note" className="input" value={f.note} onChange={set("note")} maxLength={500} /></div>

        <fieldset disabled={drawn} className="space-y-3 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Draw rules</legend>
          {drawn && <p className="muted">Rules are locked after the draw. Reset the draw to change them.</p>}
          <label className="flex min-h-[44px] items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={avoidSameTeam} onChange={(e) => setAvoidSameTeam(e.target.checked)} />
            <span>Avoid giving within the same team</span>
          </label>
          <div>
            <p className="label">Excluded pairs (for example couples)</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <select aria-label="First person" className="input" value={a} onChange={(e) => setA(e.target.value)}><option value="">First person</option>{participants.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select>
              <select aria-label="Second person" className="input" value={b} onChange={(e) => setB(e.target.value)}><option value="">Second person</option>{participants.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select>
              <button type="button" className="btn" onClick={addPair}>Add pair</button>
            </div>
            {livePairs.length > 0 && (
              <ul className="mt-2 space-y-1">
                {livePairs.map(([x, y]) => (
                  <li key={`${x}-${y}`} className="flex items-center justify-between gap-2 rounded-lg bg-field px-3 py-1.5">
                    <span>{nameOf(x)} and {nameOf(y)} will not draw each other</span>
                    <button type="button" className="btn btn-quiet !min-h-[44px]" onClick={() => setPairs(livePairs.filter(([p, q]) => !(p === x && q === y)))} aria-label={`Remove pair ${nameOf(x)} and ${nameOf(y)}`}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </fieldset>
        <button type="submit" className="btn btn-primary" disabled={busy}>Save event settings</button>
      </form>
    </section>
  );
}

/* ---------- Options editor ---------- */
type Row = { key: string; id?: string; label: string; description: string };

function OptionsCard() {
  const { state, refresh, toast } = useApp();
  const { busy, run } = useBusy();
  const locked = state.event.finalOptionId;
  const [rows, setRows] = useState<Row[]>(() => state.options.map((o) => ({ key: o.id, id: o.id, label: o.label, description: o.description })));
  const update = (key: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await request("PUT", "/api/admin/options", { options: rows.map(({ id, label, description }) => ({ id, label, description })) });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Options saved. Votes for removed options were dropped.", "good");
    });
  };

  // Pick up server-side changes (for example after a reload of state) when ids change.
  const ids = state.options.map((o) => o.id).join(",");
  useEffect(() => {
    setRows(state.options.map((o) => ({ key: o.id, id: o.id, label: o.label, description: o.description })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  return (
    <section className="card" aria-labelledby="opt-h">
      <h2 id="opt-h" className="card-title">Voting options</h2>
      <p className="muted mt-1">Keep at least two. Removing an option drops its votes.</p>
      <form onSubmit={save} className="mt-4 space-y-3">
        {rows.map((r, i) => (
          <div key={r.key} className="space-y-2 rounded-xl border border-line p-3">
            <div><label htmlFor={`o-l-${r.key}`} className="label">Option {i + 1} name</label><input id={`o-l-${r.key}`} className="input" value={r.label} maxLength={60} required onChange={(e) => update(r.key, { label: e.target.value })} /></div>
            <div><label htmlFor={`o-d-${r.key}`} className="label">Short description</label><input id={`o-d-${r.key}`} className="input" value={r.description} maxLength={200} onChange={(e) => update(r.key, { description: e.target.value })} /></div>
            <button type="button" className="btn btn-danger" disabled={rows.length <= 2 || r.id === locked} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
              Remove this option
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={rows.length >= 10} onClick={() => setRows([...rows, { key: `new-${crypto.randomUUID()}`, label: "", description: "" }])}>Add an option</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Save options</button>
        </div>
      </form>
    </section>
  );
}

/* ---------- People and food needs ---------- */
function PeopleCard() {
  const { state, refresh, toast } = useApp();
  const { busy, run } = useBusy();
  const people = state.admin!.people;
  const drawn = state.event.stage === "drawn";

  const remove = (id: string) =>
    void run(async () => {
      const res = await request("DELETE", `/api/admin/participants/${encodeURIComponent(id)}`);
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast("Person removed.", "good");
    });

  return (
    <section className="card" aria-labelledby="ppl-h">
      <h2 id="ppl-h" className="card-title">People and food needs</h2>
      {people.length === 0 ? <p className="muted mt-2">Nobody has joined yet.</p> : (
        <div className="relative mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="py-2 pr-3">Name</th><th scope="col" className="pr-3">Team</th><th scope="col" className="pr-3">Attendance</th>
                <th scope="col" className="pr-3">Food needs</th><th scope="col" className="pr-3">Gift</th><th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="border-b border-line align-top">
                  <th scope="row" className="py-2 pr-3 font-semibold">{p.displayName}</th>
                  <td className="pr-3">{p.team || "-"}</td>
                  <td className="pr-3"><RsvpPill rsvp={p.rsvp} /></td>
                  <td className="max-w-[220px] pr-3 [overflow-wrap:anywhere]">{p.dietary || "-"}</td>
                  <td className="pr-3">{drawn ? (p.giftReady ? <span className="pill pill-good">Ready</span> : <span className="pill pill-plain">Not yet</span>) : "-"}</td>
                  <td className="py-1">
                    {!drawn && (
                      <ConfirmButton label="Remove" confirmLabel={`Remove ${p.displayName}`} danger busy={busy} onConfirm={() => remove(p.id)} warning="Their profile and vote are deleted." className="!min-h-[44px]" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- Announcement ---------- */
function AnnouncementCard() {
  const { state, toast } = useApp();
  const { event, options } = state;
  const text = useMemo(() => {
    const fin = options.find((o) => o.id === event.finalOptionId);
    const site = process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "");
    return buildAnnouncement({
      title: event.title, exchangeDate: event.exchangeDate, exchangeTime: event.exchangeTime, budget: event.budget, note: event.note,
      options, finalOptionLabel: fin?.label ?? null, finalDetails: event.finalDetails, siteUrl: site,
    });
  }, [event, options]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Announcement copied.", "good");
    } catch {
      toast("Could not copy. Select the text and copy it by hand.", "bad");
    }
  };

  return (
    <section className="card" aria-labelledby="ann-h">
      <h2 id="ann-h" className="card-title">Announcement for the team chat</h2>
      <label htmlFor="ann-text" className="label mt-3">Announcement text</label>
      <textarea id="ann-text" className="input min-h-[200px] font-mono text-sm" readOnly value={text} />
      <button type="button" className="btn btn-primary mt-3" onClick={copy}>Copy announcement</button>
    </section>
  );
}

export function Organizer() {
  return (
    <div className="space-y-4">
      <InvitesCard />
      <DrawCard />
      <PlanCard />
      <SettingsCard />
      <OptionsCard />
      <PeopleCard />
      <AnnouncementCard />
    </div>
  );
}
