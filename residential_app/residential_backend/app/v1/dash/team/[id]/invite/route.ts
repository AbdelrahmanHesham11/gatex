import { OPTIONS } from "@/lib/api";
import { newToken, sha256 } from "@/lib/crypto";
import { trySendPasswordLink } from "@/lib/email";
import { byId } from "@/lib/fields";
import { AfterSaving, dash } from "@/lib/staff";

/** Sends the invitation again, with a new link. */
export const POST = dash("add_employees", 2, byId, async ({ db, staff, params }) => {
  const token = newToken();
  const [{ email }] = await db<{ email: string }>("SELECT renew_invitation($1, NULL, $2, $3) AS email", [staff.id, params.id, sha256(token)]);
  return new AfterSaving(Response.json({ emailed: false }), async () => ({ emailed: await trySendPasswordLink(email, token, "invite", "en") }));
});
export { OPTIONS };
