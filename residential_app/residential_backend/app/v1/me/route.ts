import { z } from "zod";
import { endpoint, OPTIONS, signedIn } from "@/lib/api";
import { clearCookie } from "@/lib/auth";
import { requireCode } from "@/lib/codes";
import { asUser, type Db } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { code, id, language, object } from "@/lib/fields";

async function read(db: Db, userId: number) {
  const [me] = await db("SELECT id, mobile, language, theme, current_unit_id, terms_accepted_at FROM users WHERE id = $1", [userId]);
  if (!me) throw new ApiError(401, "sign_in_required"); // deleted while the token was still good
  const units = await db(
    `SELECT m.id AS member_id, m.unit_id, u.number, c.id AS compound_id, c.name AS compound, m.role, m.relationship, m.status, m.full_name, m.can_create_passes
       FROM unit_members m LEFT JOIN units u ON u.id = m.unit_id LEFT JOIN compounds c ON c.id = m.compound_id
      WHERE m.user_id = $1 AND m.status IN ('active', 'waiting') ORDER BY m.id`, [userId]);
  return { ...me, units };
}

export const GET = endpoint({}, ({ db, user }) => read(db, user.id));

const changes = object({
  language: language.optional(), theme: z.enum(["system", "light", "dark"]).optional(),
  current_unit_id: id.optional(), accept_terms: z.literal(true).optional(),
});
export const PATCH = endpoint({ body: changes }, async ({ db, user, body }) => {
  await db(
    `UPDATE users SET language = coalesce($2, language), theme = coalesce($3, theme), current_unit_id = coalesce($4, current_unit_id),
            terms_accepted_at = CASE WHEN $5 THEN now() ELSE terms_accepted_at END WHERE id = $1`,
    [user.id, body.language, body.theme, body.current_unit_id, body.accept_terms ?? false]);
  return read(db, user.id);
});

/** Needs a new code from POST /v1/me/code, so a phone left unlocked isn't enough. */
export const DELETE = signedIn({ body: object({ code }) }, async ({ user, body }) => {
  const { mobile } = await asUser(user.id, (db) => read(db, user.id)) as unknown as { mobile: string };
  await requireCode({ mobile, purpose: "login_old", use: `delete:${user.id}` }, body.code);
  await asUser(user.id, (db) => db("SELECT my_delete_account()"));
  return new Response(null, { status: 204, headers: { "Set-Cookie": clearCookie() } });
});
export { OPTIONS };
