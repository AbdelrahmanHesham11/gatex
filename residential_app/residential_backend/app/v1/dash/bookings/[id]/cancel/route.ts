import { OPTIONS } from "@/lib/api";
import { note, reason } from "@/lib/dash-fields";
import { ApiError, notFound } from "@/lib/errors";
import { byId, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** The place becomes free at once and the resident is told why. */
export const POST = dash("facilities", 2, { ...byId, body: object({ reason, note }) }, async ({ db, staff, params, body }) => {
  if (!(await db("SELECT 1 FROM decision_reasons WHERE code = $1 AND flow = 'booking' AND code <> 'booking.moved_out'", [body.reason])).length) throw new ApiError(409, "reason_needed");
  const [booking] = await db<{ unit: string; facility: string; day: string; start_time: string; open: boolean }>(
    `SELECT u.number AS unit, f.name_en AS facility, b.day, to_char(b.start_time, 'HH24:MI') AS start_time, b.status = 'booked' AND b.day + b.start_time > now() AT TIME ZONE c.timezone AS open
       FROM bookings b JOIN compounds c ON c.id = b.compound_id JOIN facilities f ON f.id = b.facility_id JOIN units u ON u.id = b.unit_id WHERE b.id = $1 FOR UPDATE OF b`, [params.id]);
  if (!booking) throw notFound();
  if (!booking.open) throw new ApiError(409, "booking_is_final");
  await db("UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = $2, reason_code = $3, note = $4 WHERE id = $1", [params.id, staff.id, body.reason, body.note]);
  await log(db, staff, "facilities", "Cancelled a booking", `${booking.facility}, ${booking.day} ${booking.start_time}, ${booking.unit}`);
});
export { OPTIONS };
