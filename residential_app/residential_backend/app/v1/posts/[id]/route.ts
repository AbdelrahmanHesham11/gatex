import { endpoint, OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";

export const GET = endpoint(byId, async ({ db, user, params }) => {
  const [post] = await db(
    `SELECT p.id, p.kind, p.status, p.title_en, p.title_ar, p.body_en, p.body_ar, p.tag_en, p.tag_ar, p.details, p.action_label_en, p.action_label_ar, p.action_url,
            p.photo_file_id, p.event_at, p.published_at, p.created_at, p.author_user_id = $2 AS mine, d.label_en AS reason_en, d.label_ar AS reason_ar,
            CASE WHEN p.author_user_id IS NOT NULL THEN post_author_name(p.id) END AS author,
            EXISTS (SELECT 1 FROM post_reads r WHERE r.post_id = p.id AND r.user_id = $2) AS read
       FROM posts p LEFT JOIN decision_reasons d ON d.code = p.reason_code WHERE p.id = $1`, [params.id, user.id]);
  if (!post) throw notFound();
  return post;
});

/** Takes down my own post. */
export const DELETE = endpoint(byId, async ({ db, user, params }) => {
  const rows = await db("UPDATE posts SET status = 'hidden' WHERE id = $1 AND author_user_id = $2 AND status IN ('waiting', 'published') RETURNING id", [params.id, user.id]);
  if (!rows.length) throw notFound();
});
export { OPTIONS };
