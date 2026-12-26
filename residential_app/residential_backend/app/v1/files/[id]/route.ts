import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { storage } from "@/lib/storage";

/** Every download is checked again. There are no links that work for somebody else. */
export const GET = endpoint(byId, async ({ db, params }) => {
  const [file] = await db<{ storage_key: string; content_type: string }>("SELECT storage_key, content_type FROM files WHERE id = $1", [params.id]);
  if (!file) throw notFound();
  const stored = await storage().get(file.storage_key);
  if (!stored) throw notFound();
  const show = file.content_type.startsWith("image/") ? "inline" : `attachment; filename="document-${params.id}.pdf"`;
  return new Response(stored.body, { headers: { "Content-Type": file.content_type, "Content-Disposition": show } });
});
export { OPTIONS };
