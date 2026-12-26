import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { ApiError, notFound } from "@/lib/errors";
import { byId, id, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

export const GET = dash("maintenance", 1, byId, async ({ db, staff, params }) => {
  const [job] = await db<{ category: string }>(
    `SELECT r.id, r.request_no, r.category, r.title, r.description, r.status, r.rating, r.created_at, r.assigned_at, r.closed_at, r.technician_id, s.full_name AS technician, u.number AS unit, a.name AS area,
            m.full_name AS resident, m.contract_mobile AS mobile, ARRAY(SELECT file_id FROM maintenance_photos p WHERE p.request_id = r.id ORDER BY position) AS photos
       FROM maintenance_requests r JOIN units u ON u.id = r.unit_id JOIN areas a ON a.id = u.area_id LEFT JOIN staff s ON s.id = r.technician_id
       LEFT JOIN LATERAL (SELECT full_name, contract_mobile FROM unit_members x WHERE x.residency_id = r.residency_id AND x.user_id = r.user_id ORDER BY x.id DESC LIMIT 1) m ON true WHERE r.id = $1`, [params.id]);
  if (!job) throw notFound();
  return {
    ...job,
    history: await db("SELECT e.event, e.created_at, s.full_name AS by FROM maintenance_events e LEFT JOIN staff s ON s.id = e.staff_id WHERE e.request_id = $1 ORDER BY e.id", [params.id]),
    technicians: await db( // the right skill and the least work first
      `SELECT s.id, s.full_name, EXISTS (SELECT 1 FROM staff_skills k WHERE k.staff_id = s.id AND k.category = $2) AS skilled, (SELECT count(*) FROM maintenance_requests r WHERE r.technician_id = s.id AND r.status <> 'closed') AS open
         FROM staff s WHERE s.compound_id = $1 AND s.kind = 'technician' AND s.status <> 'stopped' ORDER BY 3 DESC, 4, 2`, [staff.compound_id, job.category]),
  };
});

const body = z.discriminatedUnion("action", [object({ action: z.literal("assign"), technician_id: id }), object({ action: z.enum(["start", "close"]) })]);

export const PATCH = dash("maintenance", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  const [job] = await db<{ request_no: number; status: string; technician_id: number | null }>("SELECT request_no, status, technician_id FROM maintenance_requests WHERE id = $1 FOR UPDATE", [params.id]);
  if (!job) throw notFound();
  if (job.status === "closed") throw new ApiError(409, "request_is_closed");
  let about = `R-${job.request_no}`;
  if (body.action === "assign") {
    if (job.technician_id === body.technician_id) return;
    const [t] = await db<{ full_name: string }>("SELECT full_name FROM staff WHERE id = $1 AND kind = 'technician' AND status <> 'stopped'", [body.technician_id]);
    if (!t) throw new ApiError(409, "not_a_technician");
    await db("UPDATE maintenance_requests SET technician_id = $2, assigned_at = now() WHERE id = $1", [params.id, body.technician_id]);
    about += `, ${t.full_name}`;
  } else {
    if (!job.technician_id) throw new ApiError(409, "choose_a_technician");
    if (body.action === "start" && job.status === "in_progress") return;
    await db(body.action === "start" ? "UPDATE maintenance_requests SET status = 'in_progress' WHERE id = $1" : "UPDATE maintenance_requests SET status = 'closed', closed_at = now() WHERE id = $1", [params.id]);
  }
  await db("INSERT INTO maintenance_events (request_id, event, staff_id) VALUES ($1, $2, $3)", [params.id, { assign: "assigned", start: "in_progress", close: "closed" }[body.action], staff.id]);
  await log(db, staff, "maintenance", { assign: "Assigned a technician", start: "Started a request", close: "Closed a request" }[body.action], about);
});
export { OPTIONS };
