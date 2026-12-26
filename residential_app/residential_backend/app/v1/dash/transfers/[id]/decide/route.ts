import { OPTIONS } from "@/lib/api";
import { decision } from "@/lib/dash-fields";
import { ApiError } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

export const POST = dash("access_requests", 2, { ...byId, body: decision }, async ({ db, staff, params, body }) => {
  if (body.approve) await db("SELECT staff_approve_transfer($1, NULL, $2)", [staff.id, params.id]);
  else {
    if (!(await db("SELECT 1 FROM decision_reasons WHERE code = $1 AND flow = 'transfer'", [body.reason])).length) throw new ApiError(409, "reason_needed");
    const rows = await db("UPDATE ownership_transfers SET status = 'rejected', reason_code = $2, note = $3, decided_by = $4, decided_at = now() WHERE id = $1 AND status = 'waiting' RETURNING id", [params.id, body.reason, body.note, staff.id]);
    if (!rows.length) throw new ApiError(409, "already_decided");
  }
  const [t] = await db<{ number: string; buyer_name: string }>("SELECT u.number, r.buyer_name FROM ownership_transfers r JOIN units u ON u.id = r.unit_id WHERE r.id = $1", [params.id]);
  await log(db, staff, "approvals", body.approve ? "Approved a transfer" : "Rejected a transfer", `${t.number}, ${t.buyer_name}`);
});
export { OPTIONS };
