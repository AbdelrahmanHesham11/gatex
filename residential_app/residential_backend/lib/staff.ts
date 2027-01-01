import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { build, once, saveAnswer, type Handler, type Input, type Shape } from "./api";
import { key } from "./config";
import { decrypt, encrypt, hmac, newToken, sha256 } from "./crypto";
import { asSignIn, asStaff, type Db } from "./db";
import { ApiError } from "./errors";
import { limit } from "./limits";
import { matches, sealPassword } from "./passwords";
import { base32, stepOf } from "./totp";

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
    let after: AfterSaving | undefined;
    const response = await asStaff(input.staff.id, (db) => once(db, input, async () => {
      const result = await run({ ...input, db });
      after = result instanceof AfterSaving ? result : undefined;
      return after ? after.meanwhile : result;
    }));
    if (!after) return response;
    const answer = Response.json(await after.work(), { status: response.status });
    await asStaff(input.staff.id, (db) => saveAnswer(db, input, answer));
    return answer;
  });
}

/** Work for after everything is saved, like an email. `meanwhile` is the answer for somebody who asks again before it is done. */
export class AfterSaving {
  constructor(public meanwhile: Response, public work: () => Promise<unknown>) {}
}

type Section = "approvals" | "units" | "maintenance" | "news" | "settings_team" | "facilities" | "gate";
export const log = (db: Db, staff: Staff, section: Section, action: string, about: string) =>
  db("INSERT INTO activity_log (compound_id, staff_id, section, action, about) VALUES ($1, $2, $3, $4, $5)", [staff.compound_id, staff.id, section, action, about.slice(0, 900)]);

/** This computer signed in as this employee before. It only means its own tries are counted apart, so strangers can't lock the employee out. */
const DEVICE = COOKIE + "-device", DEVICE_DAYS = 180;
const signDevice = (email: string, until: string, name: string) => hmac(key("PASSWORD_KEY"), ["known_device", email.toLowerCase(), until, name].join("|")).toString("hex");
function newDevice(email: string): string {
  const until = String(Math.floor(Date.now() / 1000) + DEVICE_DAYS * 86_400), name = randomBytes(16).toString("hex");
  return `${DEVICE}=${until}.${name}.${signDevice(email, until, name)}; Path=/; Max-Age=${DEVICE_DAYS * 86_400}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}
function knownDevice(request: NextRequest, email: string): string | null {
  const [, until, name, sign] = /^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(request.cookies.get(DEVICE)?.value ?? "") ?? [];
  if (!sign || Number(until) * 1000 < Date.now()) return null;
  return timingSafeEqual(Buffer.from(sign), Buffer.from(signDevice(email, until, name))) ? name : null;
}

interface Person { id: number; email: string; password_hash: string; totp_secret: Buffer | null }
/** Proof of a right password, for the 10 minutes until the code. `secret` = a new authenticator app that isn't saved yet. */
interface Ticket { id: number; email: string; password: string; until: number; secret?: string }
const ticketKey = () => hmac(key("PASSWORD_KEY"), "staff_ticket");
const digest = (hash: string) => sha256(hash).toString("base64url");

/** The password was right. Nobody is signed in yet: the code of their authenticator app comes next, or setting one up. */
function secondStep(p: Person) {
  const secret = p.totp_secret ? undefined : randomBytes(20);
  const ticket: Ticket = { id: p.id, email: p.email, password: digest(p.password_hash), until: Date.now() + 10 * 60_000, secret: secret?.toString("base64") };
  const sealed = encrypt(ticketKey(), Buffer.from(JSON.stringify(ticket))).toString("base64url");
  if (!secret) return { step: "code", ticket: sealed };
  const text = base32(secret);
  return { step: "set_up", ticket: sealed, secret: text, link: `otpauth://totp/${encodeURIComponent(`GateX:${p.email}`)}?secret=${text}&issuer=GateX` };
}

function openTicket(sealed: string): Ticket {
  const old = () => new ApiError(422, "sign_in_again");
  let ticket: Ticket;
  try { ticket = JSON.parse(decrypt(ticketKey(), Buffer.from(sealed, "base64url")).toString()); } catch { throw old(); }
  if (ticket.until < Date.now()) throw old();
  return ticket;
}

export async function staffSignIn(request: NextRequest, email: string, password: string, network: string) {
  const device = knownDevice(request, email);
  const [{ ok }] = await asSignIn((db) => db<{ ok: boolean }>("SELECT start_password_check($1, $2, $3) AS ok", [email, network, device])); // counted before looking
  if (!ok) throw new ApiError(429, "too_many_passwords");
  const wrong = () => new ApiError(422, "wrong_password", ["password"]); // the same for an unknown email
  const [staff] = await asSignIn((db) => db<Person>(
    `SELECT s.id, s.email, s.password_hash, s.totp_secret FROM staff s JOIN compounds c ON c.id = s.compound_id AND c.status <> 'stopped'
      WHERE lower(s.email) = lower($1) AND s.kind = 'office' AND s.status = 'active'`, [email]));
  const saved = staff?.password_hash?.startsWith("v1:") ? Buffer.from(staff.password_hash.slice(3), "base64") : null;
  if (!(await matches(password, saved))) throw wrong();
  await asSignIn((db) => db("SELECT clear_password_failures($1, $2, $3)", [email, network, device]));
  return secondStep(staff);
}

/** The last step: the code. Saves the authenticator app the first time. Always a new session token. */
export async function finishStaffSignIn(request: NextRequest, sealed: string, code: string, network: string): Promise<Response> {
  const ticket = openTicket(sealed), tries = `code:${ticket.id}`, device = knownDevice(request, ticket.email);
  const [{ ok }] = await asSignIn((db) => db<{ ok: boolean }>("SELECT start_password_check($1, $2, $3, 10) AS ok", [tries, network, device]));
  if (!ok) throw new ApiError(429, "too_many_codes");
  return asSignIn(async (db) => {
    // Locked, so a password changed, a reset or an access stopped meanwhile wins
    const [staff] = await db<Person & { totp_last_step: number | null }>(
      `SELECT s.id, s.email, s.password_hash, s.totp_secret, s.totp_last_step FROM staff s JOIN compounds c ON c.id = s.compound_id AND c.status <> 'stopped'
        WHERE s.id = $1 AND s.status = 'active' FOR UPDATE OF s`, [ticket.id]);
    if (!staff || digest(staff.password_hash) !== ticket.password || !staff.totp_secret !== !!ticket.secret) throw new ApiError(422, "sign_in_again");
    const secret = ticket.secret ? Buffer.from(ticket.secret, "base64") : decrypt(key("PASSWORD_KEY"), staff.totp_secret!);
    const step = stepOf(secret, code);
    if (step === undefined || step <= (staff.totp_last_step ?? 0)) throw new ApiError(422, "wrong_code", ["code"]); // each code works once
    await db("UPDATE staff SET totp_secret = $2, totp_last_step = $3, last_sign_in_at = now() WHERE id = $1", [staff.id, staff.totp_secret ?? encrypt(key("PASSWORD_KEY"), secret), step]);
    await db("SELECT clear_password_failures($1, $2, $3)", [tries, network, device]);
    const token = newToken();
    await db(`INSERT INTO web_sessions (token_hash, staff_id, expires_at) VALUES ($1, $2, now() + interval '${HOURS} hours')`, [sha256(token), staff.id]);
    const response = Response.json({ signed_in: true }, { headers: { "Set-Cookie": cookie(token, HOURS * 3600) } });
    response.headers.append("Set-Cookie", newDevice(staff.email));
    return response;
  });
}

/** Uses the link from the email once. Everybody who was signed in as this employee is signed out. The code is still needed. */
export async function chooseStaffPassword(token: string, password: string) {
  const hash = sha256(token), gone = () => new ApiError(422, "link_expired");
  const open = "SELECT staff_id FROM staff_links WHERE token_hash = $1 AND staff_id IS NOT NULL AND used_at IS NULL AND expires_at > now()";
  if (!(await asSignIn((db) => db(open, [hash]))).length) throw gone(); // before the slow part
  const sealed = "v1:" + (await sealPassword(password)).toString("base64");
  return asSignIn(async (db) => {
    const [link] = await db<{ staff_id: number }>("UPDATE staff_links SET used_at = now() WHERE token_hash = $1 AND staff_id IS NOT NULL AND used_at IS NULL AND expires_at > now() RETURNING staff_id", [hash]);
    if (!link) throw gone();
    const [changed] = await db<Person>("UPDATE staff SET password_hash = $2, status = 'active' WHERE id = $1 AND kind = 'office' AND status <> 'stopped' RETURNING id, email, password_hash, totp_secret", [link.staff_id, sealed]);
    if (!changed) throw gone();
    await db("UPDATE staff_links SET used_at = now() WHERE staff_id = $1 AND used_at IS NULL", [link.staff_id]);
    await db("DELETE FROM web_sessions WHERE staff_id = $1", [link.staff_id]);
    return secondStep(changed);
  });
}

/** Somebody who is signed in chooses another password. The old one is asked again, and every other computer is signed out. */
export async function changeStaffPassword(request: NextRequest, staff: Staff, current: string, next: string, network: string): Promise<void> {
  const [me] = await asSignIn((db) => db<Person>("SELECT id, email, password_hash FROM staff WHERE id = $1 AND status = 'active'", [staff.id]));
  const device = knownDevice(request, me.email), tries = `change:${staff.id}`;
  const [{ ok }] = await asSignIn((db) => db<{ ok: boolean }>("SELECT start_password_check($1, $2, $3, 10) AS ok", [tries, network, device]));
  if (!ok) throw new ApiError(429, "too_many_passwords");
  if (!(await matches(current, Buffer.from(me.password_hash.slice(3), "base64")))) throw new ApiError(422, "wrong_password", ["current"]);
  const sealed = "v1:" + (await sealPassword(next)).toString("base64");
  await asSignIn(async (db) => {
    // Only if it is still the password that was checked: a link used meanwhile wins
    if (!(await db("UPDATE staff SET password_hash = $2 WHERE id = $1 AND password_hash = $3 AND status = 'active' RETURNING id", [staff.id, sealed, me.password_hash])).length) throw new ApiError(422, "sign_in_again");
    await db("UPDATE staff_links SET used_at = now() WHERE staff_id = $1 AND used_at IS NULL", [staff.id]);
    await db("DELETE FROM web_sessions WHERE staff_id = $1 AND token_hash <> $2", [staff.id, staff.sessionHash]);
    await db("SELECT clear_password_failures($1, $2, $3)", [tries, network, device]);
  });
}

export async function staffSignOut(staff: Staff): Promise<Response> {
  await asSignIn((db) => db("DELETE FROM web_sessions WHERE token_hash = $1", [staff.sessionHash]));
  return new Response(null, { status: 204, headers: { "Set-Cookie": cookie("", 0) } });
}
