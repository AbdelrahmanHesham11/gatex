import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { day, hour, id, object, PAGE, START, unitPage } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitPage }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    bookings: await db(
      `SELECT b.id, b.booking_no, b.facility_id, f.name_en, f.name_ar, b.day, b.start_time, b.minutes, b.people, b.status, b.user_id = $2 AS made_by_me,
              d.label_en AS reason_en, d.label_ar AS reason_ar
         FROM bookings b JOIN facilities f ON f.id = b.facility_id LEFT JOIN decision_reasons d ON d.code = b.reason_code
        WHERE b.residency_id = $1 AND b.id < $3 ORDER BY b.id DESC LIMIT ${PAGE}`, [home.residency_id, user.id, query.before ?? START]),
  };
});

const body = object({ unit_id: id, facility_id: id, day, start_time: hour, people: z.number().int().min(1).max(500) });

export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const home = await homeOf(db, user.id, body.unit_id);
  const [booking] = await db(
    `INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time, people)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, booking_no, facility_id, day, start_time, minutes, people, status`,
    [home.compound_id, body.facility_id, home.unit_id, user.id, body.day, body.start_time, body.people]);
  return Response.json(booking, { status: 201 });
});
export { OPTIONS };
