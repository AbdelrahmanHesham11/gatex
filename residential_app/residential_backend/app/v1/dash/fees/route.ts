import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/), state: z.enum(["all", "unpaid", "part_paid", "paid"]).default("all"), q: z.string().trim().max(40).default(""), after: id.optional() });

/** One month: the totals, the fee of each type, and the apartments 50 at a time. */
export const GET = dash("fees", 1, { query }, async ({ db, staff, query }) => {
  const month = `${query.month}-01`;
  const [totals] = await db(
    `SELECT count(*) AS bills, count(*) FILTER (WHERE state = 'paid') AS paid_bills, coalesce(sum(amount), 0)::text AS billed, coalesce(sum(paid), 0)::text AS paid, coalesce(sum(greatest(remaining, 0)), 0)::text AS remaining
       FROM fee_balances WHERE compound_id = $1 AND month = $2`, [staff.compound_id, month]);
  return {
    totals,
    types: await db("SELECT id, name, monthly_fee::text FROM unit_types ORDER BY name"),
    fees: await db(
      `SELECT b.id, u.number AS unit, u.owner_name, b.amount::text, b.paid::text, b.remaining::text, b.due_on, b.state,
              (SELECT m.full_name FROM unit_members m WHERE m.residency_id = b.residency_id AND m.role = 'owner' AND m.status = 'active' ORDER BY m.id LIMIT 1) AS owner
         FROM fee_balances b JOIN units u ON u.id = b.unit_id
        WHERE b.compound_id = $1 AND b.month = $2 AND ($3 = 'all' OR b.state = $3) AND position(lower($4) IN lower(u.number)) > 0 AND b.id > $5 ORDER BY b.id LIMIT 50`,
      [staff.compound_id, month, query.state, query.q, query.after ?? 0]),
  };
});
export { OPTIONS };
