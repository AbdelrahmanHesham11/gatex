import type { NextRequest } from "next/server";
import { ApiError } from "./errors";

const settings = { ios: "OLDEST_IOS_APP", android: "OLDEST_ANDROID_APP" } as const;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** The app sends `X-GateX-App: ios/1.4.0`. Below the version in the settings it only hears "update_required". Browsers send nothing. */
export function checkAppVersion(request: NextRequest): void {
  const [system, version = ""] = (request.headers.get("x-gatex-app") ?? "").split("/");
  if ((system !== "ios" && system !== "android") || !VERSION.test(version)) return;
  const oldest = process.env[settings[system]]?.trim() ?? "";
  // A setting with a typing mistake is skipped, so it can't lock everybody out
  if (VERSION.test(oldest) && version.localeCompare(oldest, "en", { numeric: true }) < 0) throw new ApiError(426, "update_required");
}
