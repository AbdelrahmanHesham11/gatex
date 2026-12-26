import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
export interface Bucket {
  put(key: string, value: Uint8Array): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream } | null>;
  delete(key: string): Promise<void>;
}
interface Bindings {
  DB_AUTH: { connectionString: string };
  DB_APP: { connectionString: string };
  DB_DASH: { connectionString: string };
  FILES: Bucket;
  LIMIT_PUBLIC: RateLimiter;
  LIMIT_IP: RateLimiter;
  LIMIT_USER: RateLimiter;
  LIMIT_STAFF: RateLimiter;
}

export const onCloudflare = () => globalThis.navigator?.userAgent === "Cloudflare-Workers";

/** Undefined on a developer's computer. On Cloudflare a missing binding stops the request instead of skipping a check. */
export function binding<K extends keyof Bindings>(name: K): Bindings[K] | undefined {
  if (!onCloudflare()) return undefined;
  const value = (getCloudflareContext().env as unknown as Partial<Bindings>)[name];
  if (!value) throw new Error(`Missing Cloudflare binding ${name}`);
  return value;
}

export function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing setting ${name}`);
  return value;
}

/** Each key has one job, so a leak of one doesn't open the others. */
export function key(name: "JWT_KEY" | "ACTOR_KEY" | "CODE_KEY" | "PASSWORD_KEY" | "DIGITAL_ID_KEY"): Buffer {
  const value = setting(name);
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error(`${name} must be 64 hex characters`);
  return Buffer.from(value, "hex");
}

export const webOrigins = () => setting("WEB_ORIGINS").split(",").map((o) => o.trim());
