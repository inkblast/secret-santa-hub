"use client";

import { useState } from "react";
import { request, useBusy } from "./client";
import { useApp } from "./context";
import { RsvpSelect } from "./ui";
import { MIN_PASSPHRASE, generateKeyBundle } from "@/lib/e2e-crypto";

type Me = NonNullable<ReturnType<typeof useApp>["state"]["me"]>;

const EMPTY = { displayName: "", team: "", wishlist: "", loves: "", avoid: "", dietary: "", rsvp: "in_person" as const };

export function ProfileForm({ initial, mode }: { initial?: Me | null; mode: "join" | "edit" }) {
  const { state, refresh, toast } = useApp();
  const needsPassphrase = state.e2e && mode === "join";
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const { busy, run } = useBusy();
  // Draft text lives in component state only: never in the URL or local storage.
  const [f, setF] = useState({
    displayName: initial?.displayName ?? EMPTY.displayName,
    team: initial?.team ?? EMPTY.team,
    wishlist: initial?.wishlist ?? EMPTY.wishlist,
    loves: initial?.loves ?? EMPTY.loves,
    avoid: initial?.avoid ?? EMPTY.avoid,
    dietary: initial?.dietary ?? EMPTY.dietary,
    rsvp: (initial?.rsvp ?? EMPTY.rsvp) as "in_person" | "remote" | "unsure",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      let keys: { publicKey: JsonWebKey; encryptedKey: string } | undefined;
      if (needsPassphrase) {
        if (pass.length < MIN_PASSPHRASE) return toast(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`, "bad");
        if (pass !== pass2) return toast("The two passphrases do not match.", "bad");
        keys = await generateKeyBundle(pass);
      }
      const res = await request("PUT", "/api/me", keys ? { ...f, ...keys } : f);
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      setPass(""); setPass2("");
      toast(mode === "join" ? "You are in. Welcome to the exchange." : "Your details are saved.", "good");
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" autoComplete="off">
      <div>
        <label htmlFor="pf-name" className="label">Display name</label>
        <input id="pf-name" className="input" value={f.displayName} onChange={set("displayName")} maxLength={60} required />
      </div>
      <div>
        <label htmlFor="pf-team" className="label">Team or office (optional)</label>
        <input id="pf-team" className="input" value={f.team} onChange={set("team")} maxLength={60} />
      </div>
      <div>
        <label htmlFor="pf-wish" className="label">Wishlist</label>
        <textarea id="pf-wish" className="input" value={f.wishlist} onChange={set("wishlist")} maxLength={600} />
        <span className="hint">Ideas your Santa can pick from. {f.wishlist.length}/600</span>
      </div>
      <div>
        <label htmlFor="pf-loves" className="label">Things I love</label>
        <textarea id="pf-loves" className="input" value={f.loves} onChange={set("loves")} maxLength={300} />
        <span className="hint">{f.loves.length}/300</span>
      </div>
      <div>
        <label htmlFor="pf-avoid" className="label">Please do not gift</label>
        <textarea id="pf-avoid" className="input" value={f.avoid} onChange={set("avoid")} maxLength={300} />
        <span className="hint">{f.avoid.length}/300</span>
      </div>
      <div>
        <label htmlFor="pf-diet" className="label">Food needs for the party</label>
        <textarea id="pf-diet" className="input" value={f.dietary} onChange={set("dietary")} maxLength={200} />
        <span className="hint">Only the organizer sees this. {f.dietary.length}/200</span>
      </div>
      {needsPassphrase && (
        <fieldset className="space-y-3 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Passphrase for your giftee</legend>
          <p className="muted">This site uses an encrypted draw. Your passphrase unlocks your giftee on any device. It never leaves your browser, so the organizer cannot reset it. If you forget it, the organizer has to reset and rerun the draw.</p>
          <div>
            <label htmlFor="pf-pass" className="label">Choose a passphrase</label>
            <input id="pf-pass" type="password" className="input" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} minLength={MIN_PASSPHRASE} required />
            <span className="hint">At least {MIN_PASSPHRASE} characters.</span>
          </div>
          <div>
            <label htmlFor="pf-pass2" className="label">Repeat the passphrase</label>
            <input id="pf-pass2" type="password" className="input" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} required />
          </div>
        </fieldset>
      )}
      <RsvpSelect value={f.rsvp} onChange={(rsvp) => setF((p) => ({ ...p, rsvp }))} name={`rsvp-${mode}`} />
      <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={busy}>
        {busy ? (needsPassphrase ? "Creating your keys..." : "Saving...") : mode === "join" ? "Join the exchange" : "Save my details"}
      </button>
    </form>
  );
}
