import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient } from "@/lib/auth";
import { email, object } from "@/lib/fields";
import { staffSignIn } from "@/lib/staff";

/** Checks the password. Nobody is signed in until /auth/code. */
export const POST = publicEndpoint({ body: object({ email, password: z.string().min(1).max(128) }) }, async ({ request, body, origin, network }) => {
  checkClient("web", origin);
  return staffSignIn(request, body.email, body.password, network);
});
export { OPTIONS };
