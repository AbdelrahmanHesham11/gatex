import { OPTIONS, publicEndpoint } from "@/lib/api";

export const GET = publicEndpoint({}, async () => ({ ok: true }));
export { OPTIONS };
