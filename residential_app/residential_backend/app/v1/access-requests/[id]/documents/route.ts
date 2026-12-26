import { endpoint, OPTIONS } from "@/lib/api";
import { document } from "@/lib/documents";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";

/** When management asks for another document. The request goes back to waiting by itself. */
export const POST = endpoint({ ...byId, body: document }, async ({ db, params, body }) => {
  if (!(await db("SELECT 1 FROM access_requests WHERE id = $1", [params.id])).length) throw notFound();
  await db("INSERT INTO access_request_documents (request_id, file_id, kind) VALUES ($1, $2, $3)", [params.id, body.file_id, body.kind]);
});
export { OPTIONS };
