import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { refresh } from "@/lib/auth";
import { object } from "@/lib/fields";

const body = object({ refresh_token: z.string().regex(/^[\w-]{43}$/) });

export const POST = publicEndpoint({ body, limited: false }, ({ body }) => refresh(body.refresh_token));
export { OPTIONS };
