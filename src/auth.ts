import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { isEmailAllowed, isOrganizerEmail } from "@/lib/env";

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name?: string | null; image?: string | null };
  }
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sendVerificationRequest({
  identifier: to,
  url,
  provider,
}: {
  identifier: string;
  url: string;
  provider: { apiKey?: string; from?: string };
}) {
  if (!isEmailAllowed(to)) throw new Error("Address not allowed");

  const apiKey = provider.apiKey || process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY is not set");
    // Development only: write the link to a git-ignored file instead of sending mail.
    const dir = path.join(process.cwd(), ".dev-mail");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${to.toLowerCase()}.txt`), url, "utf8");
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: provider.from ?? process.env.EMAIL_FROM,
      to,
      subject: "Your Secret Santa sign-in link",
      html: `<p>Use this link to sign in to Secret Santa:</p><p><a href="${esc(url)}">Sign in</a></p><p>The link works once and expires in 24 hours. If you did not ask for it, ignore this email.</p>`,
      text: `Use this link to sign in to Secret Santa:\n${url}\n\nThe link works once and expires in 24 hours. If you did not ask for it, ignore this email.`,
    }),
  });
  if (!res.ok) throw new Error("Email provider rejected the request");
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database", maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  providers: [
    Resend({
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.EMAIL_FROM,
      sendVerificationRequest,
    }),
  ],
  pages: { signIn: "/login", verifyRequest: "/login?sent=1", error: "/login" },
  callbacks: {
    async signIn({ user }) {
      if (!user.email || !isEmailAllowed(user.email)) return "/login?error=domain";
      return true;
    },
    async session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (!user.id || !user.email) return;
      const role = isOrganizerEmail(user.email) ? "organizer" : "participant";
      await prisma.user.update({ where: { id: user.id }, data: { role } });
    },
  },
});
