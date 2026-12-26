import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, money, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** Money paid at the office. The database refuses more than what is left. */
export const POST = dash("fees", 2, { ...byId, body: object({ amount: money }) }, async ({ db, staff, params, body }) => {
  const [fee] = await db<{ unit: string; month: string }>("SELECT u.number AS unit, to_char(f.month, 'YYYY-MM') AS month FROM service_fees f JOIN units u ON u.id = f.unit_id WHERE f.id = $1", [params.id]);
  if (!fee) throw notFound();
  const [payment] = await db<{ receipt_no: number }>(
    "INSERT INTO payments (compound_id, service_fee_id, amount, method, status, recorded_by, paid_at) VALUES ($1, $2, $3, 'office', 'succeeded', $4, now()) RETURNING id, receipt_no",
    [staff.compound_id, params.id, body.amount, staff.id]);
  await log(db, staff, "units", "Recorded a payment", `${fee.unit}, ${fee.month}: ${body.amount}, receipt ${payment.receipt_no}`);
  return Response.json(payment, { status: 201 });
});
export { OPTIONS };
