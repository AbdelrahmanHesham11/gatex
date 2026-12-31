import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { at, beyond, cursor, search, split } from "@/lib/dash-fields";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ section: z.enum(["all", "approvals", "units", "maintenance", "news", "settings_team", "facilities", "gate", "platform"]).default("all"), staff_id: id.optional(), q: search, before: cursor });

/** Who did what, newest first. Nobody can change or delete a line: the database refuses it. */
export const GET = dash("activity_log", 1, { query }, async ({ db, staff, query }) => ({
  people: await db("SELECT id, full_name FROM staff WHERE kind = 'office' ORDER BY full_name"),
  lines: await db(
    `SELECT l.id, ${at("l.created_at")} || '_' || l.id AS cursor, l.created_at, l.section, l.action, l.about, s.full_name AS name, l.admin_id IS NOT NULL AS by_gatex
       FROM activity_log l LEFT JOIN staff s ON s.id = l.staff_id
      WHERE l.compound_id = $1 AND ($2 = 'all' OR l.section::text = $2) AND ($3::bigint IS NULL OR l.staff_id = $3) AND ($4 = '' OR position(lower($4) IN lower(concat_ws(' ', l.about, l.action, s.full_name))) > 0) AND ${beyond("l.created_at", "l.id", 5)}
      ORDER BY l.created_at DESC, l.id DESC LIMIT 50`, [staff.compound_id, query.section, query.staff_id, query.q, ...split(query.before)]),
}));
export { OPTIONS };
