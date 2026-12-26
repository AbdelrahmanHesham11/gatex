import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const GET = dash("fees", 1, byId, async ({ db, params }) => {
  const [fee] = await db<{ unit_id: number }>(
    "SELECT b.id, b.unit_id, u.number AS unit, b.month, b.amount::text, b.paid::text, b.remaining::text, b.due_on, b.state FROM fee_balances b JOIN units u ON u.id = b.unit_id WHERE b.id = $1", [params.id]);
  if (!fee) throw notFound();
  return {
    ...fee,
    payments: await db(
      `SELECT p.id, p.receipt_no, p.amount::text, p.refunded_amount::text, p.method, p.status, p.paid_at, s.full_name AS by FROM payments p LEFT JOIN staff s ON s.id = p.recorded_by
        WHERE p.service_fee_id = $1 AND p.status IN ('succeeded','refunded') ORDER BY p.id`, [params.id]),
    others: await db("SELECT id, month, remaining::text FROM fee_balances WHERE unit_id = $1 AND id <> $2 AND remaining > 0 ORDER BY month LIMIT 24", [fee.unit_id, params.id]),
  };
});
export { OPTIONS };
