import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { ApiError, notFound } from "@/lib/errors";
import { email, hour, id, line, object, paragraph } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

const phone = z.string().regex(/^\+?[0-9]{3,15}$/); // also short numbers such as 19888
const office = object({ open: z.boolean(), from: hour, to: hour }).refine((d) => !d.open || d.from < d.to, { path: ["to"] });
const limit = z.number().int().min(0).max(500);
const question = { question_en: line(3, 200), question_ar: line(3, 200), answer_en: paragraph(3, 1500), answer_ar: paragraph(3, 1500) };

export const GET = dash("settings", 1, {}, async ({ db, staff }) => ({
  compound: (await db("SELECT office_phone, office_address, security_phone, email, office_hours, fee_due_day FROM compounds WHERE id = $1", [staff.compound_id]))[0],
  areas: await db("SELECT a.id, a.name, (SELECT count(*) FROM units u WHERE u.compound_id = a.compound_id AND u.area_id = a.id AND u.removed_at IS NULL) AS units FROM areas a ORDER BY a.sort_order, a.name"),
  gates: await db("SELECT g.id, g.name, (SELECT count(*) FROM staff s WHERE s.gate_id = g.id AND s.status <> 'stopped') AS guards FROM gates g WHERE g.removed_at IS NULL ORDER BY g.name"),
  types: await db("SELECT t.id, t.name, t.daily_pass_limit, (SELECT count(*) FROM units u WHERE u.unit_type_id = t.id AND u.removed_at IS NULL) AS units FROM unit_types t ORDER BY t.name"),
  questions: await db("SELECT id, question_en, question_ar, answer_en, answer_ar FROM help_questions ORDER BY sort_order, id"),
}));

const body = z.discriminatedUnion("change", [
  object({ change: z.literal("contact"), office_phone: phone.nullable(), security_phone: phone.nullable(), email: email.nullable(), office_address: line(2, 200).nullable() }),
  object({ change: z.literal("hours"), office_hours: z.array(office).length(7) }), // Sunday first
  object({ change: z.literal("due_day"), fee_due_day: z.number().int().min(1).max(28) }),
  object({ change: z.literal("area"), id: id.nullable(), name: line(1, 60) }), // no id = a new one
  object({ change: z.literal("gate"), id: id.nullable(), name: line(1, 60) }),
  object({ change: z.literal("type"), id: id.nullable(), name: line(1, 60), daily_pass_limit: limit }),
  object({ change: z.literal("question"), id: id.nullable(), ...question }),
  object({ change: z.literal("order"), questions: z.array(id).min(1).max(100) }),
  object({ change: z.literal("remove"), what: z.enum(["area", "gate", "type", "question"]), id }),
]);

export const PATCH = dash("settings", 2, { body }, async ({ db, staff, body }) => {
  const c = staff.compound_id;
  const done = (action: string, about: string) => log(db, staff, "settings_team", action, about);
  const one = async (text: string, values: unknown[]) => { const [row] = await db<{ name: string }>(text, values); if (!row) throw notFound(); return row.name; };
  switch (body.change) {
    case "contact":
      await db("UPDATE compounds SET office_phone = $2, security_phone = $3, email = $4, office_address = $5 WHERE id = $1", [c, body.office_phone, body.security_phone, body.email, body.office_address]);
      return void (await done("Changed the contact details", [body.office_phone, body.security_phone, body.email, body.office_address].filter(Boolean).join(", ") || "—"));
    case "hours":
      await db("UPDATE compounds SET office_hours = $2 WHERE id = $1", [c, JSON.stringify(body.office_hours)]);
      return void (await done("Changed the office hours", body.office_hours.map((d) => (d.open ? `${d.from}–${d.to}` : "—")).join(", ")));
    case "due_day":
      await db("UPDATE compounds SET fee_due_day = $2 WHERE id = $1", [c, body.fee_due_day]);
      return void (await done("Changed the day fees are due", String(body.fee_due_day)));
    case "area":
      if (body.id) await one("UPDATE areas SET name = $2 WHERE id = $1 RETURNING name", [body.id, body.name]);
      else await db("INSERT INTO areas (compound_id, name, sort_order) SELECT $1, $2, coalesce(max(sort_order), 0) + 1 FROM areas", [c, body.name]);
      return void (await done(body.id ? "Renamed an area" : "Added an area", body.name));
    case "gate":
      if (body.id) await one("UPDATE gates SET name = $2 WHERE id = $1 AND removed_at IS NULL RETURNING name", [body.id, body.name]);
      else await db("INSERT INTO gates (compound_id, name) VALUES ($1, $2)", [c, body.name]);
      return void (await done(body.id ? "Renamed a gate" : "Added a gate", body.name));
    case "type":
      if (body.id) await one("UPDATE unit_types SET name = $2, daily_pass_limit = $3 WHERE id = $1 RETURNING name", [body.id, body.name, body.daily_pass_limit]);
      else await db("INSERT INTO unit_types (compound_id, name, daily_pass_limit) VALUES ($1, $2, $3)", [c, body.name, body.daily_pass_limit]);
      return void (await done(body.id ? "Changed an apartment type" : "Added an apartment type", `${body.name}: ${body.daily_pass_limit}`));
    case "question": {
      const values = [body.question_en, body.question_ar, body.answer_en, body.answer_ar];
      if (body.id) await one("UPDATE help_questions SET question_en = $2, question_ar = $3, answer_en = $4, answer_ar = $5 WHERE id = $1 RETURNING question_en AS name", [body.id, ...values]);
      else {
        const added = await db("INSERT INTO help_questions (compound_id, question_en, question_ar, answer_en, answer_ar, sort_order) SELECT $1, $2, $3, $4, $5, coalesce(max(sort_order), 0) + 1 FROM help_questions HAVING count(*) < 100 RETURNING id", [c, ...values]);
        if (!added.length) throw new ApiError(409, "too_many_questions");
      }
      return void (await done(body.id ? "Changed a help question" : "Added a help question", body.question_en));
    }
    case "order":
      await db("UPDATE help_questions q SET sort_order = o.n FROM unnest($1::bigint[]) WITH ORDINALITY o(id, n) WHERE q.id = o.id", [body.questions]);
      return;
    case "remove": {
      if (body.what === "gate") {
        if ((await db("SELECT 1 FROM staff WHERE gate_id = $1 AND status <> 'stopped'", [body.id])).length) throw new ApiError(409, "gate_has_guards");
        return void (await done("Removed a gate", await one("UPDATE gates SET removed_at = now() WHERE id = $1 AND removed_at IS NULL RETURNING name", [body.id])));
      }
      if (body.what === "question") return void (await done("Removed a help question", await one("DELETE FROM help_questions WHERE id = $1 RETURNING question_en AS name", [body.id])));
      const area = body.what === "area";
      const name = await one(area ? "DELETE FROM areas WHERE id = $1 RETURNING name" : "DELETE FROM unit_types WHERE id = $1 RETURNING name", [body.id])
        .catch((e: { code?: string }) => { throw e.code === "23503" ? new ApiError(409, "still_used") : e; }); // apartments, news or old figures point to it
      return void (await done(area ? "Removed an area" : "Removed an apartment type", name));
    }
  }
});
export { OPTIONS };
