import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { id, object, START } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ tab: z.enum(["open", "closed"]).default("open"), before: id.optional() });

/** Open ones oldest first, those without a technician on top. */
export const GET = dash("maintenance", 1, { query }, async ({ db, staff, query }) => ({
  jobs: await db(
    `SELECT r.id, r.request_no, r.category, r.title, r.description, r.status, r.rating, r.created_at, r.closed_at, r.technician_id, s.full_name AS technician, u.number AS unit
       FROM maintenance_requests r JOIN units u ON u.id = r.unit_id LEFT JOIN staff s ON s.id = r.technician_id WHERE r.compound_id = $1 AND
       ${query.tab === "open" ? "r.status <> 'closed' ORDER BY (r.technician_id IS NOT NULL), r.id LIMIT 200" : "r.status = 'closed' AND r.id < $2 ORDER BY r.id DESC LIMIT 30"}`,
    query.tab === "open" ? [staff.compound_id] : [staff.compound_id, query.before ?? START]),
}));
export { OPTIONS };
