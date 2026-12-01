"use client";

import { useState } from "react";
import { request, useBusy } from "./client";
import { useApp } from "./context";

/** Lets a signed-in person make their own one-time code for a second device. The organizer never sees it. */
export function DeviceCode() {
  const { state, toast } = useApp();
  const { busy, run } = useBusy();
  const [code, setCode] = useState("");
  if (state.viewer.isOrganizer) return null;

  const make = () =>
    void run(async () => {
      const res = await request<{ code: string }>("POST", "/api/me/device-code");
      if (!res.ok) return toast(res.error, "bad");
      setCode(res.data.code);
    });

  return (
    <details className="card mt-4">
      <summary className="card-title cursor-pointer">Sign in on another device</summary>
      <p className="muted mt-3">Get a one-time code for your phone or laptop. It replaces any unused code you had.</p>
      <button type="button" className="btn mt-3" onClick={make} disabled={busy}>Get a one-time code</button>
      {code && (
        <p className="mt-3" role="status">
          Your code: <code className="rounded bg-field px-2 py-1 font-mono text-lg tracking-wider">{code}</code>
          <span className="hint">Use it within this session, then it is used up.</span>
        </p>
      )}
    </details>
  );
}
