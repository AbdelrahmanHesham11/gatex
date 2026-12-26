import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { note, reason } from "@/lib/dash-fields";
import { byId, id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const body = z.discriminatedUnion("approve", [object({ approve: z.literal(true), unit_id: id, note }), object({ approve: z.literal(false), reason, note })]);

export const POST = dash("access_requests", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  await db("SELECT decide_access($1, NULL, $2, $3, $4, $5)", [staff.id, params.id, body.approve ? body.unit_id : null, body.approve ? null : body.reason, body.note]);
});
export { OPTIONS };
