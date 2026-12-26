import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { facilityBody, updateFacility } from "@/lib/facilities";
import { byId } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** Bookings already made stay as they are. */
export const PUT = dash("facilities", 2, { ...byId, body: facilityBody }, async ({ db, staff, params, body }) => {
  if (!(await updateFacility(db, staff, params.id, body)).length) throw notFound();
  await log(db, staff, "facilities", "Changed a facility", body.name_en);
});
export { OPTIONS };
