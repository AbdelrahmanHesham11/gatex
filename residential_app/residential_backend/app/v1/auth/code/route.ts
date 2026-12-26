import { z } from "zod";
import { OPTIONS, publicEndpoint } from "@/lib/api";
import { sendCode } from "@/lib/codes";
import { language, mobile, object } from "@/lib/fields";

const body = object({ mobile, channel: z.enum(["whatsapp", "sms"]).default("whatsapp"), language: language.default("en") });

/** The answer is the same for every number, so nobody can find out who lives here. */
export const POST = publicEndpoint({ body }, async ({ body, network }) => {
  await sendCode({ ...body, purpose: "sign_in", network });
  return { sent: true, valid_minutes: 5, resend_after_seconds: 45 };
});
export { OPTIONS };
