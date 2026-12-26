import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient } from "@/lib/auth";
import { email, object } from "@/lib/fields";
import { staffSignIn } from "@/lib/staff";

export const POST = publicEndpoint({ body: object({ email, password: z.string().min(1).max(128) }) }, async ({ body, origin, network }) => {
  checkClient("web", origin);
  return staffSignIn(body.email, body.password, network);
});
export { OPTIONS };
