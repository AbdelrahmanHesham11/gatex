import { z } from "zod";
import { endpoint, OPTIONS, signedIn } from "@/lib/api";
import { requireCode } from "@/lib/codes";
import { asUser } from "@/lib/db";
import { code, email, id, line, mobile, object, unitQuery } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    changes: await db(
      `SELECT p.id, p.field, p.old_value, p.new_value, p.new_file_id, p.status, p.created_at, p.decided_at, d.label_en AS reason_en, d.label_ar AS reason_ar
         FROM profile_changes p LEFT JOIN decision_reasons d ON d.code = p.reason_code
        WHERE p.user_id = $1 AND p.compound_id = $2 ORDER BY p.id DESC LIMIT 50`, [user.id, home.compound_id]),
  };
});

const unit_id = id;
const body = z.discriminatedUnion("field", [
  object({ field: z.literal("name"), unit_id, value: line(2, 100) }),
  object({ field: z.literal("mobile"), unit_id, value: mobile, code }), // code: from POST /v1/me/code with use contact_number
  object({ field: z.literal("email"), unit_id, value: email.nullable() }),
  object({ field: z.literal("photo"), unit_id, file_id: id.nullable() }),
]);

/** Asks management to change my own details in this compound. */
export const POST = signedIn({ body }, async ({ user, body }) => {
  if (body.field === "mobile") await requireCode({ mobile: body.value, purpose: "contract_mobile", use: String(user.id) }, body.code);
  return asUser(user.id, async (db) => {
    const home = await homeOf(db, user.id, body.unit_id);
    const [now] = await db<Record<string, string>>(
      "SELECT full_name AS name, contract_mobile AS mobile, email FROM unit_members WHERE id = $1", [home.member_id]);
    const [change] = await db(
      `INSERT INTO profile_changes (compound_id, user_id, unit_id, field, old_value, new_value, new_file_id, mobile_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $4 = 'mobile'::profile_field THEN now() END) RETURNING id, status`,
      [home.compound_id, user.id, home.unit_id, body.field, now[body.field] ?? null, "value" in body ? body.value : null,
        body.field === "photo" ? body.file_id : null]);
    return Response.json(change, { status: 201 });
  });
});
export { OPTIONS };
