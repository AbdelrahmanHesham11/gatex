import { OPTIONS } from "@/lib/api";
import { SESSIONS } from "@/lib/facilities";
import { byId, day, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const GET = dash("facilities", 1, { ...byId, query: object({ day }) }, async ({ db, params, query }) => ({ hours: await db(`${SESSIONS} WHERE f.id = $2 ORDER BY h.at`, [query.day, params.id]) }));
export { OPTIONS };
