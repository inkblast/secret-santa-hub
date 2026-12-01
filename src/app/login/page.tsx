import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const session = await auth();
  if (session?.user) redirect("/");
  const { error, sent } = await searchParams;

  const initialError =
    error === "domain"
      ? "That address is not on this event's allowed list. Use your work email, or ask the organizer."
      : error
        ? "That sign-in link did not work. It may have expired or been used already. Request a new one."
        : "";

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-page flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <h1 className="font-display text-3xl font-extrabold">Secret Santa Hub</h1>
        <p className="muted mt-2 mb-6">Sign in with your work email. We send a one-time link, so there is no password.</p>
        <div className="card">
          {sent ? (
            <p role="status" className="notice notice-good">Check your inbox for the sign-in link. It can take a minute to arrive.</p>
          ) : (
            <LoginForm initialError={initialError} />
          )}
        </div>
      </div>
    </main>
  );
}
