"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ensureOrganizerUser, matchOrganizerCode, redeemInviteCode } from "@/lib/codes";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { endSession, startSession } from "@/lib/session";

export type LoginState = { status: "idle" | "error"; message: string };

export async function signInWithCode(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const code = String(formData.get("code") ?? "").slice(0, 100);
  if (!code.trim()) return { status: "error", message: "Enter the sign-in code the organizer gave you." };

  // 20 tries per 15 minutes per IP.
  const limit = await rateLimit(`login:ip:${clientIp(await headers())}`, 20, 15 * 60);
  if (!limit.ok) {
    return { status: "error", message: `Too many tries. Wait about ${Math.ceil(limit.retryAfterSec / 60)} minute(s) and try again.` };
  }

  const organizer = matchOrganizerCode(code);
  const userId = organizer ? (await ensureOrganizerUser(organizer)).id : (await redeemInviteCode(code))?.id;
  if (!userId) {
    return {
      status: "error",
      message: "That code did not work. Personal codes work once. Check for typos, or ask the organizer for a new code.",
    };
  }
  await startSession(userId);
  redirect("/");
}

export async function signOutAction() {
  await endSession();
  redirect("/login");
}
