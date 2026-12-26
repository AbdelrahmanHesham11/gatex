import { OPTIONS } from "@/lib/api";
import { byId } from "@/lib/fields";
import { postBody, savePost } from "@/lib/posts";
import { dash } from "@/lib/staff";

export const PUT = dash("news", 2, { ...byId, body: postBody }, ({ db, staff, params, body }) => savePost(db, staff, body, params.id));
export { OPTIONS };
