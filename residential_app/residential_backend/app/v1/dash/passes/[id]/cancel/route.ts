import { OPTIONS } from "@/lib/api";
import { note, reason } from "@/lib/dash-fields";
import { ApiError, notFound } from "@/lib/errors";
import { byId, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** The code stops working at once and the resident is told why. The apartment gets this pass back for that day. */
export const POST = dash("guest_passes", 2, { ...byId, body: object({ reason, note }) }, async ({ db, staff, params, body }) => {
  const known = await db("SELECT 1 FROM decision_reasons WHERE code = $1 AND flow = 'pass' AND code NOT IN ('pass.moved_out', 'pass.member_removed', 'pass.not_allowed')", [body.reason]);
  if (!known.length) throw new ApiError(409, "reason_needed");
  const [pass] = await db<{ pass_no: number; guest_name: string; unit: string; open: boolean }>(
    `SELECT p.pass_no, p.guest_name, u.number AS unit, p.status = 'active' AND p.visit_date >= (now() AT TIME ZONE c.timezone)::date AS open
       FROM guest_passes p JOIN units u ON u.id = p.unit_id JOIN compounds c ON c.id = p.compound_id WHERE p.id = $1 FOR UPDATE OF p`, [params.id]);
  if (!pass) throw notFound();
  if (!pass.open) throw new ApiError(409, "pass_is_final");
  await db("UPDATE guest_passes SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = $2, reason_code = $3, note = $4 WHERE id = $1", [params.id, staff.id, body.reason, body.note]);
  await log(db, staff, "gate", "Cancelled a guest pass", `G-${pass.pass_no}, ${pass.guest_name}, ${pass.unit}`);
});
export { OPTIONS };
