import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { id, line, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** Finds an apartment by its number, to give someone access to it. */
export const GET = dash("access_requests", 1, { query: object({ q: z.string().trim().max(40).default("") }) }, async ({ db, query }) => ({
  units: await db(
    `SELECT u.id, u.number, a.name AS area, t.name AS type, u.owner_name, u.status, u.people_count FROM units u JOIN areas a ON a.id = u.area_id JOIN unit_types t ON t.id = u.unit_type_id
      WHERE u.removed_at IS NULL AND position(lower($1) IN lower(u.number)) > 0 ORDER BY (lower(u.number) = lower($1)) DESC, length(u.number), u.number LIMIT 8`, [query.q]),
}));

export const POST = dash("units", 2, { body: object({ number: line(1, 30), area_id: id, unit_type_id: id }) }, async ({ db, staff, body }) => {
  const [unit] = await db<{ number: string }>("INSERT INTO units (compound_id, area_id, unit_type_id, number) VALUES ($1, $2, $3, $4) RETURNING id, number", [staff.compound_id, body.area_id, body.unit_type_id, body.number]);
  await log(db, staff, "units", "Added an apartment", unit.number);
  return Response.json(unit, { status: 201 });
});
export { OPTIONS };
