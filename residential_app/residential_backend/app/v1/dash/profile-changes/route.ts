import { OPTIONS } from "@/lib/api";
import { listOf, queue } from "@/lib/dash-fields";
import { dash } from "@/lib/staff";

export const GET = dash("profile_changes", 1, { query: queue }, async ({ db, query }) => {
  const [where, values] = listOf("r", ["m.full_name", "u.number"], query);
  return {
    counts: (await db("SELECT count(*) AS waiting FROM profile_changes WHERE status = 'waiting'"))[0],
    requests: await db(
      `SELECT r.id, r.field, r.old_value, r.new_value, r.new_file_id, r.status, r.note, r.created_at, r.decided_at, u.number AS unit, m.full_name AS name, m.contract_mobile AS mobile, m.role, m.photo_file_id, d.label_en AS reason_en, d.label_ar AS reason_ar, s.full_name AS decided_by
         FROM profile_changes r JOIN units u ON u.id = r.unit_id LEFT JOIN decision_reasons d ON d.code = r.reason_code LEFT JOIN staff s ON s.id = r.decided_by
         LEFT JOIN LATERAL (SELECT full_name, contract_mobile, role, photo_file_id FROM unit_members x WHERE x.user_id = r.user_id AND x.unit_id = r.unit_id ORDER BY (x.status = 'active') DESC, x.id DESC LIMIT 1) m ON true
        WHERE ${where}`, values),
  };
});
export { OPTIONS };
