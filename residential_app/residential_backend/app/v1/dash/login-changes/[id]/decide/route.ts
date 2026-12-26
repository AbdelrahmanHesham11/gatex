import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { byId, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** Approving starts the 2 days in which the resident can still stop it. */
export const POST = dash("profile_changes", 2, { ...byId, body: object({ approve: z.boolean() }) }, async ({ db, staff, params, body }) => {
  await db(body.approve ? "SELECT staff_approve_login($1, $2)" : "SELECT staff_stop_login($1, $2)", [staff.id, params.id]);
  await log(db, staff, "approvals", body.approve ? "Approved a new sign-in number" : "Stopped a new sign-in number", `Change ${params.id}`);
});
export { OPTIONS };
