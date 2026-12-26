import { randomUUID } from "node:crypto";
import { OPTIONS, readBytes, signedIn } from "@/lib/api";
import { cleanFile } from "@/lib/clean-file";
import { asUser } from "@/lib/db";
import { storage } from "@/lib/storage";

const MOST = 15 * 1024 * 1024;

/** The body is the file itself. Photos must be JPEG, PNG or WebP (the app turns iPhone HEIC into JPEG), documents also PDF. */
export const POST = signedIn({}, async ({ request, user }) => {
  const { type, bytes } = cleanFile(await readBytes(request, MOST));
  const key = randomUUID();
  const store = storage();
  const file = await asUser(user.id, async (db) => {
    const [row] = await db<{ id: number }>( // first, because the database refuses more than 50 a day
      "INSERT INTO files (storage_key, content_type, size_bytes, uploaded_by_user_id) VALUES ($1, $2, $3, $4) RETURNING id, content_type, size_bytes",
      [key, type, bytes.length, user.id]);
    await store.put(key, bytes);
    return row;
  });
  return Response.json(file, { status: 201 });
});
export { OPTIONS };
