import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { skills } from "@/lib/dash-fields";
import { ApiError, notFound } from "@/lib/errors";
import { byId, id, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

const pages = z.enum(["analytics", "access_requests", "profile_changes", "household", "units", "maintenance", "facilities", "gate_entries", "guest_passes", "news", "settings", "team", "activity_log", "fees", "add_facilities", "add_employees"]);
const body = z.discriminatedUnion("change", [
  object({ change: z.literal("role"), role_id: id }),
  object({ change: z.literal("permissions"), can: z.partialRecord(pages, z.union([z.literal(1), z.literal(2)])) }), // the complete list
  object({ change: z.literal("skills"), skills }),
  object({ change: z.literal("gate"), gate_id: id }),
  object({ change: z.literal("access"), on: z.boolean() }),
]);

/** The database refuses giving anybody more than you have, and changing somebody who has more. */
export const PATCH = dash("team", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  const [person] = await db<{ kind: string; full_name: string; role_id: number | null }>("SELECT kind, full_name, role_id FROM staff WHERE id = $1", [params.id]);
  if (!person) throw notFound();
  if (body.change === "access") { await db("SELECT set_employee_access($1, NULL, $2, $3)", [staff.id, params.id, body.on]); return; }
  if (body.change === "role") { await db("SELECT assign_role($1, NULL, $2, $3)", [staff.id, params.id, body.role_id]); return; }
  if (body.change === "permissions") {
    if (params.id === staff.id) throw new ApiError(403, "not_yourself"); // so nobody locks themselves out
    if (person.role_id) await db("SELECT assign_role($1, NULL, $2, NULL)", [staff.id, params.id]);
    const now = Object.fromEntries((await db<{ page: string; level: number }>("SELECT page, level FROM staff_permissions WHERE staff_id = $1", [params.id])).map((p) => [p.page, p.level]));
    for (const page of pages.options) {
      const wanted = body.can[page];
      if (wanted !== now[page]) await db("SELECT set_permission($1, NULL, $2, $3, $4::smallint)", [staff.id, params.id, page, wanted ?? null]);
    }
    return;
  }
  if (body.change === "skills") {
    if (person.kind !== "technician") throw new ApiError(409, "not_a_technician");
    await db("DELETE FROM staff_skills WHERE staff_id = $1", [params.id]);
    for (const s of new Set(body.skills)) await db("INSERT INTO staff_skills (staff_id, category) VALUES ($1, $2)", [params.id, s]);
  } else {
    if (person.kind !== "guard") throw new ApiError(409, "not_a_guard");
    await db("UPDATE staff SET gate_id = $2 WHERE id = $1", [params.id, body.gate_id]);
  }
  await log(db, staff, "settings_team", body.change === "skills" ? "Changed a technician's work" : "Changed a guard's gate", person.full_name);
});
export { OPTIONS };
