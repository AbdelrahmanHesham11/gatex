import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { checkClient } from "@/lib/auth";
import { object } from "@/lib/fields";
import { finishStaffSignIn } from "@/lib/staff";

/** The second step, with the ticket that the right password gave. */
export const POST = publicEndpoint({ body: object({ ticket: z.string().regex(/^[\w-]{40,1000}$/), code: z.string().regex(/^\d{6}$/) }) }, async ({ request, body, origin, network }) => {
  checkClient("web", origin);
  return finishStaffSignIn(request, body.ticket, body.code, network);
});
export { OPTIONS };
