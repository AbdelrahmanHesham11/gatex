import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { search } from "@/lib/dash-fields";
import { id, object, START } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ tab: z.enum(["open", "received", "in_progress", "closed"]).default("open"), q: search, before: id.optional() });

/** Open ones oldest first, those without a technician on top. `q` finds a number like R-1001, a name, an apartment, a technician or the problem. */
export const GET = dash("maintenance", 1, { query }, async ({ db, staff, query }) => {
  const which = query.tab === "open" ? "r.status <> 'closed'" : `r.status = '${query.tab}'`;
  return {
    counts: (await db("SELECT count(*) FILTER (WHERE status = 'received') AS received, count(*) FILTER (WHERE status = 'in_progress') AS in_progress FROM maintenance_requests WHERE compound_id = $1 AND status <> 'closed'", [staff.compound_id]))[0],
    jobs: await db(
      `SELECT r.id, r.request_no, r.category, r.title, r.description, r.status, r.rating, r.created_at, r.closed_at, r.technician_id, s.full_name AS technician, u.number AS unit, m.full_name AS resident
         FROM maintenance_requests r JOIN units u ON u.id = r.unit_id LEFT JOIN staff s ON s.id = r.technician_id
         LEFT JOIN LATERAL (SELECT full_name FROM unit_members x WHERE x.residency_id = r.residency_id AND x.user_id = r.user_id ORDER BY x.id DESC LIMIT 1) m ON true
        WHERE r.compound_id = $1 AND ${which} AND r.id < $3
          AND ($2 = '' OR 'r-' || r.request_no = lower($2) OR r.request_no::text = $2 OR position(lower($2) IN lower(concat_ws(' ', r.title, r.description, s.full_name, u.number, m.full_name))) > 0)
        ORDER BY ${query.tab === "closed" ? "r.id DESC LIMIT 30" : "(r.technician_id IS NOT NULL), r.id LIMIT 200"}`, [staff.compound_id, query.q, query.before ?? START]),
  };
});
export { OPTIONS };
