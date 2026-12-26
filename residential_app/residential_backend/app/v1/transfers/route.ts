import { endpoint, OPTIONS } from "@/lib/api";
import { email, id, line, mobile, object, unitQuery } from "@/lib/fields";
import { homeOf, ownerOnly } from "@/lib/home";

export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = ownerOnly(await homeOf(db, user.id, query.unit_id));
  return {
    transfers: await db(
      `SELECT t.id, t.buyer_name, t.status, t.created_at, t.decided_at, t.requested_by = $2 AS mine, d.label_en AS reason_en, d.label_ar AS reason_ar,
              (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'me', m.user_id IS NOT DISTINCT FROM $2, 'accepted', a.accepted) ORDER BY m.id)
                 FROM unit_members m LEFT JOIN transfer_answers a ON a.transfer_id = t.id AND a.member_id = m.id
                WHERE m.residency_id = t.residency_id AND m.role = 'owner' AND m.status = 'active') AS owners
         FROM ownership_transfers t LEFT JOIN decision_reasons d ON d.code = t.reason_code
        WHERE t.residency_id = $1 ORDER BY t.id DESC LIMIT 20`, [home.residency_id, user.id]),
  };
});

const body = object({ unit_id: id, buyer_name: line(2, 100), buyer_mobile: mobile, buyer_email: email.optional(), contract_file_id: id, buyer_id_file_id: id.optional() });

/** Asks to hand the apartment to a buyer. Nothing changes until every owner accepts, the fees are paid and management approves. */
export const POST = endpoint({ body }, async ({ db, user, body }) => {
  const home = ownerOnly(await homeOf(db, user.id, body.unit_id));
  const [transfer] = await db(
    `INSERT INTO ownership_transfers (compound_id, unit_id, requested_by, buyer_name, buyer_mobile, buyer_email, contract_file_id, buyer_id_file_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, status, created_at`,
    [home.compound_id, home.unit_id, user.id, body.buyer_name, body.buyer_mobile, body.buyer_email, body.contract_file_id, body.buyer_id_file_id]);
  return Response.json(transfer, { status: 201 });
});
export { OPTIONS };
