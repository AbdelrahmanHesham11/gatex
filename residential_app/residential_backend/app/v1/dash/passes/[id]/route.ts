import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const GET = dash("guest_passes", 1, byId, async ({ db, params }) => {
  const [pass] = await db(
    `SELECT p.id, p.pass_no, p.guest_name, p.guest_mobile, p.visit_date, p.status, p.created_at, p.entered_at, g.name AS gate, u.number AS unit, a.name AS area,
            m.full_name AS resident, m.contract_mobile AS resident_mobile, p.cancelled_at, s.full_name AS cancelled_by, p.reason_code IN ('pass.moved_out', 'pass.member_removed', 'pass.not_allowed') AS cancelled_by_system,
            r.label_en AS reason_en, r.label_ar AS reason_ar, p.note, p.status = 'active' AND p.visit_date >= (now() AT TIME ZONE c.timezone)::date AS can_cancel
       FROM guest_passes p JOIN units u ON u.id = p.unit_id JOIN areas a ON a.id = u.area_id JOIN compounds c ON c.id = p.compound_id LEFT JOIN gates g ON g.id = p.entered_gate_id
       LEFT JOIN staff s ON s.id = p.cancelled_by_staff LEFT JOIN decision_reasons r ON r.code = p.reason_code
       LEFT JOIN LATERAL (SELECT full_name, contract_mobile FROM unit_members WHERE residency_id = p.residency_id AND user_id = p.created_by ORDER BY id DESC LIMIT 1) m ON true
      WHERE p.id = $1`, [params.id]);
  if (!pass) throw notFound();
  return {
    ...pass,
    scans: await db(`SELECT e.occurred_at, e.accepted, e.reject_reason, g.name AS gate FROM gate_entries e JOIN gates g ON g.id = e.gate_id
                      WHERE e.guest_pass_id = $1 AND e.occurred_at >= $2 ORDER BY e.occurred_at DESC LIMIT 20`, [params.id, pass.created_at]),
  };
});
export { OPTIONS };
