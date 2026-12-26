import { endpoint, OPTIONS } from "@/lib/api";
import { unitQuery } from "@/lib/fields";
import { familyOnly, homeOf } from "@/lib/home";

/** Who came in to my home in the last 30 days. */
export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = familyOnly(await homeOf(db, user.id, query.unit_id));
  return {
    entries: await db(
      `SELECT e.id, e.occurred_at, e.kind, e.accepted, e.reject_reason, e.person_name, g.name AS gate FROM gate_entries e JOIN gates g ON g.id = e.gate_id
        WHERE e.residency_id = $1 AND e.occurred_at > now() - interval '30 days' ORDER BY e.occurred_at DESC LIMIT 100`, [home.residency_id]),
  };
});
export { OPTIONS };
