import { OPTIONS } from "@/lib/api";
import { page, queue } from "@/lib/dash-fields";
import { START } from "@/lib/fields";
import { dash } from "@/lib/staff";

const list = page("r", "'waiting'");
export const GET = dash("profile_changes", 1, { query: queue }, async ({ db, query }) => ({
  requests: await db(
    `SELECT r.id, r.field, r.old_value, r.new_value, r.new_file_id, r.status, r.note, r.created_at, r.decided_at, u.number AS unit, m.full_name AS name, m.photo_file_id, d.label_en AS reason_en, d.label_ar AS reason_ar
       FROM profile_changes r JOIN units u ON u.id = r.unit_id LEFT JOIN decision_reasons d ON d.code = r.reason_code
       LEFT JOIN LATERAL (SELECT full_name, photo_file_id FROM unit_members x WHERE x.user_id = r.user_id AND x.unit_id = r.unit_id ORDER BY (x.status = 'active') DESC, x.id DESC LIMIT 1) m ON true
      WHERE ${list[query.tab]}`, query.tab === "done" ? [query.before ?? START] : []),
}));
export { OPTIONS };
