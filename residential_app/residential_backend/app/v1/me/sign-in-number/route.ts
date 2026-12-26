import { z } from "zod";
import { endpoint, OPTIONS, signedIn } from "@/lib/api";
import { clearCookie } from "@/lib/auth";
import { requireCode } from "@/lib/codes";
import { asSignIn, asUser } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { code, id, mobile, object } from "@/lib/fields";

/** The change that is still open, if there is one. */
export const GET = endpoint({}, async ({ db, user }) => {
  const [change] = await db(
    "SELECT id, new_mobile, method, apply_after, created_at FROM login_changes WHERE user_id = $1 AND status = 'open'", [user.id]);
  return { change: change ?? null };
});

const body = z.discriminatedUnion("method", [
  object({ method: z.literal("old_code"), new_mobile: mobile, code }), // code: from the current number
  object({ method: z.literal("id_check"), new_mobile: mobile, code, id_file_id: id }), // the current number is lost. code: from the new one
]);

/** With a code from the current number it changes at once, and every phone and browser has to sign in again. */
export const POST = signedIn({ body }, async ({ user, body }) => {
  const [me] = await asUser(user.id, (db) => db<{ mobile: string }>("SELECT mobile FROM users WHERE id = $1", [user.id]));
  if (!me) throw new ApiError(401, "sign_in_required");
  if (body.method === "id_check") {
    await requireCode({ mobile: body.new_mobile, purpose: "login_new", use: String(user.id) }, body.code);
    await asSignIn((db) => db(
      "INSERT INTO login_changes (user_id, old_mobile, new_mobile, method, new_verified_at, id_file_id) VALUES ($1, $2, $3, 'id_check', now(), $4)",
      [user.id, me.mobile, body.new_mobile, body.id_file_id]));
    return { next: "wait_for_management" };
  }
  await requireCode({ mobile: me.mobile, purpose: "login_old", use: `change:${user.id}` }, body.code);
  await asSignIn(async (db) => {
    const [change] = await db<{ id: number }>(
      "INSERT INTO login_changes (user_id, old_mobile, new_mobile, method, old_verified_at) VALUES ($1, $2, $3, 'old_code', now()) RETURNING id",
      [user.id, me.mobile, body.new_mobile]);
    await db("SELECT complete_login_change($1)", [change.id]);
  }).catch((error) => {
    throw (error as { constraint?: string }).constraint === "users_mobile_key" ? new ApiError(409, "number_has_account") : error;
  });
  return new Response(null, { status: 204, headers: { "Set-Cookie": clearCookie() } });
});

/** Not you? Stop it. */
export const DELETE = endpoint({ query: object({ id }) }, async ({ db, query }) => { await db("SELECT my_stop_login($1)", [query.id]); });
export { OPTIONS };
