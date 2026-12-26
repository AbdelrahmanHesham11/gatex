import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient } from "@/lib/auth";
import { object, password } from "@/lib/fields";
import { refuseEasy } from "@/lib/passwords";
import { chooseStaffPassword } from "@/lib/staff";

/** After an invitation, or when the password is forgotten. `token` is what follows the # in the link. */
export const POST = publicEndpoint({ body: object({ token: z.string().regex(/^[\w-]{43}$/), password }) }, async ({ body, origin }) => {
  checkClient("web", origin);
  refuseEasy(body.password, "");
  return chooseStaffPassword(body.token, body.password);
});
export { OPTIONS };
