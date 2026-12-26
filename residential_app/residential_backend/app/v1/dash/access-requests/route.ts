import { OPTIONS } from "@/lib/api";
import { page, queue } from "@/lib/dash-fields";
import { START } from "@/lib/fields";
import { dash } from "@/lib/staff";

const list = page("r", "'waiting','document_needed'");
export const GET = dash("access_requests", 1, { query: queue }, async ({ db, query }) => ({
  requests: await db(`SELECT r.id, r.unit_number, r.role, r.full_name, r.status, r.created_at, r.decided_at FROM access_requests r WHERE ${list[query.tab]}`, query.tab === "done" ? [query.before ?? START] : []),
}));
export { OPTIONS };
