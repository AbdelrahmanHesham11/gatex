import { z } from "zod";
import { OPTIONS, signedIn } from "@/lib/api";
import { requireCode } from "@/lib/codes";
import { asUser } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { byId, code, email, id, line, mobile, object } from "@/lib/fields";
import { headOnly, homeOf } from "@/lib/home";

const body = z.discriminatedUnion("kind", [
  object({ kind: z.literal("pass_access"), can_create_passes: z.boolean() }),
  object({ kind: z.literal("photo"), file_id: id.nullable() }),
  object({ kind: z.literal("mobile"), value: mobile, code }), // code: from POST /v1/me/code with use contact_number
  object({ kind: z.literal("name"), value: line(2, 100) }),
  object({ kind: z.literal("relationship"), value: z.enum(["family", "domestic_staff", "driver"]) }),
  object({ kind: z.literal("email"), value: email.nullable() }),
]);

/** Asks management to change someone in my household. */
export const POST = signedIn({ ...byId, body }, async ({ user, params, body }) => {
  if (body.kind === "mobile") await requireCode({ mobile: body.value, purpose: "contract_mobile", use: String(user.id) }, body.code);
  return asUser(user.id, async (db) => {
    const [member] = await db<Record<string, string> & { unit_id: number }>(
      `SELECT unit_id, full_name AS name, contract_mobile AS mobile, email, relationship::text
         FROM unit_members WHERE id = $1 AND role = 'household' AND status IN ('active', 'waiting')`, [params.id]);
    if (!member) throw notFound();
    const home = headOnly(await homeOf(db, user.id, member.unit_id));
    const [request] = await db(
      `INSERT INTO household_requests (compound_id, member_id, kind, requested_by, old_value, new_value, new_can_create_passes, new_file_id, mobile_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $3 = 'mobile'::household_change THEN now() END) RETURNING id, status`,
      [home.compound_id, params.id, body.kind, user.id, member[body.kind] ?? null, "value" in body ? body.value : null,
        body.kind === "pass_access" ? body.can_create_passes : null, body.kind === "photo" ? body.file_id : null]);
    return Response.json(request, { status: 201 });
  });
});
export { OPTIONS };
