import { z } from "zod";
import { approvals, facilities, gate, maintenance, residents, type Period } from "@/lib/analytics";
import { OPTIONS } from "@/lib/api";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const topics = { gate, approvals, maintenance, facilities, residents };
const query = object({ topic: z.enum(["gate", "approvals", "maintenance", "facilities", "residents"]).default("gate"), days: z.enum(["7", "30", "90", "365"]).default("30"), area_id: id.optional() });

/** One subject over the last days, today included, next to the same number of days before. A year is shown by month, so it starts on the first of a month. */
export const GET = dash("analytics", 1, { query }, async ({ db, staff, query }) => {
  const year = query.days === "365";
  const [p] = await db<Omit<Period, "bucket" | "area">>(
    `SELECT id AS compound, timezone AS zone, d.start AS from, d.today AS to, d.start - (d.today - d.start + 1) AS before FROM compounds,
       LATERAL (SELECT (now() AT TIME ZONE timezone)::date AS today) n, LATERAL (SELECT n.today, CASE WHEN $2 = 365 THEN (date_trunc('month', n.today::timestamp) - interval '11 months')::date ELSE n.today - $2::integer + 1 END AS start) d WHERE id = $1`,
    [staff.compound_id, Number(query.days)]);
  const bucket = year ? "month" : "day";
  const found = await topics[query.topic](db, { ...p, bucket, area: query.area_id ?? null });
  return { from: p.from, to: p.to, bucket, ...Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v ?? []])) }; // only lists can be empty here
});
export { OPTIONS };
