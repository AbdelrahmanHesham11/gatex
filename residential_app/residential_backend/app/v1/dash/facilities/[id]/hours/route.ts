import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { reason } from "@/lib/dash-fields";
import { ApiError } from "@/lib/errors";
import { byId, day, hour, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

const body = z.discriminatedUnion("open", [object({ open: z.literal(true), day, start_time: hour }), object({ open: z.literal(false), day, start_time: hour, reason })]);

/** Closing cancels the bookings of that hour and tells those residents why. */
export const POST = dash("facilities", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  let cancelled = 0;
  if (body.open) await db("SELECT staff_open_slot($1, $2, $3, $4)", [staff.id, params.id, body.day, body.start_time]);
  else {
    if (!(await db("SELECT 1 FROM decision_reasons WHERE code = $1 AND flow = 'booking'", [body.reason])).length) throw new ApiError(409, "reason_needed");
    [{ cancelled }] = await db<{ cancelled: number }>("SELECT staff_close_slot($1, $2, $3, $4, $5) AS cancelled", [staff.id, params.id, body.day, body.start_time, body.reason]);
  }
  const [f] = await db<{ name_en: string }>("SELECT name_en FROM facilities WHERE id = $1", [params.id]);
  await log(db, staff, "facilities", body.open ? "Opened an hour" : "Closed an hour", `${f.name_en}, ${body.day} ${body.start_time}`);
  return { cancelled };
});
export { OPTIONS };
