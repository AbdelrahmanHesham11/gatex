import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { setting } from "@/lib/config";
import { newToken } from "@/lib/crypto";
import { byId, email, id, line, mobile, object } from "@/lib/fields";
import { headOnly, homeOf } from "@/lib/home";

const inviteUrl = (code: string) => `${setting("WEB_URL")}/j/${code}`;

export const GET = endpoint(byId, async ({ db, user, params }) => {
  const home = await homeOf(db, user.id, params.id);
  const members = await db<{ invite_code: string | null }>(
    `SELECT id, role, relationship, status, full_name, photo_file_id, can_create_passes, user_id IS NOT NULL AS uses_the_app,
            CASE WHEN $2 OR user_id = $3 THEN contract_mobile END AS contract_mobile, CASE WHEN $2 OR user_id = $3 THEN email END AS email,
            CASE WHEN $2 AND user_id IS NULL THEN invite_code END AS invite_code
       FROM unit_members WHERE residency_id = $1 AND status IN ('active', 'waiting') ORDER BY id`, [home.residency_id, home.role !== "household", user.id]);
  const requests = home.role === "household" ? [] : await db(
    `SELECT q.id, q.member_id, q.kind, q.new_value, q.new_can_create_passes, q.status, q.created_at, d.label_en AS reason_en, d.label_ar AS reason_ar
       FROM household_requests q JOIN unit_members m ON m.id = q.member_id LEFT JOIN decision_reasons d ON d.code = q.reason_code
      WHERE m.residency_id = $1 ORDER BY q.id DESC LIMIT 50`, [home.residency_id]);
  // The link can be copied again until that person joins
  return { members: members.map(({ invite_code, ...m }) => ({ ...m, invite_url: invite_code && inviteUrl(invite_code) })), requests };
});

const body = object({
  full_name: line(2, 100), mobile, email: email.optional(), relationship: z.enum(["family", "domestic_staff", "driver"]),
  can_create_passes: z.boolean(), photo_file_id: id.optional(),
});

/** Adds someone to the household. They get no access until management approves. */
export const POST = endpoint({ ...byId, body }, async ({ db, user, params, body }) => {
  const home = headOnly(await homeOf(db, user.id, params.id));
  const invite = newToken();
  const [member] = await db<{ id: number }>(
    `INSERT INTO unit_members (compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, email, relationship,
                               can_create_passes, photo_file_id, invite_code, added_by_user_id)
     VALUES ($1, $2, $3, 'household', 'waiting', $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [home.compound_id, home.unit_id, home.residency_id, body.full_name, body.mobile, body.email, body.relationship,
      body.can_create_passes, body.photo_file_id, invite, user.id]);
  await db("INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_file_id) VALUES ($1, $2, 'new_member', $3, $4)",
    [home.compound_id, member.id, user.id, body.photo_file_id]);
  return Response.json({ id: member.id, status: "waiting", invite_url: inviteUrl(invite) }, { status: 201 });
});
export { OPTIONS };
