import { randomUUID } from "node:crypto";
import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { checkAppVersion } from "./app-version";
import { allowedOrigin, whoIs, type User } from "./auth";
import { sha256 } from "./crypto";
import { asUser, type Db } from "./db";
import { ApiError, fromDatabase } from "./errors";
import { limit, networkOf } from "./limits";

export interface Input<P, Q, B> {
  request: NextRequest;
  network: string;
  params: P;
  query: Q;
  body: B;
  /** Sent with a change, so that sending it again after a lost answer doesn't do it twice. */
  again?: { key: string; request: Buffer };
}
export interface Shape<P, Q, B> {
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  /** The largest body in bytes, when 32 KB isn't enough. */
  most?: number;
  /** Only for public routes: false when what they send can't be guessed, so sharing a network never stops anyone. LIMIT_IP still counts. */
  limited?: false;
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

const toResponse = (result: unknown) => (result instanceof Response ? result : result === undefined ? new Response(null, { status: 204 }) : Response.json(result));

function againOf(request: NextRequest, body: unknown): Input<unknown, unknown, unknown>["again"] {
  const key = request.headers.get("idempotency-key");
  if (key === null || request.method === "GET") return undefined;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) throw new ApiError(422, "not_valid", ["Idempotency-Key"]);
  // A file isn't read yet, so there its size stands for it
  const sent = body === undefined ? request.headers.get("content-length") : JSON.stringify(body);
  return { key, request: sha256([request.method, request.nextUrl.pathname, request.nextUrl.search, sent].join("\n")) };
}

type Again = { again?: Input<unknown, unknown, unknown>["again"] };
/** What was answered to this same request before. Undefined = it is new. */
export async function earlier(db: Db, { again }: Again): Promise<Response | undefined> {
  if (!again) return undefined;
  const [row] = await db<{ status: number | null; body: unknown }>("SELECT status, body FROM earlier_answer($1, $2)", [again.key, again.request]);
  return row && (row.body === null ? new Response(null, { status: row.status ?? 204 }) : Response.json(row.body, { status: row.status ?? 200 }));
}

export async function saveAnswer(db: Db, { again }: Again, response: Response): Promise<void> {
  if (again) await db("SELECT save_answer($1, $2::smallint, $3::jsonb)", [again.key, response.status, (await response.clone().text()) || null]);
}

/** Does the work once. Its answer is saved in the same transaction, so there is never one without the other. */
export async function once(db: Db, input: Again, work: () => Promise<unknown>): Promise<Response> {
  if (input.again) {
    const [{ mine }] = await db<{ mine: boolean }>("SELECT claim_answer($1, $2) AS mine", [input.again.key, input.again.request]);
    if (!mine) return (await earlier(db, input))!;
  }
  const response = toResponse(await work());
  await saveAnswer(db, input, response);
  return response;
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
      const read = {
        request, network,
        params: check(shape.params, await context.params),
        query: check(shape.query, Object.fromEntries(request.nextUrl.searchParams)),
        body: shape.body ? check(shape.body, await readJson(request, shape.most)) : (undefined as B),
      };
      response = toResponse(await run({ ...read, again: againOf(request, read.body), ...caller }));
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
  return resident(shape, (input) => asUser(input.user.id, (db) => once(db, input, () => run({ ...input, db }))));
}

/**
 * For signed-in residents, when the work can't be one transaction (sending a code, files). The last step goes through
 * `last`: it runs as that person and saves the answer with it, for when this same request comes again.
 */
export function signedIn<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { user: User; last: (work: (db: Db) => Promise<unknown>) => Promise<Response> }) => Promise<unknown>): Handler {
  return resident(shape, async (input) => {
    const before = input.again && (await asUser(input.user.id, (db) => earlier(db, input)));
    return before ?? run({ ...input, last: (work) => asUser(input.user.id, (db) => once(db, input, () => work(db))) });
  });
}

function resident<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { user: User }) => Promise<unknown>): Handler {
  return build(shape, async (request, _network, origin) => {
    const user = await whoIs(request, origin);
    await limit("LIMIT_USER", String(user.id));
    return { user };
  }, run);
}

/** Anybody may call this. tests/api.test.ts holds the complete list and fails when one is added. */
export function publicEndpoint<P, Q, B>(shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { origin?: string }) => Promise<unknown>): Handler {
  return build(shape, async (_request, network, origin) => {
    if (shape.limited !== false) await limit("LIMIT_PUBLIC", network);
    return { origin };
  }, run);
}

/** The question a browser asks before it calls from our website. Every route file exports it. */
export async function OPTIONS(request: NextRequest): Promise<Response> {
  await connection();
  try {
    const response = finish(new Response(null, { status: 204 }), randomUUID(), allowedOrigin(request));
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
    response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
    response.headers.set("Access-Control-Max-Age", "600");
    return response;
  } catch {
    return finish(new Response(null, { status: 403 }), randomUUID());
  }
}
