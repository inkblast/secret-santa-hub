import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { App } from "@/components/App";
import { signOutAction } from "./login/actions";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await getSession())) redirect("/login");
  return (
    <App
      signOutSlot={
        <form action={signOutAction}>
          <button type="submit" className="btn btn-quiet !min-h-[44px]">Sign out</button>
        </form>
      }
    />
  );
}
