import { OPTIONS } from "@/lib/api";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

/** The latest five of everything that happened in one apartment, by the page it belongs to. */
const PARTS: Record<string, [name: string, sql: string]> = {
  access_requests: ["requests", `SELECT 'access' AS kind, id, full_name AS name, role::text AS what, status::text, created_at FROM access_requests WHERE unit_id = $1
     UNION ALL SELECT 'transfer', id, buyer_name, NULL, status::text, created_at FROM ownership_transfers WHERE unit_id = $1`],
  profile_changes: ["changes", "SELECT 'profile' AS kind, id, (SELECT full_name FROM unit_members x WHERE x.user_id = r.user_id AND x.unit_id = r.unit_id ORDER BY x.id DESC LIMIT 1) AS name, field::text AS what, status::text, created_at FROM profile_changes r WHERE unit_id = $1"],
  household: ["household", "SELECT 'household' AS kind, r.id, m.full_name AS name, r.kind::text AS what, r.status::text, r.created_at FROM household_requests r JOIN unit_members m ON m.id = r.member_id WHERE m.unit_id = $1"],
  maintenance: ["maintenance", "SELECT id, coalesce(title, description) AS name, category::text AS what, status::text, created_at FROM maintenance_requests WHERE unit_id = $1"],
  facilities: ["bookings", "SELECT b.id, f.name_en, f.name_ar, b.day, b.start_time::text, b.status::text, b.day + b.start_time AS created_at FROM bookings b JOIN facilities f ON f.id = b.facility_id WHERE b.unit_id = $1"],
  guest_passes: ["passes", "SELECT id, guest_name AS name, visit_date AS day, status::text, created_at FROM guest_passes WHERE unit_id = $1"],
  gate_entries: ["entries", "SELECT e.id, e.person_name AS name, e.kind::text AS what, e.accepted, g.name AS gate, e.occurred_at AS created_at FROM gate_entries e JOIN gates g ON g.id = e.gate_id WHERE e.unit_id = $1 AND e.occurred_at > now() - interval '30 days'"],
};

export const GET = dash("units", 1, byId, async ({ db, staff, params }) => {
  const can = new Set((await db<{ page: string }>("SELECT page FROM staff_permissions WHERE staff_id = $1", [staff.id])).map((p) => p.page));
  const parts: Record<string, { n: number; rows: unknown[] }> = {};
  for (const [page, [name, sql]] of Object.entries(PARTS)) {
    if (!can.has(page)) continue;
    const rows = await db<{ n: number }>(`SELECT q.*, count(*) OVER () AS n FROM (${sql}) q ORDER BY created_at DESC, id DESC LIMIT 5`, [params.id]);
    parts[name] = { n: rows[0]?.n ?? 0, rows: rows.map(({ n: _, ...row }) => row) };
  }
  return parts;
});
export { OPTIONS };
