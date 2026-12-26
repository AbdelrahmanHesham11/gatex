import { OPTIONS } from "@/lib/api";
import { dash } from "@/lib/staff";

interface Overview { late: number; jobs: object; guests: object; today: { hour: number; n: number }[] | null; technicians: object[] | null }

/** The first page. Each part is there only for employees who may open the page it comes from. */
export const GET = dash(null, 0, {}, async ({ db, staff }) => {
  const can = new Set((await db<{ page: string }>("SELECT page FROM staff_permissions WHERE staff_id = $1", [staff.id])).map((p) => p.page));
  const [{ o }] = await db<{ o: Overview }>("SELECT dash_overview($1) AS o", [staff.compound_id]);
  const [fees] = can.has("fees") ? await db(
    `SELECT coalesce(sum(amount), 0)::text AS billed, coalesce(sum(paid), 0)::text AS paid, count(*) FILTER (WHERE state <> 'paid') AS unpaid_bills
       FROM fee_balances WHERE compound_id = $1 AND month = (SELECT date_trunc('month', now() AT TIME ZONE timezone)::date FROM compounds WHERE id = $1)`, [staff.compound_id]) : [];
  const bookings = can.has("facilities") ? await db(
    `SELECT b.id, b.start_time::text, b.people, u.number AS unit, f.name_en, f.name_ar FROM bookings b JOIN facilities f ON f.id = b.facility_id JOIN units u ON u.id = b.unit_id
      WHERE b.compound_id = $1 AND b.day = (SELECT (now() AT TIME ZONE timezone)::date FROM compounds WHERE id = $1) AND b.status = 'booked' ORDER BY b.start_time, b.id LIMIT 50`, [staff.compound_id]) : undefined;
  const hours = new Map<number, number>();
  for (const q of o.today ?? []) hours.set(q.hour, (hours.get(q.hour) ?? 0) + q.n);
  return {
    late: can.has("access_requests") && can.has("profile_changes") && can.has("household") ? o.late : undefined,
    jobs: can.has("maintenance") ? o.jobs : undefined,
    technicians: can.has("maintenance") ? o.technicians ?? [] : undefined,
    guests: can.has("guest_passes") ? o.guests : undefined,
    entries: can.has("gate_entries") ? [...hours].map(([hour, n]) => ({ hour, n })).sort((a, b) => a.hour - b.hour) : undefined,
    fees, bookings,
  };
});
export { OPTIONS };
