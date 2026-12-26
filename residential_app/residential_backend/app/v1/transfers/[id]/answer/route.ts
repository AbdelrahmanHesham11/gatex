import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, object } from "@/lib/fields";
import { homeOf, ownerOnly } from "@/lib/home";

/** My answer as one of the owners. It is final, and one "no" cancels the sale. */
export const POST = endpoint({ ...byId, body: object({ accepted: z.boolean() }) }, async ({ db, user, params, body }) => {
  const [transfer] = await db<{ unit_id: number }>("SELECT unit_id FROM ownership_transfers WHERE id = $1", [params.id]);
  if (!transfer) throw notFound();
  const home = ownerOnly(await homeOf(db, user.id, transfer.unit_id));
  await db("INSERT INTO transfer_answers (transfer_id, member_id, accepted) VALUES ($1, $2, $3)", [params.id, home.member_id, body.accepted]);
});
export { OPTIONS };
