import { OPTIONS } from "@/lib/api";
import { dash, staffSignOut } from "@/lib/staff";

export const POST = dash(null, 0, {}, ({ staff }) => staffSignOut(staff));
export { OPTIONS };
