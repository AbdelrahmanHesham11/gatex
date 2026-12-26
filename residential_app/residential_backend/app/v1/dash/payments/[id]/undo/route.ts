import { OPTIONS } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** For money recorded by mistake or given back. The payment stays in the list, marked as returned. */
export const POST = dash("fees", 2, byId, async ({ db, staff, params }) => {
  const [p] = await db<{ receipt_no: number; amount: string; unit: string }>(
    `UPDATE payments p SET status = 'refunded', refunded_amount = p.amount FROM service_fees f JOIN units u ON u.id = f.unit_id
      WHERE f.id = p.service_fee_id AND p.id = $1 AND p.status = 'succeeded' AND p.method = 'office' RETURNING p.receipt_no, p.amount::text, u.number AS unit`, [params.id]);
  if (!p) throw new ApiError(409, "already_decided");
  await log(db, staff, "units", "Returned a payment", `${p.unit}: ${p.amount}, receipt ${p.receipt_no}`);
});
export { OPTIONS };
