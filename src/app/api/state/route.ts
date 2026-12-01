import { api, json } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { buildState } from "@/lib/state";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await requireUser();
  return json(await buildState(user));
});
