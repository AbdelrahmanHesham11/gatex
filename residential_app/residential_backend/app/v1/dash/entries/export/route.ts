import { OPTIONS } from "@/lib/api";
import { csv, MOST_LINES } from "@/lib/csv";
import { range } from "@/lib/dash-fields";
import { dash, log } from "@/lib/staff";

const WHY = {
  en: { wrong_day: "The pass is for another day", already_used: "The pass was already used", cancelled: "The pass was cancelled", expired_code: "The code was too old", no_access: "No access", unknown_code: "Unknown code", wrong_compound: "A code of another compound" },
  ar: { wrong_day: "التصريح ليوم آخر", already_used: "استُخدم التصريح من قبل", cancelled: "التصريح ملغى", expired_code: "انتهت مدة الرمز", no_access: "بدون صلاحية", unknown_code: "رمز غير معروف", wrong_compound: "رمز لكمبوند آخر" },
};
interface Line { time: string; person_name: string; kind: "resident" | "guest"; unit: string | null; gate: string; accepted: boolean; reject_reason: keyof (typeof WHY)["en"] | null; guard: string | null }

/** The scans of up to 31 days as a file for Excel. Who took it is in the activity log. */
export const GET = dash("gate_entries", 1, { query: range() }, async ({ db, staff, query }) => {
  const ar = query.lang === "ar";
  const lines = await db<Line>(
    `SELECT to_char(e.occurred_at AT TIME ZONE c.timezone, 'YYYY-MM-DD HH24:MI') AS time, e.person_name, e.kind, u.number AS unit, g.name AS gate, e.accepted, e.reject_reason, s.full_name AS guard
       FROM compounds c JOIN gate_entries e ON e.compound_id = c.id AND e.occurred_at >= $2::date::timestamp AT TIME ZONE c.timezone AND e.occurred_at < ($3::date + 1)::timestamp AT TIME ZONE c.timezone
       JOIN gates g ON g.id = e.gate_id LEFT JOIN units u ON u.id = e.unit_id LEFT JOIN staff s ON s.id = e.guard_id
      WHERE c.id = $1 ORDER BY e.occurred_at, e.id LIMIT ${MOST_LINES + 1}`, [staff.compound_id, query.from, query.to]);
  const file = csv(`gate-entries-${query.from}-${query.to}`, ar ? ["الوقت", "الاسم", "النوع", "الشقة", "البوابة", "النتيجة", "السبب", "الحارس"] : ["Time", "Name", "Type", "Apartment", "Gate", "Result", "Reason", "Guard"],
    lines.map((e) => [e.time, e.person_name, e.kind === "guest" ? (ar ? "زائر" : "Guest") : ar ? "ساكن" : "Resident", e.unit, e.gate, e.accepted ? (ar ? "دخل" : "Entered") : ar ? "مرفوض" : "Refused", e.reject_reason && WHY[query.lang][e.reject_reason], e.guard]));
  await log(db, staff, "gate", "Exported gate entries", `${query.from} – ${query.to}`);
  return file;
});
export { OPTIONS };
