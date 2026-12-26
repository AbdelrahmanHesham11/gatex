import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, day, hour, id, object } from "@/lib/fields";

const body = object({ facility_id: id.optional(), day: day.optional(), start_time: hour.optional(), people: z.number().int().min(1).max(500).optional() });

export const PATCH = endpoint({ ...byId, body }, async ({ db, params, body }) => {
  const [booking] = await db(
    `UPDATE bookings SET facility_id = coalesce($2, facility_id), day = coalesce($3, day), start_time = coalesce($4, start_time), people = coalesce($5, people)
      WHERE id = $1 RETURNING id, booking_no, facility_id, day, start_time, minutes, people, status`,
    [params.id, body.facility_id, body.day, body.start_time, body.people]);
  if (!booking) throw notFound();
  return booking;
});
export { OPTIONS };
