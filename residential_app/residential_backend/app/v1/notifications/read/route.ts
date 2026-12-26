import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { id, object } from "@/lib/fields";

/** Without ids: everything. */
export const POST = endpoint({ body: object({ ids: z.array(id).min(1).max(100).optional() }) }, async ({ db, user, body }) => {
  await db("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::bigint[] IS NULL OR id = ANY ($2))", [user.id, body.ids]);
});
export { OPTIONS };
