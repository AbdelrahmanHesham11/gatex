import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";

export const POST = endpoint(byId, async ({ db, params }) => {
  const rows = await db("UPDATE guest_passes SET status = 'cancelled', cancelled_at = now() WHERE id = $1 RETURNING id", [params.id]);
  if (!rows.length) throw notFound();
});
export { OPTIONS };
