import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { ApiError, notFound } from "@/lib/errors";
import { byId, day, id, line, mobile, object } from "@/lib/fields";
import { dash, log, type Staff } from "@/lib/staff";
import type { Db } from "@/lib/db";

const find = async (db: Db, unit: number) => {
  const [u] = await db<{ id: number; number: string }>("SELECT id, number FROM units WHERE id = $1 AND removed_at IS NULL FOR NO KEY UPDATE", [unit]);
  if (!u) throw notFound();
  return u;
};

export const GET = dash("units", 1, byId, async ({ db, params }) => {
  const [unit] = await db(
    `SELECT u.id, u.number, u.area_id, a.name AS area, u.unit_type_id, t.name AS type, t.daily_pass_limit, u.status, u.people_count, u.owner_name, u.owner_mobile, u.created_at
       FROM units u JOIN areas a ON a.id = u.area_id JOIN unit_types t ON t.id = u.unit_type_id WHERE u.id = $1 AND u.removed_at IS NULL`, [params.id]);
  if (!unit) throw notFound();
  return {
    ...unit,
    people: await db(
      `SELECT m.id, m.role, m.relationship, m.full_name, m.contract_mobile, m.email, m.photo_file_id, m.can_create_passes, m.user_id IS NOT NULL AS joined, d.kind AS side
         FROM unit_members m JOIN residencies d ON d.id = m.residency_id WHERE m.unit_id = $1 AND m.status = 'active' ORDER BY (d.kind = 'tenant') DESC, (m.role = 'household'), m.id`, [params.id]),
    rental: (await db("SELECT id, started_at, contract_ends_on FROM residencies WHERE unit_id = $1 AND kind = 'tenant' AND ended_at IS NULL", [params.id]))[0] ?? null,
    earlier: await db(
      `SELECT d.id, d.kind, d.started_at, d.ended_at, (SELECT string_agg(m.full_name, ', ' ORDER BY m.id) FROM unit_members m WHERE m.residency_id = d.id AND m.role <> 'household') AS names
         FROM residencies d WHERE d.unit_id = $1 AND d.ended_at IS NOT NULL ORDER BY d.ended_at DESC LIMIT 10`, [params.id]),
  };
});

const person = { name: line(2, 100), mobile };
const body = z.discriminatedUnion("change", [
  object({ change: z.literal("details"), number: line(1, 30), area_id: id, unit_type_id: id, owner_name: line(2, 100).nullable(), owner_mobile: mobile.nullable() }),
  object({ change: z.literal("add_owner"), ...person }),
  object({ change: z.literal("start_rental"), ...person, ends_on: day }),
  object({ change: z.literal("extend_rental"), ends_on: day }),
  object({ change: z.literal("end_rental") }),
  object({ change: z.literal("remove_person"), member_id: id }),
  object({ change: z.literal("remove") }),
]);

/** Each change checks the permission again in the database, and cancels what depends on it: passes, bookings and waiting requests. */
export const PATCH = dash("units", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  const unit = await find(db, params.id);
  const done = (action: string, about = unit.number) => log(db, staff, "units", action, about);
  switch (body.change) {
    case "details":
      await db("UPDATE units SET number = $2, area_id = $3, unit_type_id = $4, owner_name = $5, owner_mobile = $6 WHERE id = $1", [unit.id, body.number, body.area_id, body.unit_type_id, body.owner_name, body.owner_mobile]);
      return void (await done("Changed an apartment", unit.number === body.number ? unit.number : `${unit.number} → ${body.number}`));
    case "add_owner":
      await db("SELECT staff_add_owner($1, $2, NULL, $3, $4)", [staff.id, unit.id, body.name, body.mobile]);
      return void (await done("Added an owner", `${unit.number}, ${body.name}`));
    case "start_rental":
      await future(db, staff, body.ends_on);
      if ((await db("SELECT 1 FROM residencies WHERE unit_id = $1 AND kind = 'tenant' AND ended_at IS NULL", [unit.id])).length) throw new ApiError(409, "already_rented");
      await db("SELECT staff_start_rental($1, $2, $3, $4, $5)", [staff.id, unit.id, body.name, body.mobile, body.ends_on]);
      return void (await done("Started a rental", `${unit.number}, ${body.name}`));
    case "extend_rental":
      await future(db, staff, body.ends_on);
      await db("SELECT staff_extend_rental($1, $2, $3)", [staff.id, await rental(db, unit.id), body.ends_on]);
      return void (await done("Changed the end of a rental", `${unit.number}, ${body.ends_on}`));
    case "end_rental":
      await db("SELECT staff_end_residency($1, $2)", [staff.id, await rental(db, unit.id)]);
      return void (await done("Ended a rental"));
    case "remove_person": {
      const [m] = await db<{ full_name: string }>("SELECT full_name FROM unit_members WHERE id = $1 AND unit_id = $2 AND status = 'active'", [body.member_id, unit.id]);
      if (!m) throw notFound();
      await db("SELECT staff_remove_member($1, $2)", [staff.id, body.member_id]);
      return void (await done("Removed a person", `${unit.number}, ${m.full_name}`));
    }
    case "remove":
      await db("SELECT staff_remove_unit($1, $2)", [staff.id, unit.id]);
      return void (await done("Removed an apartment"));
  }
});

async function rental(db: Db, unit: number) {
  const [d] = await db<{ id: number }>("SELECT id FROM residencies WHERE unit_id = $1 AND kind = 'tenant' AND ended_at IS NULL", [unit]);
  if (!d) throw new ApiError(409, "residency_not_open");
  return d.id;
}
/** A rental can't end in the past. */
async function future(db: Db, staff: Staff, ends: string) {
  const [{ ok }] = await db<{ ok: boolean }>("SELECT $2::date > (now() AT TIME ZONE timezone)::date AS ok FROM compounds WHERE id = $1", [staff.compound_id, ends]);
  if (!ok) throw new ApiError(422, "not_valid", ["ends_on"]);
}
export { OPTIONS };
