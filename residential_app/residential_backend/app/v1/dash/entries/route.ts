import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { at, beyond, cursor, search, split } from "@/lib/dash-fields";
import { day, id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ day: day.optional(), result: z.enum(["all", "entered", "refused"]).default("all"), kind: z.enum(["all", "resident", "guest"]).default("all"), gate_id: id.optional(), q: search, before: cursor });

/** Every scan at the gates on one day, newest first. Without a day: today. */
export const GET = dash("gate_entries", 1, { query }, async ({ db, staff, query }) => {
  const [c] = await db<{ day: string; from: Date; to: Date }>(
    `SELECT d AS day, d::timestamp AT TIME ZONE timezone AS from, (d + 1)::timestamp AT TIME ZONE timezone AS to
       FROM compounds, LATERAL (SELECT coalesce($2::date, (now() AT TIME ZONE timezone)::date) AS d) x WHERE id = $1`, [staff.compound_id, query.day]);
  return {
    day: c.day,
    counts: (await db("SELECT count(*) FILTER (WHERE accepted AND kind = 'resident') AS residents, count(*) FILTER (WHERE accepted AND kind = 'guest') AS guests, count(*) FILTER (WHERE NOT accepted) AS refused FROM gate_entries WHERE compound_id = $1 AND occurred_at >= $2 AND occurred_at < $3", [staff.compound_id, c.from, c.to]))[0],
    entries: await db(
      `SELECT e.id, ${at("e.occurred_at")} || '_' || e.id AS cursor, e.occurred_at, e.kind, e.accepted, e.reject_reason, e.person_name, u.number AS unit, g.name AS gate, s.full_name AS guard, e.guest_pass_id
         FROM gate_entries e JOIN gates g ON g.id = e.gate_id LEFT JOIN units u ON u.id = e.unit_id LEFT JOIN staff s ON s.id = e.guard_id
        WHERE e.compound_id = $1 AND e.occurred_at >= $2 AND e.occurred_at < $3 AND ($4 = 'all' OR e.accepted = ($4 = 'entered')) AND ($5 = 'all' OR e.kind::text = $5) AND ($6::bigint IS NULL OR e.gate_id = $6)
          AND ($7 = '' OR position(lower($7) IN lower(e.person_name)) > 0 OR position(lower($7) IN lower(coalesce(u.number, ''))) > 0) AND ${beyond("e.occurred_at", "e.id", 8)}
        ORDER BY e.occurred_at DESC, e.id DESC LIMIT 50`, [staff.compound_id, c.from, c.to, query.result, query.kind, query.gate_id, query.q, ...split(query.before)]),
  };
});
export { OPTIONS };
