import { endpoint, OPTIONS } from "@/lib/api";
import { byId } from "@/lib/fields";

/** Leave an apartment, or remove someone from my household. The database checks which. */
export const DELETE = endpoint(byId, async ({ db, params }) => { await db("SELECT my_remove_member($1)", [params.id]); });
export { OPTIONS };
