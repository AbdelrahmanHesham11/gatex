import { randomUUID } from "node:crypto";
import { OPTIONS, readBytes } from "@/lib/api";
import { cleanFile } from "@/lib/clean-file";
import { dash } from "@/lib/staff";
import { storage } from "@/lib/storage";

/** The body is the photo itself. It can then be used in a post or a facility. */
export const POST = dash(null, 0, {}, async ({ request, db, staff }) => {
  const { type, bytes } = cleanFile(await readBytes(request, 15 * 1024 * 1024));
  const key = randomUUID();
  const [file] = await db("INSERT INTO files (storage_key, content_type, size_bytes, uploaded_by_staff_id) VALUES ($1, $2, $3, $4) RETURNING id, content_type", [key, type, bytes.length, staff.id]);
  await storage().put(key, bytes);
  return Response.json(file, { status: 201 });
});
export { OPTIONS };
