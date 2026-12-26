import { endpoint, OPTIONS } from "@/lib/api";
import { unitQuery } from "@/lib/fields";
import { familyOnly, homeOf } from "@/lib/home";

/** The owners' monthly fees with what was paid. Money is text ("2000.00") so no phone rounds it. */
export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = familyOnly(await homeOf(db, user.id, query.unit_id));
  return {
    fees: await db(
      `SELECT f.id, f.month, f.amount, f.due_on, f.paid, f.remaining, f.state,
              (SELECT coalesce(jsonb_agg(jsonb_build_object('receipt_no', p.receipt_no, 'amount', p.amount::text, 'refunded', p.refunded_amount::text, 'method', p.method,
                 'paid_at', p.paid_at) ORDER BY p.id), '[]') FROM payments p WHERE p.service_fee_id = f.id AND p.status IN ('succeeded', 'refunded')) AS payments
         FROM fee_balances f WHERE f.residency_id = $1 ORDER BY f.month DESC LIMIT 36`, [home.residency_id]),
  };
});
export { OPTIONS };
