import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { language, object } from "@/lib/fields";
import { dash } from "@/lib/staff";

/** Who I am, what I can open, how much is waiting, and the lists the forms need. */
export const GET = dash(null, 0, {}, async ({ db, staff }) => {
  const [me] = await db("SELECT id, full_name, job_title, email, language, theme FROM staff WHERE id = $1", [staff.id]);
  const [compound] = await db("SELECT id, name, currency, timezone, (now() AT TIME ZONE timezone)::date AS today FROM compounds WHERE id = $1", [staff.compound_id]);
  const allowed = await db<{ page: string; level: number }>("SELECT page, level FROM staff_permissions WHERE staff_id = $1", [staff.id]);
  const can = Object.fromEntries(allowed.map((p) => [p.page, p.level]));
  const [w] = await db<Record<string, number>>("SELECT * FROM count_waiting($1)", [staff.compound_id]);
  const [n] = await db<{ jobs: number; posts: number; numbers: number }>(
    `SELECT (SELECT count(*) FROM maintenance_requests WHERE compound_id = $1 AND status <> 'closed' AND technician_id IS NULL) AS jobs,
            (SELECT count(*) FROM posts WHERE compound_id = $1 AND status = 'waiting') AS posts,
            (SELECT count(*) FROM login_changes WHERE status = 'open' AND method = 'id_check' AND apply_after IS NULL) AS numbers`, [staff.compound_id]);
  const waiting: Record<string, number> = {};
  if (can.access_requests) waiting.access_requests = w.access + w.transfers;
  if (can.profile_changes) waiting.profile_changes = w.profiles + n.numbers;
  if (can.household) waiting.household = w.household;
  if (can.maintenance) waiting.maintenance = n.jobs;
  if (can.news) waiting.news = n.posts;
  return {
    me, compound, can, waiting,
    unread: (await db<{ n: number }>("SELECT count(*) AS n FROM (SELECT 1 FROM staff_notifications WHERE staff_id = $1 AND read_at IS NULL LIMIT 100) q", [staff.id]))[0].n,
    areas: await db("SELECT id, name FROM areas ORDER BY sort_order, name"),
    unit_types: await db("SELECT id, name FROM unit_types ORDER BY name"),
    gates: await db("SELECT id, name FROM gates WHERE removed_at IS NULL ORDER BY name"),
    reasons: await db("SELECT code, flow, label_en, label_ar FROM decision_reasons WHERE code NOT IN ('booking.moved_out', 'pass.moved_out', 'pass.member_removed', 'pass.not_allowed') ORDER BY code"),
  };
});

export const PATCH = dash(null, 0, { body: object({ language: language.optional(), theme: z.enum(["system", "light", "dark"]).optional() }) }, async ({ db, staff, body }) => {
  await db("UPDATE staff SET language = coalesce($2, language), theme = coalesce($3, theme) WHERE id = $1", [staff.id, body.language, body.theme]);
});
export { OPTIONS };
