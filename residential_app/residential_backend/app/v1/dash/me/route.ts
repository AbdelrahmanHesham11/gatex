import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { id, language, line, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

/** Who I am, what I can open, how much is waiting, and the lists the forms need. */
export const GET = dash(null, 0, {}, async ({ db, staff }) => {
  const [me] = await db("SELECT s.id, s.full_name, s.job_title, s.email, s.mobile, s.photo_file_id, s.language, s.theme, r.name_en AS role_en, r.name_ar AS role_ar FROM staff s LEFT JOIN roles r ON r.id = s.role_id WHERE s.id = $1", [staff.id]);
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

const body = object({ language: language.optional(), theme: z.enum(["system", "light", "dark"]).optional(), full_name: line(3, 100).optional(), photo_file_id: id.nullable().optional() });

/** My own details. The email is the way to sign in, so only somebody who manages the team can change that. */
export const PATCH = dash(null, 0, { body }, async ({ db, staff, body }) => {
  const [me] = await db<{ full_name: string }>("SELECT full_name FROM staff WHERE id = $1", [staff.id]);
  if (body.photo_file_id && !(await db("SELECT 1 FROM files WHERE id = $1 AND uploaded_by_staff_id = $2 AND content_type LIKE 'image/%'", [body.photo_file_id, staff.id])).length) throw new ApiError(422, "not_valid", ["photo_file_id"]);
  await db("UPDATE staff SET language = coalesce($2, language), theme = coalesce($3, theme), full_name = coalesce($4, full_name), photo_file_id = CASE WHEN $5 THEN $6 ELSE photo_file_id END WHERE id = $1",
    [staff.id, body.language, body.theme, body.full_name, body.photo_file_id !== undefined, body.photo_file_id]);
  if (body.full_name && body.full_name !== me.full_name) await log(db, staff, "settings_team", "Changed their name", `${me.full_name} → ${body.full_name}`);
});
export { OPTIONS };
