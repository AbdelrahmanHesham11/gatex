import { OPTIONS } from "@/lib/api";
import { decision } from "@/lib/dash-fields";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const POST = dash("profile_changes", 2, { ...byId, body: decision }, async ({ db, staff, params, body }) => {
  await db("SELECT decide_profile_change($1, NULL, $2, $3, $4, $5)", [staff.id, params.id, body.approve, body.approve ? null : body.reason, body.note]);
});
export { OPTIONS };
