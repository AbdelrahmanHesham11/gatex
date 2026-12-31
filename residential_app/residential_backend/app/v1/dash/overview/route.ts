import { OPTIONS } from "@/lib/api";
import { dash } from "@/lib/staff";

interface Day { day: string; waiting: number; open_jobs: number; guests: number }
interface Overview { late: number; jobs: object; guests: object; today: object[] | null; before: object[] | null; week: Day[] | null; technicians: { id: number }[] | null }

/** What waits for a decision, by the page it belongs to. The oldest come first. */
const WAITING: Record<string, string> = {
  access_requests: `SELECT 'access' AS kind, r.id, r.full_name AS name, r.unit_number AS unit, r.role::text AS what, r.created_at FROM access_requests r WHERE r.status = 'waiting'
    UNION ALL SELECT 'transfer', r.id, r.buyer_name, u.number, NULL, r.created_at FROM ownership_transfers r JOIN units u ON u.id = r.unit_id WHERE r.status = 'waiting'`,
  profile_changes: `SELECT 'profile', r.id, (SELECT full_name FROM unit_members x WHERE x.user_id = r.user_id AND x.unit_id = r.unit_id ORDER BY (x.status = 'active') DESC, x.id DESC LIMIT 1), u.number, r.field::text, r.created_at
      FROM profile_changes r JOIN units u ON u.id = r.unit_id WHERE r.status = 'waiting'
    UNION ALL SELECT 'number', r.id, m.full_name, m.number, NULL, r.created_at FROM login_changes r
      LEFT JOIN LATERAL (SELECT x.full_name, u.number FROM unit_members x JOIN units u ON u.id = x.unit_id WHERE x.user_id = r.user_id ORDER BY (x.status = 'active') DESC, x.id LIMIT 1) m ON true
      WHERE r.status = 'open' AND r.method = 'id_check' AND r.apply_after IS NULL`,
  household: "SELECT 'household', r.id, m.full_name, u.number, r.kind::text, r.created_at FROM household_requests r JOIN unit_members m ON m.id = r.member_id JOIN units u ON u.id = m.unit_id WHERE r.status = 'waiting'",
};

/** The first page. Each part is there only for employees who may open the page it comes from. */
export const GET = dash(null, 0, {}, async ({ db, staff }) => {
  const can = new Set((await db<{ page: string }>("SELECT page FROM staff_permissions WHERE staff_id = $1", [staff.id])).map((p) => p.page));
  const [{ o }] = await db<{ o: Overview }>("SELECT dash_overview($1) AS o", [staff.compound_id]);
  const decides = Object.keys(WAITING).filter((p) => can.has(p)), all = decides.length === 3;
  const waiting = decides.length ? await db(`SELECT * FROM (${decides.map((p) => WAITING[p]).join(" UNION ALL ")}) q (kind, id, name, unit, what, created_at) ORDER BY created_at, id LIMIT 30`) : undefined;
  const [fees] = can.has("fees") ? await db(
    `SELECT coalesce(sum(amount), 0)::text AS billed, coalesce(sum(paid), 0)::text AS paid, count(*) FILTER (WHERE state <> 'paid') AS unpaid_bills
       FROM fee_balances WHERE compound_id = $1 AND month = (SELECT date_trunc('month', now() AT TIME ZONE timezone)::date FROM compounds WHERE id = $1)`, [staff.compound_id]) : [];
  const bookings = can.has("facilities") ? await db(
    `SELECT b.id, b.start_time::text, b.people, u.number AS unit, f.name_en, f.name_ar FROM bookings b JOIN facilities f ON f.id = b.facility_id JOIN units u ON u.id = b.unit_id
      WHERE b.compound_id = $1 AND b.day = (SELECT (now() AT TIME ZONE timezone)::date FROM compounds WHERE id = $1) AND b.status = 'booked' ORDER BY b.start_time, b.id LIMIT 50`, [staff.compound_id]) : undefined;
  const skills = can.has("maintenance") ? new Map((await db<{ staff_id: number; skills: string[] }>("SELECT staff_id, array_agg(category::text ORDER BY category) AS skills FROM staff_skills GROUP BY staff_id")).map((s) => [s.staff_id, s.skills])) : undefined;
  const week = (key: "waiting" | "open_jobs" | "guests") => (o.week ?? []).map((d) => ({ day: d.day, n: d[key] })); // the 7 days before today
  return {
    waiting, late: all ? o.late : undefined, waiting_week: all ? week("waiting") : undefined,
    jobs: can.has("maintenance") ? { ...o.jobs, week: week("open_jobs") } : undefined,
    technicians: skills && (o.technicians ?? []).map((p) => ({ ...p, skills: skills.get(p.id) ?? [] })),
    guests: can.has("guest_passes") ? { ...o.guests, week: week("guests") } : undefined,
    entries: can.has("gate_entries") ? {
      today: o.today ?? [], before: o.before ?? [],
      week: await db("SELECT day, sum(accepted)::int AS n FROM gate_hourly WHERE compound_id = $1 AND day >= (SELECT (now() AT TIME ZONE timezone)::date - 7 FROM compounds WHERE id = $1) GROUP BY day ORDER BY day", [staff.compound_id]),
    } : undefined,
    fees, bookings,
  };
});
export { OPTIONS };
