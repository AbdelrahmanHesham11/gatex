import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { shareUrl, type Pass } from "@/lib/passes";

export const GET = endpoint(byId, async ({ db, params }) => {
  const [pass] = await db<Pass>(
    `SELECT p.id, p.unit_id, p.pass_no, p.share_code, p.guest_name, p.guest_mobile, p.visit_date, p.status, p.entered_at, g.name AS gate, p.cancelled_at,
            p.created_at, d.label_en AS reason_en, d.label_ar AS reason_ar
       FROM guest_passes p LEFT JOIN gates g ON g.id = p.entered_gate_id LEFT JOIN decision_reasons d ON d.code = p.reason_code WHERE p.id = $1`, [params.id]);
  if (!pass) throw notFound();
  return shareUrl(pass);
});
export { OPTIONS };
