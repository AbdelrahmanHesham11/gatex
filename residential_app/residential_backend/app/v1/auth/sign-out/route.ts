import { OPTIONS, signedIn } from "@/lib/api";
import { clearCookie } from "@/lib/auth";
import { asSignIn } from "@/lib/db";

export const POST = signedIn({}, async ({ user }) => {
  await asSignIn((db) => user.sessionHash
    ? db("DELETE FROM web_sessions WHERE token_hash = $1", [user.sessionHash])
    : db("DELETE FROM app_devices WHERE id = $1 AND user_id = $2", [user.deviceId, user.id]));
  return new Response(null, { status: 204, headers: user.sessionHash ? { "Set-Cookie": clearCookie() } : {} });
});
export { OPTIONS };
