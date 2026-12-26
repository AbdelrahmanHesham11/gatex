import { z } from "zod";
import { OPTIONS, signedIn } from "@/lib/api";
import { asSignIn } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { object } from "@/lib/fields";

const body = object({ push_token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,200}\]$/).nullable() });

/** The app sends what getExpoPushTokenAsync gave it. null: no more pushes to this phone. */
export const PUT = signedIn({ body }, async ({ user, body }) => {
  if (!user.deviceId) throw new ApiError(409, "only_for_the_app");
  await asSignIn(async (db) => {
    // One phone belongs to one person: whoever used it before stops getting its notifications.
    if (body.push_token) await db("UPDATE app_devices SET push_token = NULL WHERE push_token = $1 AND id <> $2", [body.push_token, user.deviceId]);
    await db("UPDATE app_devices SET push_token = $1 WHERE id = $2 AND user_id = $3", [body.push_token, user.deviceId, user.id]);
  });
});
export { OPTIONS };
