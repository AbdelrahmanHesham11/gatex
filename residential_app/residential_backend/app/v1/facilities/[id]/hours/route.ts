import { endpoint, OPTIONS } from "@/lib/api";
import { byId, day, id, object } from "@/lib/fields";
import { homeOf } from "@/lib/home";

/** The sessions of one day and how many places are left in each. It never says who booked. */
export const GET = endpoint({ ...byId, query: object({ unit_id: id, day }) }, async ({ db, user, params, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    hours: await db(
      `SELECT h.start_time,
              CASE WHEN coalesce(s.is_closed, false) OR o.closed OR $3::date + h.start_time <= now() AT TIME ZONE c.timezone THEN 0
                   ELSE greatest(f.capacity - coalesce(s.used, 0) - o.used, 0) END AS places_left,
              coalesce(s.is_closed, false) OR o.closed AS closed,
              EXISTS (SELECT 1 FROM bookings b WHERE b.residency_id = $4 AND b.facility_id = f.id AND b.day = $3 AND b.start_time = h.start_time AND b.status = 'booked') AS mine
         FROM facilities f JOIN compounds c ON c.id = f.compound_id CROSS JOIN LATERAL facility_times(f.hours, $3::date) AS h(start_time)
         LEFT JOIN facility_slots s ON s.facility_id = f.id AND s.day = $3 AND s.start_time = h.start_time
         CROSS JOIN LATERAL overlapping(f.id, $3::date, h.start_time, f.session_minutes) o
        WHERE f.id = $1 AND f.compound_id = $2 AND f.is_on
        ORDER BY h.start_time`, [params.id, home.compound_id, query.day, home.residency_id]),
  };
});
export { OPTIONS };
