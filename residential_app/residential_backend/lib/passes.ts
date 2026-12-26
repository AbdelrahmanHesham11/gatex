import { setting } from "./config";

export type Pass = Record<string, unknown> & { share_code: string };

/** The code is also what the QR holds, so the app gets both. */
export const shareUrl = (pass: Pass) => ({ ...pass, share_url: `${setting("WEB_URL")}/p/${pass.share_code}` });
