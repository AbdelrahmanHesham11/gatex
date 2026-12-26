import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { day, id, line, object } from "@/lib/fields";
import { document } from "@/lib/documents";

export const GET = endpoint({}, async ({ db, user }) => ({
  requests: await db(
    `SELECT r.id, r.compound_id, r.unit_number, r.role, r.status, r.needed_document, r.created_at
       FROM access_requests r WHERE r.user_id = $1 ORDER BY r.id DESC LIMIT 50`, [user.id]),
}));

const common = {
  compound_id: id, unit_number: line(1, 40), full_name: line(2, 100), notify_on_approval: z.boolean().default(false),
  documents: z.array(document).min(1).max(6),
};
const body = z.discriminatedUnion("role", [
  object({ role: z.literal("owner"), ...common }),
  object({ role: z.literal("tenant"), rental_ends_on: day, ...common }),
]);

export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const [request] = await db<{ id: number }>(
    `INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name, rental_ends_on, notify_on_approval)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, status, created_at`,
    [body.compound_id, user.id, body.unit_number, body.role, body.full_name, body.role === "tenant" ? body.rental_ends_on : null, body.notify_on_approval]);
  for (const d of body.documents) {
    await db("INSERT INTO access_request_documents (request_id, file_id, kind) VALUES ($1, $2, $3)", [request.id, d.file_id, d.kind]);
  }
  return Response.json(request, { status: 201 });
});
export { OPTIONS };
