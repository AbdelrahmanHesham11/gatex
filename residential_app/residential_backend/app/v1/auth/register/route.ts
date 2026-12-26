import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient, startSession } from "@/lib/auth";
import { registerWithCode } from "@/lib/codes";
import { asSignIn } from "@/lib/db";
import { client, code, language, mobile, object, password } from "@/lib/fields";
import { refuseEasy, sealPassword } from "@/lib/passwords";

const body = object({ mobile, code, password, client, language: language.default("en") });

/** A new account, or a new password for one that exists. The code from POST /v1/auth/code proves the number is theirs. */
export const POST = publicEndpoint({ body }, async ({ body, origin }) => {
  checkClient(body.client, origin);
  refuseEasy(body.password, body.mobile); // before the code, which works only once
  const userId = await registerWithCode(body.mobile, body.code, body.language, () => sealPassword(body.password));
  return asSignIn((db) => startSession(db, userId, body.client));
});
export { OPTIONS };
