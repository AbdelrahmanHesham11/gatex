import { OPTIONS } from "@/lib/api";
import { listOf, queue } from "@/lib/dash-fields";
import { dash } from "@/lib/staff";

export const GET = dash("access_requests", 1, { query: queue }, async ({ db, query }) => {
  const [where, values] = listOf("r", ["r.buyer_name", "u.number", "r.buyer_mobile"], query);
  return {
    counts: (await db("SELECT count(*) AS waiting FROM ownership_transfers WHERE status = 'waiting'"))[0],
    requests: await db(
      `SELECT r.id, u.number AS unit, r.buyer_name, r.buyer_mobile, r.buyer_email, r.contract_file_id, r.buyer_id_file_id, r.status, r.note, r.created_at, r.decided_at, d.label_en AS reason_en, d.label_ar AS reason_ar, s.full_name AS decided_by,
              (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'accepted', EXISTS (SELECT 1 FROM transfer_answers a WHERE a.transfer_id = r.id AND a.member_id = m.id AND a.accepted)) ORDER BY m.id)
                 FROM unit_members m WHERE m.residency_id = r.residency_id AND m.role = 'owner' AND m.status = 'active') AS owners,
              (SELECT coalesce(sum(remaining), 0)::text FROM fee_balances b WHERE b.residency_id = r.residency_id AND remaining > 0) AS unpaid
         FROM ownership_transfers r JOIN units u ON u.id = r.unit_id LEFT JOIN decision_reasons d ON d.code = r.reason_code LEFT JOIN staff s ON s.id = r.decided_by WHERE ${where}`, values),
  };
});
export { OPTIONS };
