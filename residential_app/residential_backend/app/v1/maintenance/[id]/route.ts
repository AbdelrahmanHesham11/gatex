import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";

export const GET = endpoint(byId, async ({ db, user, params }) => {
  const [request] = await db(
    `SELECT r.id, r.unit_id, r.request_no, r.category, r.title, r.description, r.status, r.rating, s.full_name AS technician, r.assigned_at, r.closed_at,
            r.created_at, r.user_id = $2 AS made_by_me
       FROM maintenance_requests r LEFT JOIN staff s ON s.id = r.technician_id WHERE r.id = $1`, [params.id, user.id]);
  if (!request) throw notFound();
  return {
    ...request,
    photo_file_ids: (await db<{ file_id: number }>("SELECT file_id FROM maintenance_photos WHERE request_id = $1 ORDER BY position", [params.id])).map((p) => p.file_id),
    history: await db("SELECT event, created_at FROM maintenance_events WHERE request_id = $1 ORDER BY id", [params.id]),
  };
});
export { OPTIONS };
