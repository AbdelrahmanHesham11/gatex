import { after } from "next/server";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient } from "@/lib/auth";
import { newToken, sha256 } from "@/lib/crypto";
import { asSignIn } from "@/lib/db";
import { trySendPasswordLink } from "@/lib/email";
import { email, object } from "@/lib/fields";

/** The same answer, as fast, for every email. At most one link in 5 minutes for each employee. */
export const POST = publicEndpoint({ body: object({ email }) }, async ({ body, origin }) => {
  checkClient("web", origin);
  after(async () => {
    const token = newToken();
    const staff = await asSignIn(async (db) => {
      // Locked first, so requests at the same moment wait and then see the link that was made
      const [s] = await db<{ id: number; email: string; language: "en" | "ar" }>("SELECT id, email, language FROM staff WHERE lower(email) = lower($1) AND kind = 'office' AND status = 'active' FOR UPDATE", [body.email]);
      if (!s) return;
      const made = await db(`INSERT INTO staff_links (token_hash, staff_id, purpose, expires_at) SELECT $2, $1, 'reset_password', now() + interval '1 hour'
         WHERE NOT EXISTS (SELECT 1 FROM staff_links WHERE staff_id = $1 AND purpose = 'reset_password' AND expires_at > now() + interval '55 minutes') RETURNING 1`, [s.id, sha256(token)]);
      return made.length ? s : undefined;
    });
    if (staff) await trySendPasswordLink(staff.email, token, "reset", staff.language);
  });
  return { sent: true };
});
export { OPTIONS };
