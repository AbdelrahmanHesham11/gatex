import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId, money, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** The fee of every apartment of this type. Bills already made keep their amount. Null = no fee. */
export const PATCH = dash("fees", 2, { ...byId, body: object({ monthly_fee: money.nullable() }) }, async ({ db, staff, params, body }) => {
  const [type] = await db<{ name: string }>("UPDATE unit_types SET monthly_fee = $2 WHERE id = $1 RETURNING name", [params.id, body.monthly_fee]);
  if (!type) throw notFound();
  await log(db, staff, "units", "Changed the monthly fee", `${type.name}: ${body.monthly_fee ?? "no fee"}`);
});
export { OPTIONS };
