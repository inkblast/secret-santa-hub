"use server";

import { headers } from "next/headers";
import { signIn } from "@/auth";
import { isEmailAllowed } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { signInSchema } from "@/lib/validation";

export type LoginState = { status: "idle" | "sent" | "error"; message: string };

export async function requestSignInLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = signInSchema.safeParse({ email: String(formData.get("email") ?? "") });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Enter a valid email address." };
  }
  const email = parsed.data.email;

  if (!isEmailAllowed(email)) {
    return {
      status: "error",
      message: "That address is not on this event's allowed list. Use your work email, or ask the organizer.",
    };
  }

  // 5 emails per hour per address and per IP.
  const ip = clientIp(await headers());
  const [byEmail, byIp] = await Promise.all([
    rateLimit(`signin:email:${email}`, 5, 3600),
    rateLimit(`signin:ip:${ip}`, 5, 3600),
  ]);
  if (!byEmail.ok || !byIp.ok) {
    const mins = Math.ceil(Math.max(byEmail.ok ? 0 : byEmail.retryAfterSec, byIp.ok ? 0 : byIp.retryAfterSec) / 60);
    return { status: "error", message: `Too many sign-in emails. Try again in about ${mins} minute(s).` };
  }

  try {
    await signIn("resend", { email, redirect: false, redirectTo: "/" });
  } catch {
    return { status: "error", message: "We could not send the email. Try again in a minute." };
  }
  return { status: "sent", message: `Check ${email} for your sign-in link.` };
}
