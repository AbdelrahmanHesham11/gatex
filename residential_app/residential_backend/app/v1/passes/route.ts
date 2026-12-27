import { endpoint, OPTIONS } from "@/lib/api";
import { newToken } from "@/lib/crypto";
import { day, id, line, mobile, object, PAGE, START, unitPage } from "@/lib/fields";
import { homeOf } from "@/lib/home";
import { shareUrl, type Pass } from "@/lib/passes";

export const GET = endpoint({ query: unitPage }, async ({ db, user, query }) => {
  //comment: Drivers and domestic staff can open the family's working guest QR codes, even without permission to create passes wyt ~AbdoHe
  const home = await homeOf(db, user.id, query.unit_id);
  const passes = await db<Pass>(
    `SELECT id, pass_no, share_code, guest_name, guest_mobile, visit_date, status, entered_at, created_at, created_by = $2 AS made_by_me
       FROM guest_passes WHERE residency_id = $1 AND id < $3 ORDER BY id DESC LIMIT ${PAGE}`, [home.residency_id, user.id, query.before ?? START]);
  return { passes: passes.map(shareUrl) };
});

const body = object({ unit_id: id, guest_name: line(2, 100), guest_mobile: mobile.optional(), visit_date: day });

export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const home = await homeOf(db, user.id, body.unit_id);
  const [pass] = await db<Pass>(
    `INSERT INTO guest_passes (share_code, compound_id, unit_id, created_by, guest_name, guest_mobile, visit_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, pass_no, share_code, guest_name, guest_mobile, visit_date, status, created_at`,
    [newToken(), home.compound_id, home.unit_id, user.id, body.guest_name, body.guest_mobile, body.visit_date]);
  return Response.json(shareUrl(pass), { status: 201 });
});
export { OPTIONS };
