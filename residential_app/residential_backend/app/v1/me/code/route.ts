import { z } from "zod";
import { OPTIONS, signedIn } from "@/lib/api";
import { sendCode } from "@/lib/codes";
import { asUser } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { mobile, object } from "@/lib/fields";

const channel = z.enum(["whatsapp", "sms"]).default("whatsapp");
const body = z.discriminatedUnion("use", [
  object({ use: z.literal("delete_account"), channel }),
  object({ use: z.literal("old_sign_in_number"), channel }),
  object({ use: z.literal("new_sign_in_number"), channel, mobile }),
  object({ use: z.literal("contact_number"), channel, mobile }),
]);

/** Sends a code to a signed-in person. It only works for this person and this use. */
export const POST = signedIn({ body }, async ({ user, body, network, last }) => {
  const [me] = await asUser(user.id, (db) => db<{ mobile: string; language: "en" | "ar" }>("SELECT mobile, language FROM users WHERE id = $1", [user.id]));
  if (!me) throw new ApiError(401, "sign_in_required");
  const base = { channel: body.channel, network, language: me.language };
  if (body.use === "delete_account") await sendCode({ ...base, mobile: me.mobile, purpose: "login_old", use: `delete:${user.id}` });
  else if (body.use === "old_sign_in_number") await sendCode({ ...base, mobile: me.mobile, purpose: "login_old", use: `change:${user.id}` });
  else await sendCode({ ...base, mobile: body.mobile, purpose: body.use === "contact_number" ? "contract_mobile" : "login_new", use: String(user.id) });
  return last(async () => ({ sent: true, valid_minutes: 5, resend_after_seconds: 45 }));
});
export { OPTIONS };
