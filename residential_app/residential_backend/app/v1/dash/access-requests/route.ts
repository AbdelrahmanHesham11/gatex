import { OPTIONS } from "@/lib/api";
import { listOf, queue } from "@/lib/dash-fields";
import { dash } from "@/lib/staff";

export const GET = dash("access_requests", 1, { query: queue }, async ({ db, query }) => {
  const [where, values] = listOf("r", ["r.full_name", "r.unit_number", "a.mobile"], query);
  return {
    counts: (await db("SELECT count(*) FILTER (WHERE status = 'waiting') AS waiting, count(*) FILTER (WHERE status = 'document_needed') AS document_needed FROM access_requests WHERE status IN ('waiting', 'document_needed')"))[0],
    requests: await db(
      `SELECT r.id, r.unit_number, r.role, r.full_name, r.status, r.created_at, r.decided_at, a.mobile, r.needed_document,
              ARRAY(SELECT d.kind::text FROM access_request_documents d WHERE d.request_id = r.id GROUP BY d.kind ORDER BY d.kind) AS documents
         FROM access_requests r CROSS JOIN LATERAL request_applicant(r.id) a WHERE ${where}`, values),
  };
});
export { OPTIONS };
