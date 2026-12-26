import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { newToken, sha256 } from "@/lib/crypto";
import { skills } from "@/lib/dash-fields";
import { trySendPasswordLink } from "@/lib/email";
import { email, id, line, mobile, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

export const GET = dash("team", 1, {}, async ({ db }) => ({
  people: await db(
    `SELECT s.id, s.kind, s.status, s.full_name, s.job_title, s.email, s.mobile, s.role_id, r.name_en AS role_en, r.name_ar AS role_ar, s.gate_id, g.name AS gate, s.last_sign_in_at,
            ARRAY(SELECT category::text FROM staff_skills k WHERE k.staff_id = s.id ORDER BY category) AS skills, (SELECT jsonb_object_agg(page, level) FROM staff_permissions p WHERE p.staff_id = s.id) AS can
       FROM staff s LEFT JOIN roles r ON r.id = s.role_id LEFT JOIN gates g ON g.id = s.gate_id ORDER BY (s.status = 'stopped'), s.kind, s.id`),
  roles: await db("SELECT r.id, r.name_en, r.name_ar, (SELECT jsonb_object_agg(page, level) FROM role_permissions p WHERE p.role_id = r.id) AS can FROM roles r WHERE r.kind = 'compound' ORDER BY r.id"),
}));

const body = z.discriminatedUnion("kind", [
  object({ kind: z.literal("office"), full_name: line(2, 100), email, role_id: id }),
  object({ kind: z.literal("technician"), full_name: line(2, 100), mobile, skills }),
  object({ kind: z.literal("guard"), full_name: line(2, 100), mobile, gate_id: id }),
]);

/** An office employee gets an email with a link. The answer says if it was sent. */
export const POST = dash("add_employees", 2, { body }, async ({ db, staff, body }) => {
  const token = newToken(), office = body.kind === "office";
  const [made] = await db<{ id: number }>("SELECT add_employee($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9) AS id",
    [staff.id, staff.compound_id, body.kind, body.full_name, office ? body.email : null, office ? null : body.mobile, office ? body.role_id : null, body.kind === "guard" ? body.gate_id : null, office ? sha256(token) : null]);
  if (body.kind === "technician") for (const s of new Set(body.skills)) await db("INSERT INTO staff_skills (staff_id, category) VALUES ($1, $2)", [made.id, s]);
  return async () => Response.json({ id: made.id, emailed: office ? await trySendPasswordLink(body.email, token, "invite", "en") : null }, { status: 201 });
});
export { OPTIONS };
