import { z } from "zod";
import type { Db } from "./db";
import { ApiError, notFound } from "./errors";
import { id, line, object, paragraph } from "./fields";
import { log, type Staff } from "./staff";

const when = z.iso.datetime({ offset: true });
const title = line(1, 120).nullable(), text = paragraph(1, 5000).nullable();

/** Written by management, in both languages. Only a draft may be unfinished. */
export const postBody = object({
  kind: z.enum(["announcement", "event", "mall_news"]), save: z.enum(["draft", "publish", "schedule"]),
  title_en: title, title_ar: title, body_en: text, body_ar: text,
  photo_file_id: id.nullable(), area_id: id.nullable(), event_at: when.nullable(), publish_at: when.nullable(), send_notification: z.boolean(),
}).superRefine((p, c) => {
  const missing = (path: string) => c.addIssue({ code: "custom", path: [path], message: "missing" });
  if (!p.title_en && !p.title_ar) missing("title_en");
  if (p.kind === "event" && !p.event_at) missing("event_at");
  if (p.save === "schedule" && !(p.publish_at && Date.parse(p.publish_at) > Date.now())) missing("publish_at");
  if (p.save !== "draft") for (const k of ["title_en", "title_ar", "body_en", "body_ar"] as const) if (!p[k]) missing(k);
});

export const fieldsOf = (p: string) => ["id", "kind", "status", "title_en", "title_ar", "body_en", "body_ar", "photo_file_id", "area_id", "event_at", "publish_at", "published_at", "send_notification", "created_at", "note"].map((f) => `${p}.${f}`).join(", ");

export async function savePost(db: Db, staff: Staff, p: z.infer<typeof postBody>, postId?: number) {
  if (p.photo_file_id) { // only a photo they uploaded, or the one the post already has
    const ok = await db("SELECT 1 FROM files WHERE id = $1 AND content_type LIKE 'image/%' AND (uploaded_by_staff_id = $2 OR EXISTS (SELECT 1 FROM posts WHERE id = $3 AND photo_file_id = $1))", [p.photo_file_id, staff.id, postId ?? 0]);
    if (!ok.length) throw new ApiError(403, "not_your_file");
  }
  const status = { draft: "draft", publish: "published", schedule: "scheduled" }[p.save];
  const values = [p.kind, status, p.title_en, p.title_ar, p.body_en, p.body_ar, p.photo_file_id, p.area_id, p.kind === "event" ? p.event_at : null, p.save === "schedule" ? p.publish_at : null, p.send_notification];
  const [post] = postId
    ? await db<{ id: number }>( // a published post stays published, with its first date
      `UPDATE posts SET kind = $1, status = CASE WHEN status = 'published' THEN 'published' ELSE $2::post_status END, title_en = $3, title_ar = $4, body_en = $5, body_ar = $6, photo_file_id = $7, area_id = $8, event_at = $9,
              publish_at = CASE WHEN status = 'published' THEN publish_at ELSE $10::timestamptz END, send_notification = CASE WHEN status = 'published' THEN send_notification ELSE $11 END,
              published_at = CASE WHEN status = 'published' THEN published_at WHEN $2 = 'published' THEN now() END
        WHERE id = $12 AND kind <> 'neighbour' AND status IN ('draft','scheduled','published') AND NOT (status = 'published' AND $2 <> 'published') RETURNING id`, [...values, postId])
    : await db<{ id: number }>(
      `INSERT INTO posts (kind, status, title_en, title_ar, body_en, body_ar, photo_file_id, area_id, event_at, publish_at, send_notification, compound_id, author_staff_id, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CASE WHEN $2::post_status = 'published' THEN now() END) RETURNING id`, [...values, staff.compound_id, staff.id]);
  if (!post) throw notFound();
  await log(db, staff, "news", postId ? "Changed a post" : p.save === "publish" ? "Published a post" : p.save === "schedule" ? "Scheduled a post" : "Saved a draft", (p.title_en ?? p.title_ar)!);
  return post;
}
