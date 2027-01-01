import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

/** One booking, who made it, and what else this apartment booked in the next 7 days. */
export const GET = dash("facilities", 1, byId, async ({ db, params }) => {
  const [booking] = await db<{ unit_id: number }>(
    `SELECT b.id, b.booking_no, b.facility_id, f.name_en, f.name_ar, f.mode, b.day, b.start_time::text, b.minutes, b.people, b.status, b.note, b.created_at, b.cancelled_at, s.full_name AS cancelled_by, b.unit_id, u.number AS unit, m.full_name AS resident, m.contract_mobile AS mobile,
            d.label_en AS reason_en, d.label_ar AS reason_ar, b.status = 'booked' AND b.day + b.start_time > now() AT TIME ZONE c.timezone AS can_cancel
       FROM bookings b JOIN compounds c ON c.id = b.compound_id JOIN facilities f ON f.id = b.facility_id JOIN units u ON u.id = b.unit_id LEFT JOIN staff s ON s.id = b.cancelled_by_staff LEFT JOIN decision_reasons d ON d.code = b.reason_code
       LEFT JOIN LATERAL (SELECT full_name, contract_mobile FROM unit_members x WHERE x.residency_id = b.residency_id AND x.user_id = b.user_id ORDER BY x.id DESC LIMIT 1) m ON true WHERE b.id = $1`, [params.id]);
  if (!booking) throw notFound();
  return {
    ...booking,
    others: await db(
      `SELECT b.id, b.day, b.start_time::text, f.name_en, f.name_ar FROM bookings b JOIN facilities f ON f.id = b.facility_id JOIN compounds c ON c.id = b.compound_id
        WHERE b.unit_id = $1 AND b.id <> $2 AND b.status = 'booked' AND b.day BETWEEN (now() AT TIME ZONE c.timezone)::date AND (now() AT TIME ZONE c.timezone)::date + 7 ORDER BY b.day, b.start_time LIMIT 20`, [booking.unit_id, params.id]),
  };
});
export { OPTIONS };
