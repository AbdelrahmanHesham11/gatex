import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { id, object, START } from "@/lib/fields";
import { fieldsOf, postBody, savePost } from "@/lib/posts";
import { dash } from "@/lib/staff";

const query = object({ tab: z.enum(["waiting", "published", "scheduled", "draft", "hidden"]), before: id.optional() });

export const GET = dash("news", 1, { query }, async ({ db, query }) => ({
  posts: await db(
    `SELECT ${fieldsOf("p")}, s.full_name AS staff, r.name AS resident, r.unit, d.label_en AS reason_en, d.label_ar AS reason_ar
       FROM posts p LEFT JOIN staff s ON s.id = p.author_staff_id LEFT JOIN decision_reasons d ON d.code = p.reason_code
       LEFT JOIN LATERAL (SELECT m.full_name AS name, u.number AS unit FROM unit_members m JOIN units u ON u.id = m.unit_id WHERE m.user_id = p.author_user_id ORDER BY (m.status = 'active') DESC, m.id LIMIT 1) r ON true
      WHERE p.status = ANY ($1::post_status[]) AND p.id < $2 ORDER BY p.id DESC LIMIT 30`, [query.tab === "hidden" ? ["hidden", "rejected"] : [query.tab], query.before ?? START]),
}));

export const POST = dash("news", 2, { body: postBody }, async ({ db, staff, body }) => Response.json(await savePost(db, staff, body), { status: 201 }));
export { OPTIONS };
