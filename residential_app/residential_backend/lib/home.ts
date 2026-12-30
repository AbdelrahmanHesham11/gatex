import type { Db } from "./db";
import { ApiError } from "./errors";

export interface Home {
  member_id: number;
  compound_id: number;
  unit_id: number;
  residency_id: number;
  role: "owner" | "tenant" | "household";
  relationship: "family" | "domestic_staff" | "driver" | null;
  full_name: string;
  today: string;
}

/** The person's place in one apartment. Every endpoint about an apartment starts here. */
export async function homeOf(db: Db, userId: number, unitId: number): Promise<Home> {
  const [home] = await db<Home>(
    `SELECT m.id AS member_id, m.compound_id, m.unit_id, m.residency_id, m.role, m.relationship, m.full_name,
            (now() AT TIME ZONE c.timezone)::date AS today
       FROM unit_members m JOIN compounds c ON c.id = m.compound_id AND c.status <> 'stopped'
      WHERE m.unit_id = $1 AND m.user_id = $2 AND m.status = 'active'`, [unitId, userId]);
  if (!home) throw new ApiError(403, "no_access_to_unit");
  return home;
}

/** Drivers and domestic staff don't see the family's money, visitors at the gate or sale. Guest passes are closed to them in the database (my_pass_residencies). */
export function familyOnly(home: Home): Home {
  if (home.relationship === "driver" || home.relationship === "domestic_staff") throw new ApiError(403, "not_allowed");
  return home;
}

export function ownerOnly(home: Home): Home {
  if (home.role !== "owner") throw new ApiError(403, "not_allowed");
  return home;
}

export function headOnly(home: Home): Home {
  if (home.role === "household") throw new ApiError(403, "not_allowed");
  return home;
}
