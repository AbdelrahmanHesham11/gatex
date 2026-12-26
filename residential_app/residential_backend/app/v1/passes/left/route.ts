import { endpoint, OPTIONS } from "@/lib/api";
import { day, id, object } from "@/lib/fields";
import { homeOf } from "@/lib/home";

/** How many passes the apartment can still make for a day. */
export const GET = endpoint({ query: object({ unit_id: id, day }) }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  const [row] = await db<{ limit: number; used: number }>(
    `SELECT t.daily_pass_limit AS "limit", coalesce(c.used, 0) AS used FROM units u JOIN unit_types t ON t.id = u.unit_type_id
       LEFT JOIN pass_day_counts c ON c.unit_id = u.id AND c.day = $2 WHERE u.id = $1`, [home.unit_id, query.day]);
  return { ...row, left: Math.max(0, row.limit - row.used) };
});
export { OPTIONS };
