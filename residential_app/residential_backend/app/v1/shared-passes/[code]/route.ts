import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { asNobody } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { object } from "@/lib/fields";

/** The page a guest opens from the link. It names no resident and no apartment. */
export const GET = publicEndpoint({ params: object({ code: z.string().regex(/^[\w-]{20,64}$/) }) }, async ({ params }) => {
  const [pass] = await asNobody((db) => db("SELECT pass_no, guest_name, visit_date, status, compound FROM public_pass($1)", [params.code]));
  if (!pass) throw notFound();
  return pass;
});
export { OPTIONS };
