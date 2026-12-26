import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const GET = dash("access_requests", 1, byId, async ({ db, params }) => {
  const [request] = await db<{ unit_id: number | null; unit_number: string }>(
    `SELECT r.id, r.unit_id, r.unit_number, r.role, r.full_name, r.rental_ends_on, r.status, r.needed_document, r.note, r.created_at, r.decided_at, d.label_en AS reason_en, d.label_ar AS reason_ar,
            s.full_name AS decided_by, a.mobile, a.mobile_proven
       FROM access_requests r LEFT JOIN decision_reasons d ON d.code = r.reason_code LEFT JOIN staff s ON s.id = r.decided_by CROSS JOIN LATERAL request_applicant(r.id) a WHERE r.id = $1`, [params.id]);
  if (!request) throw notFound();
  const [unit] = await db<{ id: number }>(
    `SELECT u.id, u.number, a.name AS area, t.name AS type, u.owner_name, u.owner_mobile, u.status, u.people_count FROM units u JOIN areas a ON a.id = u.area_id JOIN unit_types t ON t.id = u.unit_type_id
      WHERE u.removed_at IS NULL AND CASE WHEN $1::bigint IS NULL THEN lower(u.number) = lower(btrim($2)) ELSE u.id = $1 END`, [request.unit_id, request.unit_number]);
  return {
    ...request, unit: unit ?? null,
    people: unit ? await db("SELECT full_name, role FROM unit_members WHERE unit_id = $1 AND status = 'active' ORDER BY role, id", [unit.id]) : [],
    documents: await db("SELECT d.file_id, d.kind, d.created_at, f.content_type FROM access_request_documents d JOIN files f ON f.id = d.file_id WHERE d.request_id = $1 ORDER BY d.created_at DESC", [params.id]),
    history: await db("SELECT e.event, e.note, e.created_at, s.full_name AS by FROM access_request_events e LEFT JOIN staff s ON s.id = e.staff_id WHERE e.request_id = $1 ORDER BY e.id", [params.id]),
  };
});
export { OPTIONS };
