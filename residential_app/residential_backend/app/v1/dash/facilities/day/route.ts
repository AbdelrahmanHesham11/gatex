import { OPTIONS } from "@/lib/api";
import { SESSIONS } from "@/lib/facilities";
import { day, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

/** One day of all facilities that are open for booking, for the plan on the Facilities page. */
export const GET = dash("facilities", 1, { query: object({ day }) }, async ({ db, query }) => ({ hours: await db(`${SESSIONS} WHERE f.is_on ORDER BY f.id, h.at`, [query.day]) }));
export { OPTIONS };
