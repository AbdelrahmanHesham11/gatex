import { jwtVerify, SignJWT } from "jose";
import type { NextRequest } from "next/server";
import { key, webOrigins } from "./config";
import { hmac, newToken, sha256 } from "./crypto";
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

/** Which refresh token an access token came with. */
const pairOf = (refresh: string) => sha256(refresh).toString("hex").slice(0, 16);

async function accessToken(userId: number, deviceId: number, refresh: string) {
  return {
    access_token: await new SignJWT({ device: deviceId, pair: pairOf(refresh) })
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
  return { ...(await accessToken(userId, device.id, refresh)), refresh_token: refresh };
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

/** How many renewals back an old token is still recognised. A phone in use renews about every 15 minutes, so this is 5 days without a break. */
const CHAIN = 500;

/** An old request can arrive late on a bad connection. For this long it is only refused. */
const LATE_MINUTES = 10;

/**
 * Each refresh token is replaced when it is used. The next one is worked out from it, so asking again gives the same
 * answer, never a second valid token. A phone may ask again until it has used the new access token: before that the
 * answer may have got lost, however long ago. After that, an old token means somebody copied it, so that phone is signed out.
 */
export async function refresh(token: string) {
  const after = (t: string) => hmac(key("JWT_KEY"), `next_refresh_token|${t}`).toString("base64url");
  const next = after(token);
  const device = await asSignIn(async (db) => {
    const [row] = await db<{ id: number; user_id: number }>(
      `UPDATE app_devices SET previous_hash = refresh_hash, refresh_hash = $2, received = false, last_used_at = now(), expires_at = now() + interval '60 days'
        WHERE refresh_hash = $1 AND user_id IS NOT NULL AND expires_at > now() RETURNING id, user_id`,
      [sha256(token), sha256(next)],
    );
    if (row) return row;
    const [old] = await db<{ id: number; user_id: number; lost: boolean; late: boolean }>(
      `SELECT id, user_id, NOT received AND refresh_hash = $2 AND expires_at > now() AS lost, last_used_at > now() - interval '${LATE_MINUTES} minutes' AS late
         FROM app_devices WHERE previous_hash = $1 AND user_id IS NOT NULL FOR UPDATE`,
      [sha256(token), sha256(next)],
    );
    if (old?.lost) {
      await db("UPDATE app_devices SET last_used_at = now() WHERE id = $1", [old.id]); // LATE_MINUTES count from here
      return old;
    }
    if (old && !old.late) await db("DELETE FROM app_devices WHERE id = $1", [old.id]);
    if (!old) {
      // Older still? Each token leads to the next one, so walk on until the one that phone has now
      const later: Buffer[] = [];
      for (let t = after(next); later.length < CHAIN; t = after(t)) later.push(sha256(t));
      await db(`DELETE FROM app_devices WHERE refresh_hash = ANY($1) AND last_used_at <= now() - interval '${LATE_MINUTES} minutes'`, [later]);
    }
    return undefined;
  });
  if (!device) throw unauthorized();
  return { ...(await accessToken(device.user_id, device.id, next)), refresh_token: next };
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
    const { payload } = await jwtVerify(token, key("JWT_KEY"), {
      algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE, typ: "at+jwt", requiredClaims: ["exp", "sub", "device"],
    }).catch(() => { throw unauthorized(); });
    const id = Number(payload.sub), deviceId = Number(payload.device);
    // The signature alone would let a copied token work until it ends. Signing out deletes this row, and so does everything else that ends a session.
    const device = await asSignIn(async (db) => {
      const [row] = await db<{ received: boolean; pair: string }>(
        "SELECT received, left(encode(refresh_hash, 'hex'), 16) AS pair FROM app_devices WHERE id = $1 AND user_id = $2 AND expires_at > now()", [deviceId, id]);
      // The first call with a new access token shows that its refresh token arrived too
      if (row && !row.received && row.pair === payload.pair) {
        await db("UPDATE app_devices SET received = true WHERE id = $1 AND NOT received AND left(encode(refresh_hash, 'hex'), 16) = $2", [deviceId, row.pair]);
      }
      return row;
    });
    if (!device) throw unauthorized();
    return { id, deviceId };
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
