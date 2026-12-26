import { OPTIONS } from "@/lib/api";
import { dash } from "@/lib/staff";

/** People who lost their old number and sent an ID card. */
export const GET = dash("profile_changes", 1, {}, async ({ db }) => ({
  changes: await db(
    `SELECT c.id, c.old_mobile, c.new_mobile, c.id_file_id, c.apply_after, c.created_at, (SELECT string_agg(DISTINCT m.full_name || ', ' || u.number, '; ') FROM unit_members m JOIN units u ON u.id = m.unit_id WHERE m.user_id = c.user_id AND m.status = 'active') AS name
       FROM login_changes c WHERE c.status = 'open' AND c.method = 'id_check' ORDER BY c.id LIMIT 100`),
}));
export { OPTIONS };
