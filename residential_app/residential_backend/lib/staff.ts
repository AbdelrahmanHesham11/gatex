import type { NextRequest } from "next/server";
import { build, type Handler, type Input, type Shape } from "./api";
import { newToken, sha256 } from "./crypto";
import { asSignIn, asStaff, type Db } from "./db";
import { ApiError } from "./errors";
import { limit } from "./limits";
import { matches, sealPassword } from "./passwords";

export interface Staff { id: number; compound_id: number; sessionHash: Buffer }
/** The pages of the dashboard, as in dash_page in the database. */
export type Page = "access_requests" | "profile_changes" | "household" | "units" | "maintenance" | "facilities" | "news" | "settings" | "team" | "fees" | "add_facilities" | "add_employees"
  | "analytics" | "gate_entries" | "guest_passes" | "activity_log";

const secure = process.env.NODE_ENV === "production";
const COOKIE = secure ? "__Host-gatex-dash" : "gatex-dash";
const HOURS = 12;
const cookie = (value: string, seconds: number) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;

/** Employees use a browser only: a cookie its scripts can't read, and no tokens. */
async function whoIsStaff(request: NextRequest, origin: string | undefined): Promise<Staff> {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) throw new ApiError(401, "sign_in_required");
  if (request.method !== "GET" && request.method !== "HEAD" && !origin) throw new ApiError(403, "origin_not_allowed");
  const sessionHash = sha256(token);
  const [staff] = await asSignIn((db) => db<Omit<Staff, "sessionHash">>(
    `SELECT s.id, s.compound_id FROM web_sessions w JOIN staff s ON s.id = w.staff_id AND s.status = 'active' JOIN compounds c ON c.id = s.compound_id AND c.status <> 'stopped'
      WHERE w.token_hash = $1 AND w.expires_at > now()`, [sessionHash]));
  if (!staff) throw new ApiError(401, "sign_in_required");
  return { ...staff, sessionHash };
}

/** Refuses unless this employee has the page. `level` 1 = view, 2 = manage. */
export async function need(db: Db, staff: Staff, page: Page, level: number): Promise<void> {
  const rows = await db("SELECT 1 FROM staff_permissions WHERE staff_id = $1 AND page = $2 AND level >= $3", [staff.id, page, level]);
  if (!rows.length) throw new ApiError(403, "not_allowed");
}

/**
 * For the dashboard. `page` says which permission it needs; null = every employee of the compound.
 * Everything runs in one transaction as that employee, so other compounds' rows don't exist for it.
 */
export function dash<P, Q, B>(page: Page | null, level: number, shape: Shape<P, Q, B>, run: (input: Input<P, Q, B> & { staff: Staff; db: Db }) => Promise<unknown>): Handler {
  return build(shape, async (request, _network, origin) => {
    const staff = await whoIsStaff(request, origin);
    await limit("LIMIT_STAFF", String(staff.id));
    if (page) await asStaff(staff.id, (db) => need(db, staff, page, level)); // before their input is read
    return { staff };
  }, async (input) => {
    const result = await asStaff(input.staff.id, (db) => run({ ...input, db }));
    return typeof result === "function" ? result() : result; // a function = work for after everything is saved, like an email
  });
}

type Section = "approvals" | "units" | "maintenance" | "news" | "settings_team" | "facilities" | "gate";
export const log = (db: Db, staff: Staff, section: Section, action: string, about: string) =>
  db("INSERT INTO activity_log (compound_id, staff_id, section, action, about) VALUES ($1, $2, $3, $4, $5)", [staff.compound_id, staff.id, section, action, about.slice(0, 900)]);

/** Always a new token. */
async function startStaffSession(db: Db, staffId: number): Promise<Response> {
  const token = newToken();
  await db(`INSERT INTO web_sessions (token_hash, staff_id, expires_at) VALUES ($1, $2, now() + interval '${HOURS} hours')`, [sha256(token), staffId]);
  await db("UPDATE staff SET last_sign_in_at = now() WHERE id = $1", [staffId]);
  return Response.json({ signed_in: true }, { headers: { "Set-Cookie": cookie(token, HOURS * 3600) } });
}

//comment: Employees who can see ID cards sign in with only a password, add a second step. 50 wrong tries also lock any employee out ~AbdoHe
export async function staffSignIn(email: string, password: string, network: string): Promise<Response> {
  const [{ ok }] = await asSignIn((db) => db<{ ok: boolean }>("SELECT start_password_check($1, $2) AS ok", [email, network])); // counted before looking
  if (!ok) throw new ApiError(429, "too_many_passwords");
  const wrong = () => new ApiError(422, "wrong_password", ["password"]); // the same for an unknown email
  const [staff] = await asSignIn((db) => db<{ id: number; password_hash: string | null }>(
    "SELECT id, password_hash FROM staff WHERE lower(email) = lower($1) AND kind = 'office' AND status = 'active'", [email]));
  const saved = staff?.password_hash?.startsWith("v1:") ? Buffer.from(staff.password_hash.slice(3), "base64") : null;
  if (!(await matches(password, saved))) throw wrong();
  return asSignIn(async (db) => {
    // Locked, so a password changed or an access stopped meanwhile wins
    const same = await db("SELECT 1 FROM staff s JOIN compounds c ON c.id = s.compound_id WHERE s.id = $1 AND s.password_hash = $2 AND s.status = 'active' AND c.status <> 'stopped' FOR UPDATE OF s", [staff.id, staff.password_hash]);
    if (!same.length) throw wrong();
    await db("SELECT clear_password_failures($1, $2)", [email, network]);
    return startStaffSession(db, staff.id);
  });
}

/** Uses the link from the email once. Everybody who was signed in as this employee is signed out. */
export async function chooseStaffPassword(token: string, password: string): Promise<Response> {
  const hash = sha256(token), gone = () => new ApiError(422, "link_expired");
  const open = "SELECT staff_id FROM staff_links WHERE token_hash = $1 AND staff_id IS NOT NULL AND used_at IS NULL AND expires_at > now()";
  if (!(await asSignIn((db) => db(open, [hash]))).length) throw gone(); // before the slow part
  const sealed = "v1:" + (await sealPassword(password)).toString("base64");
  return asSignIn(async (db) => {
    const [link] = await db<{ staff_id: number }>("UPDATE staff_links SET used_at = now() WHERE token_hash = $1 AND staff_id IS NOT NULL AND used_at IS NULL AND expires_at > now() RETURNING staff_id", [hash]);
    if (!link) throw gone();
    const changed = await db("UPDATE staff SET password_hash = $2, status = 'active' WHERE id = $1 AND kind = 'office' AND status <> 'stopped' RETURNING id", [link.staff_id, sealed]);
    if (!changed.length) throw gone();
    await db("UPDATE staff_links SET used_at = now() WHERE staff_id = $1 AND used_at IS NULL", [link.staff_id]);
    await db("DELETE FROM web_sessions WHERE staff_id = $1", [link.staff_id]);
    return startStaffSession(db, link.staff_id);
  });
}

export async function staffSignOut(staff: Staff): Promise<Response> {
  await asSignIn((db) => db("DELETE FROM web_sessions WHERE token_hash = $1", [staff.sessionHash]));
  return new Response(null, { status: 204, headers: { "Set-Cookie": cookie("", 0) } });
}
