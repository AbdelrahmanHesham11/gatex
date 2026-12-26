import { endpoint, OPTIONS } from "@/lib/api";
import { byId } from "@/lib/fields";
import { homeOf } from "@/lib/home";

/** The apartment, my place in it and how to reach management. */
export const GET = endpoint(byId, async ({ db, user, params }) => {
  const home = await homeOf(db, user.id, params.id);
  const [unit] = await db(
    `SELECT u.id, u.number, a.name AS area, t.name AS type, t.daily_pass_limit, d.kind AS living_as, d.contract_ends_on,
            jsonb_build_object('id', c.id, 'name', c.name, 'currency', c.currency, 'timezone', c.timezone, 'office_phone', c.office_phone, 'office_address',
              c.office_address, 'security_phone', c.security_phone, 'email', c.email, 'office_hours', c.office_hours) AS compound
       FROM units u JOIN compounds c ON c.id = u.compound_id JOIN areas a ON a.id = u.area_id JOIN unit_types t ON t.id = u.unit_type_id
       JOIN residencies d ON d.id = $2 WHERE u.id = $1`, [home.unit_id, home.residency_id]);
  const [me] = await db(
    "SELECT id AS member_id, role, relationship, full_name, contract_mobile, email, photo_file_id, can_create_passes FROM unit_members WHERE id = $1", [home.member_id]);
  return { ...unit, me };
});
export { OPTIONS };
