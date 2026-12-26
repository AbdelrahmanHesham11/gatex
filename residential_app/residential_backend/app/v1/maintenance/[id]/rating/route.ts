import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, object } from "@/lib/fields";

/** Once, by the person who asked, after the work is closed. */
export const POST = endpoint({ ...byId, body: object({ stars: z.number().int().min(1).max(5) }) }, async ({ db, params, body }) => {
  const rows = await db("UPDATE maintenance_requests SET rating = $2 WHERE id = $1 AND status = 'closed' AND rating IS NULL RETURNING id", [params.id, body.stars]);
  if (!rows.length) throw notFound();
});
export { OPTIONS };
