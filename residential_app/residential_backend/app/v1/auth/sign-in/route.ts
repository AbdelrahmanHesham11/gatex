import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient, startSession } from "@/lib/auth";
import { client, mobile, object, password } from "@/lib/fields";
import { signInWithPassword } from "@/lib/passwords";

const body = object({ mobile, password, client });

export const POST = publicEndpoint({ body }, async ({ body, origin, network }) => {
  checkClient(body.client, origin);
  return signInWithPassword(body.mobile, body.password, network, (db, userId) => startSession(db, userId, body.client));
});
export { OPTIONS };
