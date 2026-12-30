import type { NextRequest } from "next/server";
import { binding } from "./config";
import { ApiError } from "./errors";

/**
 * Requests per minute. The numbers for Cloudflare are in wrangler.jsonc: keep both the same.
 * PUBLIC and IP count a whole network, and a compound's Wi-Fi is one network. They only stop floods.
 * Guessing is stopped per person: wrong passwords and codes are counted in the database.
 */
const perMinute = { LIMIT_PUBLIC: 300, LIMIT_IP: 3000, LIMIT_USER: 120, LIMIT_STAFF: 300 };
const seen = new Map<string, number>();
let minute = 0;

export async function limit(name: keyof typeof perMinute, who: string): Promise<void> {
  const limiter = binding(name);
  let ok: boolean;
  if (limiter) {
    ok = (await limiter.limit({ key: who })).success;
  } else {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) { minute = now; seen.clear(); }
    const count = (seen.get(name + who) ?? 0) + 1;
    seen.set(name + who, count);
    ok = count <= perMinute[name];
  }
  if (!ok) throw new ApiError(429, "too_many_requests");
}

/** Cloudflare sets this header itself, so a caller can't fake it. One home gets a whole IPv6 /64, so it counts as one. */
export function networkOf(request: NextRequest): string {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!ip.includes(":")) return ip.slice(0, 45);
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end] : start;
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
