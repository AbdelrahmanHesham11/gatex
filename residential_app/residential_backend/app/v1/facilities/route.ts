import { endpoint, OPTIONS } from "@/lib/api";
import { unitQuery } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    facilities: await db(
      `SELECT id, name_en, name_ar, mode, capacity, max_per_booking, max_per_unit_day, book_days_ahead, session_minutes, ARRAY(SELECT d::int FROM jsonb_object_keys(hours) d ORDER BY d) AS open_weekdays, photo_file_id
         FROM facilities WHERE compound_id = $1 AND is_on ORDER BY id`, [home.compound_id]),
  };
});
export { OPTIONS };
