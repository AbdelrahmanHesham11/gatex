import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { search } from "@/lib/dash-fields";
import { id, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

const TODAY = "(SELECT (now() AT TIME ZONE timezone)::date FROM compounds WHERE id = $1)";
const tabs = {
  today: { where: `p.visit_date = ${TODAY}`, order: "DESC", beyond: "<" },
  coming: { where: `p.visit_date > ${TODAY}`, order: "ASC", beyond: ">" },
  past: { where: `p.visit_date < ${TODAY}`, order: "DESC", beyond: "<" },
  cancelled: { where: "p.status = 'cancelled'", order: "DESC", beyond: "<" },
} as const;
const query = object({ tab: z.enum(["today", "coming", "past", "cancelled"]).default("today"), status: z.enum(["all", "active", "entered", "missed", "cancelled"]).default("all"), q: search, area_id: id.optional(), after: id.optional() });

/** Passes that residents made. The code of a pass is never sent here: whoever has it can enter. */
export const GET = dash("guest_passes", 1, { query }, async ({ db, staff, query }) => {
  const tab = tabs[query.tab];
  return {
    today: (await db(`SELECT count(*) FILTER (WHERE status <> 'cancelled') AS passes, count(*) FILTER (WHERE status = 'entered') AS entered, count(*) FILTER (WHERE status = 'active') AS expected FROM guest_passes p WHERE compound_id = $1 AND ${tabs.today.where}`, [staff.compound_id]))[0],
    passes: await db(
      `SELECT p.id, p.pass_no, p.guest_name, p.visit_date, p.status, p.entered_at, g.name AS gate, u.number AS unit,
              m.full_name AS resident
         FROM guest_passes p JOIN units u ON u.id = p.unit_id LEFT JOIN gates g ON g.id = p.entered_gate_id
              LEFT JOIN LATERAL (SELECT full_name FROM unit_members WHERE residency_id = p.residency_id AND user_id = p.created_by ORDER BY id DESC LIMIT 1) m ON true
        WHERE p.compound_id = $1 AND ${tab.where} AND (p.status::text = $2 OR $2 = 'all' AND (p.status <> 'cancelled' OR ${query.tab === "cancelled"})) AND ($3::bigint IS NULL OR u.area_id = $3)
          AND ($4 = '' OR position(lower($4) IN lower(p.guest_name)) > 0 OR position(lower($4) IN lower(u.number)) > 0 OR position(lower($4) IN lower(coalesce(m.full_name, ''))) > 0 OR 'g-' || p.pass_no = lower($4))
          AND ($5::bigint IS NULL OR (p.visit_date, p.id) ${tab.beyond} (SELECT visit_date, id FROM guest_passes WHERE id = $5))
        ORDER BY p.visit_date ${tab.order}, p.id ${tab.order} LIMIT 50`, [staff.compound_id, query.status, query.area_id, query.q, query.after]),
  };
});
export { OPTIONS };
