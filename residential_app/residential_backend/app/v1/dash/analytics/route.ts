import { z } from "zod";
import { approvals, facilities, gate, maintenance, residents, type Period } from "@/lib/analytics";
import { OPTIONS } from "@/lib/api";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const topics = { gate, approvals, maintenance, facilities, residents };
const query = object({ topic: z.enum(["gate", "approvals", "maintenance", "facilities", "residents"]).default("gate"), days: z.enum(["7", "30", "90", "365", "month", "quarter", "half", "year"]).default("30"), area_id: id.optional() });

/** One subject over the last days or since a month, quarter, half-year or year began, today included, next to the same number of days before.
 *  Longer than 100 days is shown by month, so the last 12 months start on the first of a month. */
export const GET = dash("analytics", 1, { query }, async ({ db, staff, query }) => {
  const [p] = await db<Omit<Period, "bucket" | "area"> & { days: number }>(
    `SELECT id AS compound, timezone AS zone, d.start AS from, d.today AS to, d.start - (d.today - d.start + 1) AS before, d.today - d.start + 1 AS days FROM compounds,
       LATERAL (SELECT (now() AT TIME ZONE timezone)::date AS today) n, LATERAL (SELECT n.today, CASE $2
         WHEN '365' THEN (date_trunc('month', n.today::timestamp) - interval '11 months')::date
         WHEN 'half' THEN (date_trunc('year', n.today::timestamp) + CASE WHEN extract(month FROM n.today) > 6 THEN interval '6 months' ELSE interval '0' END)::date
         WHEN 'month' THEN date_trunc('month', n.today::timestamp)::date WHEN 'quarter' THEN date_trunc('quarter', n.today::timestamp)::date WHEN 'year' THEN date_trunc('year', n.today::timestamp)::date
         ELSE n.today - $3::integer + 1 END AS start) d WHERE id = $1`,
    [staff.compound_id, query.days, Number(query.days) || 0]);
  const bucket = p.days > 100 ? "month" as const : "day" as const, area = query.area_id ?? null;
  const found = await topics[query.topic](db, { ...p, bucket, area });
  return { from: p.from, to: p.to, bucket, ...Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v ?? []])) }; // only lists can be empty here
});
export { OPTIONS };
