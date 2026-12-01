"use client";

import { useActionState } from "react";
import { requestSignInLink, type LoginState } from "./actions";

const initial: LoginState = { status: "idle", message: "" };

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState(requestSignInLink, initial);
  const message = state.message || initialError || "";
  const isError = state.status === "error" || (!state.message && Boolean(initialError));

  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input
          id="email" name="email" type="email" required autoComplete="email" inputMode="email"
          placeholder="you@company.com" className="input" aria-describedby="login-msg"
        />
      </div>
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Sending link..." : "Email me a sign-in link"}
      </button>
      <p id="login-msg" role="status" aria-live="polite" className={`notice ${message ? (isError ? "notice-bad" : "notice-good") : "hidden"}`}>
        {message}
      </p>
    </form>
  );
}
