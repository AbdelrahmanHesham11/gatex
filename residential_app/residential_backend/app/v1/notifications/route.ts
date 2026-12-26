import { z } from "zod";
import { endpoint, OPTIONS } from "@/lib/api";
import { id, object, PAGE, START } from "@/lib/fields";

const tabs = { gate: ["gate"], maintenance: ["request"], community: ["news", "money"] };
const query = object({ before: id.optional(), tab: z.enum(["gate", "maintenance", "community"]).optional() });

export const GET = endpoint({ query }, async ({ db, user, query }) => ({
  notifications: await db(
    `SELECT id, compound_id, topic, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 AND id < $2 AND ($3::text[] IS NULL OR topic::text = ANY ($3)) ORDER BY id DESC LIMIT ${PAGE}`,
    [user.id, query.before ?? START, query.tab && tabs[query.tab]]),
}));
export { OPTIONS };
