import { OPTIONS } from "@/lib/api";
import { byId, day, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

/** Every session of one day and who booked it, also earlier bookings that don't fit the hours of today. */
export const GET = dash("facilities", 1, { ...byId, query: object({ day }) }, async ({ db, params, query }) => ({
  hours: await db(
    `SELECT h.at::text AS start_time, CASE WHEN s.used > 0 OR s.is_closed THEN s.minutes ELSE f.session_minutes END AS minutes, o.used AS taken_beside, coalesce(s.is_closed, false) AS closed, coalesce(s.used, 0) AS used, f.capacity, $2::date + h.at <= now() AT TIME ZONE c.timezone AS over,
            (SELECT jsonb_agg(jsonb_build_object('id', b.id, 'no', b.booking_no, 'unit', u.number, 'people', b.people, 'name',
                     (SELECT m.full_name FROM unit_members m WHERE m.residency_id = b.residency_id AND m.user_id = b.user_id ORDER BY m.id DESC LIMIT 1)) ORDER BY b.id)
               FROM bookings b JOIN units u ON u.id = b.unit_id WHERE b.compound_id = f.compound_id AND b.facility_id = f.id AND b.day = $2 AND b.start_time = h.at AND b.status = 'booked') AS bookings
       FROM facilities f JOIN compounds c ON c.id = f.compound_id
       CROSS JOIN LATERAL (SELECT facility_times(f.hours, $2::date) AS at
                           UNION SELECT start_time FROM facility_slots WHERE facility_id = f.id AND day = $2 AND is_closed
                           UNION SELECT start_time FROM bookings WHERE compound_id = f.compound_id AND facility_id = f.id AND day = $2 AND status = 'booked') h
       LEFT JOIN facility_slots s ON s.facility_id = f.id AND s.day = $2 AND s.start_time = h.at
       CROSS JOIN LATERAL overlapping(f.id, $2::date, h.at, f.session_minutes) o WHERE f.id = $1 ORDER BY h.at`, [params.id, query.day]),
}));
export { OPTIONS };
