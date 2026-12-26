import { endpoint, OPTIONS } from "@/lib/api";
import { byId } from "@/lib/fields";
import { homeOf } from "@/lib/home";

/** Everything on the home screen, in one call. */
export const GET = endpoint(byId, async ({ db, user, params }) => {
  await homeOf(db, user.id, params.id);
  const [row] = await db<{ home: Record<string, unknown> }>("SELECT app_home($1, $2) AS home", [user.id, params.id]);
  return row.home;
});
export { OPTIONS };
