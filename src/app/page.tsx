import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { isEmailAllowed } from "@/lib/env";
import { App } from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  if (!session?.user?.email) redirect("/login");
  if (!isEmailAllowed(session.user.email)) redirect("/login?error=domain");

  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <App
      signOutSlot={
        <form action={signOutAction}>
          <button type="submit" className="btn btn-quiet !min-h-[44px]">
            Sign out
          </button>
        </form>
      }
    />
  );
}
