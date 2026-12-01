"use client";

import { useActionState } from "react";
import { signInWithCode, type LoginState } from "./actions";

const initial: LoginState = { status: "idle", message: "" };

export function LoginForm() {
  const [state, action, pending] = useActionState(signInWithCode, initial);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="code" className="label">Your sign-in code</label>
        <input
          id="code" name="code" type="text" required autoComplete="off" autoCapitalize="characters" spellCheck={false}
          placeholder="ABCDE-FGHJK" className="input font-mono tracking-wider" aria-describedby="login-msg" maxLength={100}
        />
        <span className="hint">The organizer sent you this. Each personal code works once.</span>
      </div>
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p id="login-msg" role="status" aria-live="polite" className={`notice notice-bad ${state.message ? "" : "hidden"}`}>
        {state.message}
      </p>
    </form>
  );
}
