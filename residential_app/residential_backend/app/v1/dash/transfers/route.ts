import { OPTIONS } from "@/lib/api";
import { page, queue } from "@/lib/dash-fields";
import { START } from "@/lib/fields";
import { dash } from "@/lib/staff";

const list = page("r", "'waiting'");
export const GET = dash("access_requests", 1, { query: queue }, async ({ db, query }) => ({
  requests: await db(
    `SELECT r.id, u.number AS unit, r.buyer_name, r.buyer_mobile, r.buyer_email, r.contract_file_id, r.buyer_id_file_id, r.status, r.note, r.created_at, r.decided_at, d.label_en AS reason_en, d.label_ar AS reason_ar,
            (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'accepted', EXISTS (SELECT 1 FROM transfer_answers a WHERE a.transfer_id = r.id AND a.member_id = m.id AND a.accepted)) ORDER BY m.id)
               FROM unit_members m WHERE m.residency_id = r.residency_id AND m.role = 'owner' AND m.status = 'active') AS owners,
            (SELECT coalesce(sum(remaining), 0)::text FROM fee_balances b WHERE b.residency_id = r.residency_id AND remaining > 0) AS unpaid
       FROM ownership_transfers r JOIN units u ON u.id = r.unit_id LEFT JOIN decision_reasons d ON d.code = r.reason_code WHERE ${list[query.tab]}`, query.tab === "done" ? [query.before ?? START] : []),
}));
export { OPTIONS };
