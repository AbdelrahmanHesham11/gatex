import { endpoint, OPTIONS } from "@/lib/api";
import { unitQuery } from "@/lib/fields";
import { homeOf } from "@/lib/home";

/** My own last scan in the past 5 minutes. Ask every few seconds while the Digital ID is open, to show "Scanned successfully". */
export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  const [scan] = await db(
    `SELECT e.id, e.occurred_at, e.accepted, e.reject_reason, g.name AS gate FROM gate_entries e JOIN gates g ON g.id = e.gate_id
      WHERE e.residency_id = $1 AND e.member_id = $2 AND e.occurred_at > now() - interval '5 minutes' ORDER BY e.occurred_at DESC LIMIT 1`,
    [home.residency_id, home.member_id]);
  return { scan: scan ?? null };
});
export { OPTIONS };
