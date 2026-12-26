import { randomUUID } from "node:crypto";
import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { checkAppVersion } from "./app-version";
import { allowedOrigin, whoIs, type User } from "./auth";
import { asUser, type Db } from "./db";
import { ApiError, fromDatabase } from "./errors";
import { limit, networkOf } from "./limits";

export interface Input<P, Q, B> {
  request: NextRequest;
  network: string;
  params: P;
  query: Q;
  body: B;
}
export interface Shape<P, Q, B> {
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  /** The largest body in bytes, when 32 KB isn't enough. */
  most?: number;
}
export type Handler = (request: NextRequest, context: { params: Promise<Record<string, string | string[] | undefined>> }) => Promise<Response>;

const JSON_LIMIT = 32 * 1024;

export async function readBytes(request: NextRequest, most: number): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? 0) > most) throw new ApiError(413, "too_large");
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { await reader.cancel(); throw new ApiError(413, "too_large"); } // the header may lie
    parts.push(value);
  }
  return Buffer.concat(parts);
}

function check<T>(schema: z.ZodType<T> | undefined, value: unknown): T {
  const result = (schema ?? z.unknown() as unknown as z.ZodType<T>).safeParse(value);
  if (!result.success) {
    throw new ApiError(422, "not_valid", [...new Set(result.error.issues.map((i) => i.path.join(".") || "body"))]);
  }
  return result.data;
}

async function readJson(request: NextRequest, most = JSON_LIMIT): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new ApiError(415, "json_required");
  const bytes = await readBytes(request, most);
  try { return JSON.parse(bytes.toString("utf8")); } catch { throw new ApiError(400, "not_json"); }
}

function finish(response: Response, requestId: string, origin?: string): Response {
  const h = response.headers;
  h.set("X-Request-Id", requestId);
  h.set("Cache-Control", "no-store");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox");
  h.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Cross-Origin-Resource-Policy", "same-site");
  h.append("Vary", "Origin");
  if (origin) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Credentials", "true");
  }
  return response;
}

export function build<P, Q, B, C>(shape: Shape<P, Q, B>, open: (r: NextRequest, network: string, origin?: string) => Promise<C>,
  run: (input: Input<P, Q, B> & C) => Promise<unknown>): Handler {
  return async (request, context) => {
    await connection(); // never at build time
    const started = Date.now();
    const requestId = randomUUID();
    let origin: string | undefined;
    let user: number | undefined;
    let staff: number | undefined;
    let response: Response;
    try {
      origin = allowedOrigin(request);
      const network = networkOf(request);
      await limit("LIMIT_IP", network);
      checkAppVersion(request);
      const caller = await open(request, network, origin); // who is it? Before anything they sent is read
      user = (caller as { user?: User }).user?.id;
      staff = (caller as { staff?: { id: number } }).staff?.id;
      const input = {
        request, network,
        params: check(shape.params, await context.params),
        query: check(shape.query, Object.fromEntries(request.nextUrl.searchParams)),
        body: shape.body ? check(shape.body, await readJson(request, shape.most)) : (undefined as B),
      };
      const result = await run({ ...input, ...caller });
      response = result instanceof Response ? result : result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
    } catch (error) {
      const known = error instanceof ApiError ? error : fromDatabase(error);
      if (!known) {
        // Only where it broke. Messages and details of a database error can hold names and numbers.
        const e = error as { code?: string; name?: string; table?: string; stack?: string };
        const place = e.stack?.split("\n").filter((l) => l.trim().startsWith("at ")).slice(0, 4).map((l) => l.trim());
        console.error(JSON.stringify({ request_id: requestId, name: e.name, code: e.code, table: e.table, place }));
      }
      const { status, code, fields } = known ?? new ApiError(500, "server_error");
      response = Response.json({ error: { code, fields }, request_id: requestId }, { status });
    }
    const path = request.nextUrl.pathname.replace(/[^/]{20,}/g, ":code"); // links to passes are secrets
    console.log(JSON.stringify({ request_id: requestId, method: request.method, path, status: response.status, user, staff, ms: Date.now() - started }));
    return finish(response, requestId, origin);
  };
}

/**
 * For signed-in residents. This is the normal one: everything runs in one transaction as that person,
 * so the database refuses other people's rows even when a query forgets to.
 */
export function endpoint<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { user: User; db: Db }) => Promise<unknown>): Handler {
  return signedIn(shape, (input) => asUser(input.user.id, (db) => run({ ...input, db })));
}

/** For signed-in residents, when the work can't be one transaction (sending a code, files). */
export function signedIn<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { user: User }) => Promise<unknown>): Handler {
  return build(shape, async (request, _network, origin) => {
    const user = await whoIs(request, origin);
    await limit("LIMIT_USER", String(user.id));
    return { user };
  }, run);
}

/** Anybody may call this. tests/api.test.ts holds the complete list and fails when one is added. */
export function publicEndpoint<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { origin?: string }) => Promise<unknown>): Handler {
  return build(shape, async (_request, network, origin) => {
    await limit("LIMIT_PUBLIC", network);
    return { origin };
  }, run);
}

/** The question a browser asks before it calls from our website. Every route file exports it. */
export async function OPTIONS(request: NextRequest): Promise<Response> {
  await connection();
  try {
    const response = finish(new Response(null, { status: 204 }), randomUUID(), allowedOrigin(request));
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
    response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    response.headers.set("Access-Control-Max-Age", "600");
    return response;
  } catch {
    return finish(new Response(null, { status: 403 }), randomUUID());
  }
}
