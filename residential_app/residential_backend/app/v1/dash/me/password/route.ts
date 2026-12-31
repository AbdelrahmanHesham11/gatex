import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { object, password } from "@/lib/fields";
import { refuseEasy } from "@/lib/passwords";
import { changeStaffPassword, dash } from "@/lib/staff";

export const POST = dash(null, 0, { body: object({ current: z.string().min(1).max(128), password }) }, async ({ request, staff, network, body }) => {
  refuseEasy(body.password, "");
  await changeStaffPassword(request, staff, body.current, body.password, network);
});
export { OPTIONS };
