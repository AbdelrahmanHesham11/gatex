import { endpoint, OPTIONS } from "@/lib/api";

/** For someone new who is choosing where they live. */
export const GET = endpoint({}, async ({ db }) => ({ compounds: await db("SELECT id, name FROM open_compounds()") }));
export { OPTIONS };
