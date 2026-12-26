import { OPTIONS } from "@/lib/api";
import { facilityBody, updateFacility } from "@/lib/facilities";
import { dash } from "@/lib/staff";

export const GET = dash("facilities", 1, {}, async ({ db }) => ({
  facilities: await db(
    `SELECT f.id, f.name_en, f.name_ar, f.mode, f.capacity, f.max_per_booking, f.max_per_unit_day, f.book_days_ahead, f.session_minutes, f.hours, f.photo_file_id, f.is_on,
            (SELECT count(*) FROM bookings b WHERE b.compound_id = f.compound_id AND b.facility_id = f.id AND b.day = (now() AT TIME ZONE c.timezone)::date AND b.status = 'booked') AS today
       FROM facilities f JOIN compounds c ON c.id = f.compound_id ORDER BY f.is_on DESC, f.id`),
}));

export const POST = dash("add_facilities", 2, { body: facilityBody }, async ({ db, staff, body }) => {
  const [made] = await db<{ id: number }>("SELECT add_facility($1, NULL, $2, $3, $4, $5, $6::smallint, $7::smallint, $8::smallint, $9::jsonb) AS id",
    [staff.id, staff.compound_id, body.name_en, body.name_ar, body.mode, body.capacity, body.max_per_booking, body.session_minutes, JSON.stringify(body.hours)]);
  await updateFacility(db, staff, made.id, body); // the limits and photo
  return Response.json(made, { status: 201 });
});
export { OPTIONS };
