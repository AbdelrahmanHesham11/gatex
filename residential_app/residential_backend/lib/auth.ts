import { jwtVerify, SignJWT } from "jose";
import type { NextRequest } from "next/server";
import { key, webOrigins } from "./config";
import { newToken, sha256 } from "./crypto";
import { asSignIn, type Db } from "./db";
import { ApiError } from "./errors";

export interface User {
  id: number;
  /** The installed app. Empty in a browser. */
  deviceId?: number;
  sessionHash?: Buffer;
}

const ISSUER = "gatex";
const AUDIENCE = "gatex-resident"; // says who the token is for
const ACCESS_MINUTES = 15;
const secure = process.env.NODE_ENV === "production";
/** With __Host- a browser only accepts the cookie over HTTPS and never from another subdomain. */
const COOKIE = secure ? "__Host-gatex" : "gatex";

const cookie = (value: string, seconds: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
export const clearCookie = () => cookie("", 0);

const unauthorized = () => new ApiError(401, "sign_in_required");

async function accessToken(userId: number, deviceId: number) {
  return {
    access_token: await new SignJWT({ device: deviceId })
      .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
      .setIssuer(ISSUER).setAudience(AUDIENCE).setSubject(String(userId))
      .setIssuedAt().setExpirationTime(`${ACCESS_MINUTES}m`)
      .sign(key("JWT_KEY")),
    expires_in: ACCESS_MINUTES * 60,
  };
}

async function startAppSession(db: Db, userId: number) {
  const refresh = newToken();
  const [device] = await db<{ id: number }>(
    "INSERT INTO app_devices (user_id, refresh_hash, expires_at) VALUES ($1, $2, now() + interval '60 days') RETURNING id",
    [userId, sha256(refresh)],
  );
  return { ...(await accessToken(userId, device.id)), refresh_token: refresh };
}

/** The website gets a cookie its own scripts can't read. Only the apps get tokens. */
export function checkClient(client: "app" | "web", origin: string | undefined): void {
  if ((client === "web") !== (origin !== undefined)) throw new ApiError(403, "origin_not_allowed");
}
export async function startSession(db: Db, userId: number, client: "app" | "web") {
  if (client === "app") return startAppSession(db, userId);
  return Response.json({ signed_in: true }, { headers: { "Set-Cookie": await startWebSession(db, userId) } });
}

/** Always a new token, so one planted in the browser before sign-in is worth nothing. */
async function startWebSession(db: Db, userId: number): Promise<string> {
  const token = newToken();
  await db("INSERT INTO web_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '30 days')", [sha256(token), userId]);
  return cookie(token, 30 * 86_400);
}

/** Each refresh token works once. Seeing an old one again means somebody copied it, so that phone is signed out. */
export async function refresh(token: string) {
  const next = newToken();
  const device = await asSignIn(async (db) => {
    const [row] = await db<{ id: number; user_id: number }>(
      `UPDATE app_devices SET previous_hash = refresh_hash, refresh_hash = $2, last_used_at = now(), expires_at = now() + interval '60 days'
        WHERE refresh_hash = $1 AND user_id IS NOT NULL AND expires_at > now() RETURNING id, user_id`,
      [sha256(token), sha256(next)],
    );
    //comment: If the reply is lost on bad signal, the retry with the old token signs the phone out. Allow the old token for a short time ~AbdoHe
    if (!row) await db("DELETE FROM app_devices WHERE previous_hash = $1 AND user_id IS NOT NULL", [sha256(token)]);
    return row;
  });
  if (!device) throw unauthorized();
  return { ...(await accessToken(device.user_id, device.id)), refresh_token: next };
}

/** Browsers send Origin with every request that changes something. Apps send none. */
export function allowedOrigin(request: NextRequest): string | undefined {
  const origin = request.headers.get("origin");
  if (origin === null) return undefined;
  if (!webOrigins().includes(origin)) throw new ApiError(403, "origin_not_allowed");
  return origin;
}

export async function whoIs(request: NextRequest, origin: string | undefined): Promise<User> {
  const header = request.headers.get("authorization");
  if (header !== null) {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(header)?.[1];
    if (!token) throw unauthorized();
    //comment: A stolen access token keeps working for up to 15 minutes after sign-out ~AbdoHe
    const { payload } = await jwtVerify(token, key("JWT_KEY"), {
      algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE, typ: "at+jwt", requiredClaims: ["exp", "sub", "device"],
    }).catch(() => { throw unauthorized(); });
    return { id: Number(payload.sub), deviceId: Number(payload.device) };
  }
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) throw unauthorized();
  // Another website can make a browser send the cookie, but it can't fake the Origin.
  if (request.method !== "GET" && request.method !== "HEAD" && !origin) throw new ApiError(403, "origin_not_allowed");
  const sessionHash = sha256(token);
  const [session] = await asSignIn((db) =>
    db<{ user_id: number }>("SELECT user_id FROM web_sessions WHERE token_hash = $1 AND user_id IS NOT NULL AND expires_at > now()", [sessionHash]));
  if (!session) throw unauthorized();
  return { id: session.user_id, sessionHash };
}
