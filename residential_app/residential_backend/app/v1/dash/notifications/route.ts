import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const alerts = z.enum(["new_request", "late_review", "no_technician", "neighbour_post", "gate_problem", "rental_ending", "login_change"]);

/** My own notifications, newest first, and which kinds I turned off. */
export const GET = dash(null, 0, { query: object({ before: id.optional() }) }, async ({ db, staff, query }) => ({
  off: (await db<{ alert: string }>("SELECT alert FROM staff_alert_settings WHERE staff_id = $1 AND NOT enabled", [staff.id])).map((a) => a.alert),
  notifications: await db("SELECT id, alert, title, link, read_at, created_at FROM staff_notifications WHERE staff_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT 30", [staff.id, query.before]),
}));

/** Marks as read: one, or everything up to the newest one I saw. Or turns a kind on or off. */
const body = z.union([object({ read: id }), object({ read_up_to: id }), object({ alert: alerts, on: z.boolean() })]);
export const PATCH = dash(null, 0, { body }, async ({ db, staff, body }) => {
  if ("alert" in body) await db("INSERT INTO staff_alert_settings (staff_id, alert, enabled) VALUES ($1, $2, $3) ON CONFLICT (staff_id, alert) DO UPDATE SET enabled = excluded.enabled", [staff.id, body.alert, body.on]);
  else if ("read" in body) await db("UPDATE staff_notifications SET read_at = now() WHERE staff_id = $1 AND id = $2 AND read_at IS NULL", [staff.id, body.read]);
  else await db("UPDATE staff_notifications SET read_at = now() WHERE staff_id = $1 AND id <= $2 AND read_at IS NULL", [staff.id, body.read_up_to]);
});
export { OPTIONS };
