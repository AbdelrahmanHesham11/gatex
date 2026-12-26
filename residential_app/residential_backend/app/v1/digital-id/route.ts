import { endpoint, OPTIONS } from "@/lib/api";
import { digitalId } from "@/lib/digital-id";
import { unitQuery } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return { full_name: home.full_name, role: home.role, codes: await digitalId(db, home.member_id) };
});
export { OPTIONS };
