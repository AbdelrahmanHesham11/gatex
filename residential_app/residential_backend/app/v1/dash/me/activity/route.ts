import { OPTIONS } from "@/lib/api";
import { dash } from "@/lib/staff";

/** The last things I did myself. The whole list needs the permission for the activity log. */
export const GET = dash(null, 0, {}, async ({ db, staff }) => ({
  lines: await db("SELECT id, created_at, section, action, about FROM activity_log WHERE compound_id = $1 AND staff_id = $2 ORDER BY created_at DESC, id DESC LIMIT 6", [staff.compound_id, staff.id]),
}));
export { OPTIONS };
