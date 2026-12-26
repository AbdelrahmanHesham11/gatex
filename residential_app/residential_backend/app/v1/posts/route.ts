import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { id, language, line, object, PAGE, paragraph } from "@/lib/fields";
import { homeOf } from "@/lib/home";

const query = object({ unit_id: id, before: id.optional(), kind: z.enum(["announcement", "event", "mall_news", "neighbour"]).optional(), mine: z.literal("true").optional() });

/** What is published to my compound and area. mine=true: my own posts, also the ones still waiting. */
export const GET = endpoint({ query }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  const mine = query.mine === "true";
  const at = mine ? "created_at" : "published_at"; // both have an index
  return {
    posts: await db(
      `SELECT p.id, p.kind, p.status, p.title_en, p.title_ar, p.body_en, p.body_ar, p.tag_en, p.tag_ar, p.photo_file_id, p.event_at, p.published_at, p.created_at,
              EXISTS (SELECT 1 FROM post_reads r WHERE r.post_id = p.id AND r.user_id = $2) AS read
         FROM posts p JOIN units u ON u.id = $3
        WHERE p.compound_id = $1 AND ($4::bigint IS NULL OR (p.${at}, p.id) < (SELECT b.${at}, b.id FROM posts b WHERE b.id = $4 AND b.compound_id = $1))
          AND ($5::post_kind IS NULL OR p.kind = $5)
          AND ${mine ? "p.author_user_id = $2" : "p.status = 'published' AND (p.area_id IS NULL OR p.area_id = u.area_id)"}
        ORDER BY p.${at} DESC, p.id DESC LIMIT ${PAGE}`, [home.compound_id, user.id, home.unit_id, query.before, query.kind]),
  };
});

const body = object({ unit_id: id, language, title: line(2, 120), body: paragraph(2, 3000), photo_file_id: id.optional() });

/** A neighbour's post. Management reads it before anyone else can. */
export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const home = await homeOf(db, user.id, body.unit_id);
  const ar = body.language === "ar";
  const [post] = await db(
    `INSERT INTO posts (compound_id, kind, status, title_en, body_en, title_ar, body_ar, photo_file_id, author_user_id)
     VALUES ($1, 'neighbour', 'waiting', $2, $3, $4, $5, $6, $7) RETURNING id, status, created_at`,
    [home.compound_id, ar ? null : body.title, ar ? null : body.body, ar ? body.title : null, ar ? body.body : null, body.photo_file_id, user.id]);
  return Response.json(post, { status: 201 });
});
export { OPTIONS };
