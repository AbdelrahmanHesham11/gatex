import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";

export const POST = endpoint(byId, async ({ db, user, params }) => {
  if (!(await db("SELECT 1 FROM posts WHERE id = $1", [params.id])).length) throw notFound();
  await db("INSERT INTO post_reads (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [params.id, user.id]);
});
export { OPTIONS };
