import { z } from "zod";
import type { Db } from "./db";
import { ApiError } from "./errors";
import { hour, id, line, object } from "./fields";
import type { Staff } from "./staff";

const some = z.number().int().min(1).max(1000);
export const facilityBody = object({
  name_en: line(2, 60), name_ar: line(2, 60), mode: z.enum(["whole", "shared"]), capacity: some, max_per_booking: some, max_per_unit_day: some.nullable(), book_days_ahead: z.number().int().min(0).max(60),
  session_minutes: z.number().int().min(15).max(720), hours: z.partialRecord(z.enum(["0", "1", "2", "3", "4", "5", "6"]), z.array(hour).min(1).max(96)), photo_file_id: id.nullable(), is_on: z.boolean(),
}).refine((f) => f.max_per_booking <= f.capacity, { path: ["max_per_booking"] })
  .refine((f) => Object.keys(f.hours).length > 0 && Object.values(f.hours).every((starts) => fits(starts, f.session_minutes)), { path: ["hours"] });

/** In order, not touching each other, and over by midnight. */
function fits(starts: string[], minutes: number) {
  const at = starts.map((s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3)));
  return at.every((m, i) => m + minutes <= (at[i + 1] ?? 24 * 60));
}

export async function updateFacility(db: Db, staff: Staff, facilityId: number, f: z.infer<typeof facilityBody>) {
  if (f.photo_file_id) {
    const ok = await db("SELECT 1 FROM files WHERE id = $1 AND content_type LIKE 'image/%' AND (uploaded_by_staff_id = $2 OR EXISTS (SELECT 1 FROM facilities WHERE id = $3 AND photo_file_id = $1))", [f.photo_file_id, staff.id, facilityId]);
    if (!ok.length) throw new ApiError(403, "not_your_file");
  }
  return db(
    `UPDATE facilities SET name_en = $2, name_ar = $3, mode = $4, capacity = $5, max_per_booking = $6, max_per_unit_day = $7, book_days_ahead = $8, session_minutes = $9, hours = $10, photo_file_id = $11, is_on = $12
      WHERE id = $1 RETURNING id`,
    [facilityId, f.name_en, f.name_ar, f.mode, f.capacity, f.max_per_booking, f.max_per_unit_day, f.book_days_ahead, f.session_minutes, JSON.stringify(f.hours), f.photo_file_id, f.is_on]);
}

/** Every session of the day $1 and who booked it, also earlier bookings that don't fit the hours of today. Add a WHERE about `f`. */
export const SESSIONS = `SELECT f.id AS facility_id, h.at::text AS start_time, CASE WHEN s.used > 0 OR s.is_closed THEN s.minutes ELSE f.session_minutes END AS minutes, o.used AS taken_beside, coalesce(s.is_closed, false) AS closed, coalesce(s.used, 0) AS used, f.capacity, $1::date + h.at <= now() AT TIME ZONE c.timezone AS over,
            (SELECT jsonb_agg(jsonb_build_object('id', b.id, 'no', b.booking_no, 'unit', u.number, 'people', b.people, 'name',
                     (SELECT m.full_name FROM unit_members m WHERE m.residency_id = b.residency_id AND m.user_id = b.user_id ORDER BY m.id DESC LIMIT 1)) ORDER BY b.id)
               FROM bookings b JOIN units u ON u.id = b.unit_id WHERE b.compound_id = f.compound_id AND b.facility_id = f.id AND b.day = $1 AND b.start_time = h.at AND b.status = 'booked') AS bookings
       FROM facilities f JOIN compounds c ON c.id = f.compound_id
       CROSS JOIN LATERAL (SELECT facility_times(f.hours, $1::date) AS at
                           UNION SELECT start_time FROM facility_slots WHERE facility_id = f.id AND day = $1 AND is_closed
                           UNION SELECT start_time FROM bookings WHERE compound_id = f.compound_id AND facility_id = f.id AND day = $1 AND status = 'booked') h
       LEFT JOIN facility_slots s ON s.facility_id = f.id AND s.day = $1 AND s.start_time = h.at
       CROSS JOIN LATERAL overlapping(f.id, $1::date, h.at, f.session_minutes) o`;
