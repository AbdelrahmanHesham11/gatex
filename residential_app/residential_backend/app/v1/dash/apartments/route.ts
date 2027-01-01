import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { search } from "@/lib/dash-fields";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const query = object({ q: search, area_id: id.optional(), status: z.enum(["all", "owner_lives", "rented", "empty"]).default("all"), after: id.optional() });

/** Every apartment and who uses it, 50 at a time. `q` finds a number, a name or a mobile number. `after` = the last one you have. */
export const GET = dash("units", 1, { query }, async ({ db, query }) => ({
  counts: await db("SELECT status, count(*) AS n, sum(people_count) AS people FROM units WHERE removed_at IS NULL AND ($1::bigint IS NULL OR area_id = $1) GROUP BY status", [query.area_id]),
  apartments: await db(
    `SELECT u.id, u.number, a.name AS area, t.name AS type, u.status, u.people_count, u.owner_name, m.full_name AS name, m.contract_mobile AS mobile, m.role, m.user_id IS NOT NULL AS joined,
            (SELECT contract_ends_on FROM residencies d WHERE d.unit_id = u.id AND d.kind = 'tenant' AND d.ended_at IS NULL) AS rental_ends_on
       FROM units u JOIN areas a ON a.id = u.area_id JOIN unit_types t ON t.id = u.unit_type_id
       LEFT JOIN LATERAL (SELECT full_name, contract_mobile, role, user_id FROM unit_members WHERE unit_id = u.id AND status = 'active' AND role <> 'household' ORDER BY (role = 'tenant') DESC, id LIMIT 1) m ON true
      WHERE u.removed_at IS NULL AND ($1 = 'all' OR u.status::text = $1) AND ($2::bigint IS NULL OR u.area_id = $2)
        AND ($3 = '' OR position(lower($3) IN lower(u.number)) > 0 OR position(lower($3) IN lower(coalesce(u.owner_name, ''))) > 0
             OR EXISTS (SELECT 1 FROM unit_members x WHERE x.unit_id = u.id AND x.status = 'active' AND (position(lower($3) IN lower(x.full_name)) > 0 OR position($3 IN x.contract_mobile) > 0)))
        AND ($4::bigint IS NULL OR (u.number, u.id) > (SELECT number, id FROM units WHERE id = $4))
      ORDER BY u.number, u.id LIMIT 50`, [query.status, query.area_id, query.q, query.after]),
}));
export { OPTIONS };
