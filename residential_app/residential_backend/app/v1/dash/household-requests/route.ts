import { OPTIONS } from "@/lib/api";
import { listOf, queue } from "@/lib/dash-fields";
import { dash } from "@/lib/staff";

export const GET = dash("household", 1, { query: queue }, async ({ db, query }) => {
  const [where, values] = listOf("r", ["m.full_name", "u.number"], query);
  return {
    counts: (await db("SELECT count(*) AS waiting FROM household_requests WHERE status = 'waiting'"))[0],
    requests: await db(
      `SELECT r.id, r.kind, r.old_value, r.new_value, r.new_can_create_passes, r.new_file_id, r.status, r.note, r.created_at, r.decided_at, u.number AS unit, m.full_name AS name, m.relationship, m.contract_mobile,
              m.can_create_passes, m.photo_file_id, (SELECT x.full_name FROM unit_members x WHERE x.user_id = r.requested_by AND x.unit_id = m.unit_id ORDER BY x.id DESC LIMIT 1) AS asked_by, d.label_en AS reason_en, d.label_ar AS reason_ar, s.full_name AS decided_by
         FROM household_requests r JOIN unit_members m ON m.id = r.member_id JOIN units u ON u.id = m.unit_id LEFT JOIN decision_reasons d ON d.code = r.reason_code LEFT JOIN staff s ON s.id = r.decided_by
        WHERE ${where}`, values),
  };
});
export { OPTIONS };
