import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { line, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const text = line(0, 100).nullable();
/** `row_no` starts at 1. */
const row = object({ row_no: z.number().int().min(1).max(2000), number: line(0, 30).nullable(), area: text, type: text, owner_name: text, owner_mobile: text });
const body = object({ file_name: line(1, 200), save: z.boolean(), rows: z.array(row).min(1).max(2000).refine((r) => new Set(r.map((x) => x.row_no)).size === r.length) });

/** Checks the rows of a file. With `save`, and only when all of them are right, the apartments and their owners are added. */
export const POST = dash("units", 2, { body, most: 1024 * 1024 }, async ({ db, staff, body }) => {
  const problems = await db("SELECT row_no, error FROM import_units($1, $2, $3, $4)", [staff.id, body.file_name, JSON.stringify(body.rows), body.save]);
  return { problems, saved: body.save && !problems.length };
});
export { OPTIONS };
