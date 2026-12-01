"use client";

import { useState } from "react";
import { formatLongDate } from "@/lib/dates";
import { request, useBusy } from "./client";
import { useApp } from "./context";
import { ProfileForm } from "./ProfileForm";
import { MIN_PASSPHRASE, decryptWith, generateKeyBundle, unlockPrivateKey } from "@/lib/e2e-crypto";

type Giftee = { displayName: string; team: string; wishlist: string; loves: string; avoid: string };

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value || <span className="text-muted">Nothing shared</span>}</dd>
    </div>
  );
}

export function MySanta() {
  const { state, refresh, toast } = useApp();
  const { event, me, participants } = state;
  // The giftee exists only in this component's state. Leaving the tab or pressing Hide drops it.
  const [giftee, setGiftee] = useState<Giftee | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const unwrap = useBusy();
  const ready = useBusy();
  const keys = useBusy();

  if (!me) {
    if (event.stage === "drawn") {
      return (
        <section className="card" aria-labelledby="closed-h">
          <h2 id="closed-h" className="card-title">Sign-up is closed</h2>
          <p className="mt-2">Sign-up is closed. Ask the organizer to reset the draw if you still want to join.</p>
        </section>
      );
    }
    return (
      <section className="card" aria-labelledby="join-h">
        <h2 id="join-h" className="card-title">Join the exchange</h2>
        <p className="muted mb-4 mt-1">Tell your Santa a little about you. You can edit this any time.</p>
        <ProfileForm mode="join" />
      </section>
    );
  }

  const doUnwrap = () =>
    void unwrap.run(async () => {
      const res = await request<{ giftee?: Giftee; encrypted?: boolean; ciphertext?: string; encryptedKey?: string }>("POST", "/api/me/giftee");
      if (!res.ok) return toast(res.error, "bad");
      if (res.data.giftee) return setGiftee(res.data.giftee);
      if (!res.data.ciphertext || !res.data.encryptedKey) return toast("Your keys are missing. Ask the organizer to reset the draw.", "bad");
      // Encrypted draw: unlock my key with the passphrase, decrypt the pairing here, then fetch that person's card.
      let participantId: string;
      try {
        const key = await unlockPrivateKey(res.data.encryptedKey, passphrase);
        participantId = await decryptWith(key, res.data.ciphertext);
      } catch {
        return toast("That passphrase did not unlock your giftee. Check it and try again.", "bad");
      }
      const card = await request<{ giftee: Giftee }>("POST", "/api/me/giftee/card", { participantId });
      if (!card.ok) return toast(card.error, "bad");
      setPassphrase("");
      setGiftee(card.data.giftee);
    });

  const savePassphrase = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const pass = String(data.get("np") ?? "");
    if (pass.length < MIN_PASSPHRASE) return toast(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`, "bad");
    if (pass !== String(data.get("np2") ?? "")) return toast("The two passphrases do not match.", "bad");
    void keys.run(async () => {
      const bundle = await generateKeyBundle(pass);
      const res = await request("PUT", "/api/me/keys", bundle);
      if (!res.ok) return toast(res.error, "bad");
      form.reset();
      await refresh();
      toast("Passphrase saved.", "good");
    });
  };

  const toggleReady = () =>
    void ready.run(async () => {
      const res = await request("POST", "/api/me/ready", { ready: !me.giftReady });
      if (!res.ok) return toast(res.error, "bad");
      await refresh();
      toast(me.giftReady ? "Marked as not ready yet." : "Marked as wrapped and ready.", "good");
    });

  return (
    <div className="space-y-4">
      {event.stage === "open" ? (
        <section className="card" aria-labelledby="wait-h">
          <h2 id="wait-h" className="card-title">You are in</h2>
          <p className="mt-2">
            {participants.length} {participants.length === 1 ? "person has" : "people have"} joined. The organizer will run the draw when sign-up is done. Your giftee shows up here after that.
          </p>
        </section>
      ) : !giftee ? (
        <section className="card" aria-labelledby="wrap-h">
          <h2 id="wrap-h" className="card-title">Your giftee is wrapped up</h2>
          <p className="muted mb-4 mt-1">Only you can see who you got. Make sure nobody is looking over your shoulder.</p>
          {state.e2e && (
            <div className="mb-4 max-w-sm">
              <label htmlFor="unwrap-pass" className="label">Your passphrase</label>
              <input id="unwrap-pass" type="password" className="input" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
            </div>
          )}
          <button type="button" className="btn btn-primary" onClick={doUnwrap} disabled={unwrap.busy || (state.e2e && passphrase.length === 0)}>
            {unwrap.busy ? "Unwrapping..." : "Unwrap my giftee"}
          </button>
        </section>
      ) : (
        <section className="card" aria-labelledby="giftee-h">
          <p className="muted font-semibold uppercase tracking-wide">You are Secret Santa for</p>
          <h2 id="giftee-h" className="font-display text-2xl font-extrabold [overflow-wrap:anywhere]">{giftee.displayName}</h2>
          {giftee.team && <p className="muted">{giftee.team}</p>}
          <dl className="mt-4 space-y-3">
            <Field label="Wishlist" value={giftee.wishlist} />
            <Field label="Things they love" value={giftee.loves} />
            <Field label="Please do not gift" value={giftee.avoid} />
            <Field label="Budget" value={event.budget} />
            <Field label="Hand-over" value={`${formatLongDate(event.exchangeDate)}, ${event.exchangeTime}`} />
            {event.note && <Field label="Message from the organizer" value={event.note} />}
          </dl>
          <button type="button" className="btn mt-4" onClick={() => setGiftee(null)}>Hide my giftee</button>
        </section>
      )}

      {event.stage === "drawn" && (
        <section className="card" aria-labelledby="ready-h">
          <h2 id="ready-h" className="card-title">My gift</h2>
          <p className="muted mt-1">Let the crew know when your gift is wrapped.</p>
          <button
            type="button" role="switch" aria-checked={me.giftReady}
            className={`btn mt-3 ${me.giftReady ? "btn-primary" : ""}`}
            onClick={toggleReady} disabled={ready.busy}
          >
            My gift is wrapped and ready{me.giftReady ? " (on)" : ""}
          </button>
        </section>
      )}

      {state.e2e && event.stage === "open" && (
        <details className="card">
          <summary className="card-title cursor-pointer">{me.hasKey ? "Change my passphrase" : "Set my passphrase"}</summary>
          <form onSubmit={savePassphrase} className="mt-4 space-y-3" autoComplete="off">
            <p className="muted">Use this if you forgot your passphrase after the organizer reset the draw. You cannot change it after a draw.</p>
            <div><label htmlFor="np" className="label">New passphrase</label><input id="np" name="np" type="password" className="input" autoComplete="new-password" minLength={MIN_PASSPHRASE} required /></div>
            <div><label htmlFor="np2" className="label">Repeat the passphrase</label><input id="np2" name="np2" type="password" className="input" autoComplete="new-password" required /></div>
            <button type="submit" className="btn btn-primary" disabled={keys.busy}>{keys.busy ? "Creating your keys..." : "Save passphrase"}</button>
          </form>
        </details>
      )}

      <details className="card">
        <summary className="card-title cursor-pointer">Edit my details</summary>
        <div className="mt-4"><ProfileForm mode="edit" initial={me} /></div>
      </details>
    </div>
  );
}
