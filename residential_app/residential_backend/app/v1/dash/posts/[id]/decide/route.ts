import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { note, reason } from "@/lib/dash-fields";
import { ApiError } from "@/lib/errors";
import { byId, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

const body = z.discriminatedUnion("action", [object({ action: z.literal("publish") }), object({ action: z.literal("reject"), reason, note }), object({ action: z.literal("hide"), reason: reason.optional(), note })]);

/** publish and reject are for posts neighbours sent. hide takes any published post, draft or scheduled post away; a neighbour's post is hidden with a reason. */
export const POST = dash("news", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  if (body.action !== "publish" && body.reason && !(await db("SELECT 1 FROM decision_reasons WHERE code = $1 AND flow = 'post'", [body.reason])).length) throw new ApiError(409, "reason_needed");
  const [post] = await (body.action === "publish"
    ? db<{ title: string }>("UPDATE posts SET status = 'published', published_at = now(), decided_by = $2 WHERE id = $1 AND status = 'waiting' RETURNING coalesce(title_en, title_ar) AS title", [params.id, staff.id])
    : body.action === "reject"
      ? db<{ title: string }>("UPDATE posts SET status = 'rejected', reason_code = $3, note = $4, decided_by = $2 WHERE id = $1 AND status = 'waiting' RETURNING coalesce(title_en, title_ar) AS title", [params.id, staff.id, body.reason, body.note])
      : db<{ title: string }>("UPDATE posts SET status = 'hidden', reason_code = $3, note = $4, decided_by = $2 WHERE id = $1 AND status IN ('published','scheduled','draft') RETURNING coalesce(title_en, title_ar) AS title", [params.id, staff.id, body.reason ?? null, body.note]));
  if (!post) throw new ApiError(409, "already_decided");
  await log(db, staff, "news", { publish: "Published a neighbour's post", reject: "Rejected a neighbour's post", hide: "Hid a post" }[body.action], post.title);
});
export { OPTIONS };
