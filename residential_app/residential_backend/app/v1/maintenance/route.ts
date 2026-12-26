import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { id, line, object, PAGE, paragraph, START, unitPage } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitPage }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    requests: await db(
      `SELECT id, request_no, category, title, description, status, rating, created_at, closed_at, user_id = $2 AS made_by_me
         FROM maintenance_requests WHERE residency_id = $1 AND id < $3 ORDER BY id DESC LIMIT ${PAGE}`, [home.residency_id, user.id, query.before ?? START]),
  };
});

const body = object({
  unit_id: id, category: z.enum(["air_conditioning", "plumbing", "electrical", "doors_locks", "carpentry", "painting", "other"]),
  title: line(2, 80).optional(), description: paragraph(5, 300), photo_file_ids: z.array(id).max(3).default([]),
});

export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const home = await homeOf(db, user.id, body.unit_id);
  const [request] = await db<{ id: number }>(
    `INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, title, description)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, request_no, status, created_at`,
    [home.compound_id, home.unit_id, user.id, body.category, body.title, body.description]);
  for (const [i, file] of body.photo_file_ids.entries()) {
    await db("INSERT INTO maintenance_photos (request_id, position, file_id) VALUES ($1, $2, $3)", [request.id, i + 1, file]);
  }
  return Response.json(request, { status: 201 });
});
export { OPTIONS };
