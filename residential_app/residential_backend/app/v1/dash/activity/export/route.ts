import { OPTIONS } from "@/lib/api";
import { csv, MOST_LINES } from "@/lib/csv";
import { range } from "@/lib/dash-fields";
import { dash, log } from "@/lib/staff";

/** The log of up to a year as a file for Excel. Taking it is a line in the log too. */
export const GET = dash("activity_log", 1, { query: range(366) }, async ({ db, staff, query }) => {
  const lines = await db<{ time: string; name: string | null; by_gatex: boolean; action: string; about: string }>(
    `SELECT to_char(l.created_at AT TIME ZONE c.timezone, 'YYYY-MM-DD HH24:MI') AS time, s.full_name AS name, l.admin_id IS NOT NULL AS by_gatex, l.action, l.about
       FROM compounds c JOIN activity_log l ON l.compound_id = c.id AND l.created_at >= $2::date::timestamp AT TIME ZONE c.timezone AND l.created_at < ($3::date + 1)::timestamp AT TIME ZONE c.timezone LEFT JOIN staff s ON s.id = l.staff_id
      WHERE c.id = $1 ORDER BY l.created_at, l.id LIMIT ${MOST_LINES + 1}`, [staff.compound_id, query.from, query.to]);
  await log(db, staff, "settings_team", "Exported the activity log", `${query.from} – ${query.to}`);
  return csv(`activity-${query.from}-${query.to}`, query.lang === "ar" ? ["الوقت", "الشخص", "الإجراء", "بخصوص"] : ["Time", "Person", "What they did", "About"],
    lines.map((l) => [l.time, l.name ?? (l.by_gatex ? "GateX" : ""), l.action, l.about]));
});
export { OPTIONS };
