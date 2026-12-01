import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-page flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <h1 className="font-display text-3xl font-extrabold">Secret Santa Hub</h1>
        <p className="muted mb-6 mt-2">Sign in with the personal code your organizer sent you. No email or password needed.</p>
        <div className="card"><LoginForm /></div>
      </div>
    </main>
  );
}
