import { endpoint, OPTIONS } from "@/lib/api";
import { unitQuery } from "@/lib/fields";
import { homeOf } from "@/lib/home";

export const GET = endpoint({ query: unitQuery }, async ({ db, user, query }) => {
  const home = await homeOf(db, user.id, query.unit_id);
  return {
    questions: await db("SELECT id, question_en, question_ar, answer_en, answer_ar FROM help_questions WHERE compound_id = $1 ORDER BY sort_order, id", [home.compound_id]),
  };
});
export { OPTIONS };
