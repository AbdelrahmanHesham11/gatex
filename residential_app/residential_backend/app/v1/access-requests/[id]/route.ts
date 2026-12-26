import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, object } from "@/lib/fields";

export const GET = endpoint(byId, async ({ db, params }) => {
  const [request] = await db(
    `SELECT r.id, r.compound_id, r.unit_number, r.role, r.full_name, r.rental_ends_on, r.status, r.needed_document, r.notify_on_approval, r.note,
  r.decided_at, r.created_at, d.label_en AS reason_en, d.label_ar AS reason_ar
       FROM access_requests r LEFT JOIN decision_reasons d ON d.code = r.reason_code WHERE r.id = $1`, [params.id]);
  if (!request) throw notFound();
  return {
    ...request,
    documents: await db("SELECT file_id, kind, created_at FROM access_request_documents WHERE request_id = $1 ORDER BY created_at", [params.id]),
    history: await db("SELECT event, note, created_at FROM access_request_events WHERE request_id = $1 ORDER BY id", [params.id]),
  };
});

export const PATCH = endpoint({ ...byId, body: object({ notify_on_approval: z.boolean() }) }, async ({ db, params, body }) => {
  const rows = await db("UPDATE access_requests SET notify_on_approval = $2 WHERE id = $1 RETURNING id", [params.id, body.notify_on_approval]);
  if (!rows.length) throw notFound();
});
export { OPTIONS };
