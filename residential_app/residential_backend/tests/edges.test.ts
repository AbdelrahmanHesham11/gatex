import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";
import { SignJWT } from "jose";
import pg from "pg";

// What goes wrong between two people, or between a phone and the server: answers that never arrive, the same thing sent
// twice, and rights that are taken away. In a compound of its own, so the other tests don't touch it.
const env = process.env as Record<string, string>;
const WEB = "https://gatex.test";
const db = new pg.Client(env.TEST_DB_URL);
const sql = async (text: string, values?: unknown[]) => (await db.query(text, values)).rows;
const one = async (text: string, values?: unknown[]) => Object.values((await sql(text, values))[0])[0] as any;
const sha = (v: string | Buffer) => createHash("sha256").update(v).digest();
const day = (n: number) => new Date(Date.now() + n * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffda0008010100003f00d2cf20ffd9", "hex");

let whatsappCode = "", mailWorks = true, mails = 0;
const read = (req: any) => new Promise<string>((r) => { let b = ""; req.on("data", (d: Buffer) => (b += d)).on("end", () => r(b)); });
const whatsapp = createServer(async (req, res) => { whatsappCode = JSON.parse(await read(req)).template.components[0].parameters[0].text; res.end("{}"); });
const resend = createServer(async (req, res) => { await read(req); if (mailWorks) mails++; res.writeHead(mailWorks ? 200 : 500).end("{}"); });

let network = 0;
interface Who { token?: string; cookie?: string }
async function call(method: string, path: string, who: Who, body?: unknown, key?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.7.${network >> 8}.${network++ & 255}` };
  if (who.token) headers.authorization = `Bearer ${who.token}`;
  if (who.cookie) { headers.cookie = who.cookie; headers.origin = WEB; }
  if (key) headers["idempotency-key"] = key;
  if (body !== undefined && !Buffer.isBuffer(body)) headers["content-type"] = "application/json";
  const r = await fetch(env.API_URL + "/v1" + path, { method, headers, body: Buffer.isBuffer(body) ? new Uint8Array(body as Uint8Array) : body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, json: text && r.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined, error: text.includes('"error"') ? JSON.parse(text).error.code : undefined };
}
/** The same request twice, as when the first answer never arrived. Both must look the same. */
async function twice(method: string, path: string, who: Who, body?: unknown) {
  const key = randomUUID(), first = await call(method, path, who, body, key), second = await call(method, path, who, body, key);
  assert.ok(first.status < 300, `${path}: ${JSON.stringify(first.json)}`);
  assert.deepEqual(second, first, path);
  return first.json;
}
const ok = async (method: string, path: string, who: Who, body?: unknown) => {
  const r = await call(method, path, who, body);
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
};

let C: number, unit: number, home: number, pool: number, fee: number, manager: Who, managerId: number, owner: Who, wife: Who, driver: Who, driverId: number, ownerId: number;
let numbers = 0;
async function phone(userId: number): Promise<Who & { refresh: string }> {
  const refresh = randomBytes(32).toString("base64url");
  const device = await one("INSERT INTO app_devices (user_id, refresh_hash, expires_at) VALUES ($1, $2, now() + interval '9 days') RETURNING id::int", [userId, sha(refresh)]);
  const token = await new SignJWT({ device }).setProtectedHeader({ alg: "HS256", typ: "at+jwt" }).setSubject(String(userId)).setAudience("gatex-resident").setIssuer("gatex").setIssuedAt().setExpirationTime("30m").sign(Buffer.from(env.JWT_KEY, "hex"));
  return { token, refresh };
}
const user = () => one("INSERT INTO users (mobile, mobile_proven) VALUES ($1, true) RETURNING id::int", [`+2011777000${10 + numbers++}`]) as Promise<number>;
const mobileOf = (id: number) => one("SELECT mobile FROM users WHERE id = $1", [id]) as Promise<string>;
async function member(id: number, name: string, relationship: string) {
  await sql(`INSERT INTO unit_members (compound_id, unit_id, user_id, residency_id, role, status, full_name, contract_mobile, relationship, can_create_passes)
    VALUES ($1, $2, $3, $4, 'household', 'active', $5, $6, $7, true)`, [C, unit, id, home, name, await mobileOf(id), relationship]);
}
const newCodes = async () => { await sql("DELETE FROM otp_codes"); await sql("DELETE FROM otp_daily_usage"); };
const count = (table: string, where = "true", values: unknown[] = []) => one(`SELECT count(*)::int FROM ${table} WHERE ${where}`, values) as Promise<number>;

before(async () => {
  await db.connect();
  await new Promise<void>((r) => whatsapp.listen(Number(env.WHATSAPP_PORT), "127.0.0.1", r));
  await new Promise<void>((r) => resend.listen(Number(env.RESEND_PORT), "127.0.0.1", r));
  C = await one("INSERT INTO compounds (name, status) VALUES ('Edge', 'live') RETURNING id::int");
  const area = await one("INSERT INTO areas (compound_id, name) VALUES ($1, 'A') RETURNING id", [C]);
  const type = await one("INSERT INTO unit_types (compound_id, name, daily_pass_limit, monthly_fee) VALUES ($1, 'Flat', 10, 2000) RETURNING id", [C]);
  unit = await one("INSERT INTO units (compound_id, area_id, unit_type_id, number) VALUES ($1, $2, $3, 'E1') RETURNING id::int", [C, area, type]);
  managerId = await one("INSERT INTO staff (compound_id, kind, full_name, email, role_id, status, password_hash) VALUES ($1, 'office', 'Mona', 'edge@gatex.test', 1, 'active', 'h') RETURNING id::int", [C]);
  const session = randomBytes(32).toString("base64url");
  await sql("INSERT INTO web_sessions (token_hash, staff_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [sha(session), managerId]);
  manager = { cookie: `__Host-gatex-dash=${session}` };
  const [o, w, d] = [await user(), await user(), await user()];
  [ownerId, driverId] = [o, d];
  await sql("SELECT add_owner($1, $2, 'Hany', $3, $4)", [unit, o, await mobileOf(o), managerId]);
  home = await one("SELECT residency_id::int FROM unit_members WHERE user_id = $1", [o]);
  await member(w, "Salma", "family"); await member(d, "Driver", "driver");
  [owner, wife, driver] = [await phone(o), await phone(w), await phone(d)];
  await sql("SELECT create_monthly_fees($1, date_trunc('month', now())::date)", [C]);
  fee = await one("SELECT id::int FROM service_fees WHERE unit_id = $1", [unit]);
  pool = await one(`INSERT INTO facilities (compound_id, name_en, name_ar, mode, capacity, max_per_booking, max_per_unit_day, hours) SELECT $1, name_en, name_ar, mode, capacity, max_per_booking, 9, hours FROM facilities WHERE id = 1 RETURNING id::int`, [C]);
});
after(async () => { whatsapp.close(); resend.close(); await db.end(); });

describe("an answer that never arrives", () => {
  test("a payment is recorded once", async () => {
    const paid = await twice("POST", `/dash/fees/${fee}/payments`, manager, { amount: "500" });
    assert.ok(paid.receipt_no);
    assert.equal(await one("SELECT sum(amount)::int FROM payments WHERE service_fee_id = $1", [fee]), 500);
    await ok("POST", `/dash/fees/${fee}/payments`, manager, { amount: "500" }); // really paid again: another request
    assert.equal(await one("SELECT sum(amount)::int FROM payments WHERE service_fee_id = $1", [fee]), 1000);
    await twice("POST", `/dash/payments/${paid.id}/undo`, manager);
  });
  test("two at the same moment also count once", async () => {
    const key = randomUUID(), send = () => call("POST", `/dash/fees/${fee}/payments`, manager, { amount: "100" }, key);
    const all = await Promise.all([send(), send(), send(), send()]);
    for (const r of all) assert.deepEqual(r, all[0]);
    assert.equal(all[0].status, 201);
    assert.equal(await count("payments", "service_fee_id = $1 AND amount = 100", [fee]), 1);
  });
  test("a guest pass is made once and takes one place of the day", async () => {
    const pass = await twice("POST", "/passes", owner, { unit_id: unit, guest_name: "Sara", visit_date: day(3) });
    assert.equal(await count("guest_passes", "unit_id = $1 AND visit_date = $2", [unit, day(3)]), 1);
    assert.equal(await one("SELECT used FROM pass_day_counts WHERE unit_id = $1 AND day = $2", [unit, day(3)]), 1);
    await twice("POST", `/passes/${pass.id}/cancel`, owner);
  });
  test("repairs, posts, bookings, files, household and the rest", async () => {
    await twice("POST", "/maintenance", owner, { unit_id: unit, category: "plumbing", description: "The kitchen tap leaks" });
    await twice("POST", "/posts", owner, { unit_id: unit, language: "en", title: "Lost cat", body: "Grey, very shy" });
    const b = await twice("POST", "/bookings", owner, { unit_id: unit, facility_id: pool, day: day(2), start_time: "09:00", people: 1 });
    await twice("POST", `/bookings/${b.id}/cancel`, owner);
    await twice("POST", "/files", owner, JPEG);
    const m = await twice("POST", `/units/${unit}/members`, owner, { full_name: "Nour", mobile: "+201199999901", relationship: "family", can_create_passes: false });
    await twice("DELETE", `/members/${m.id}`, owner);
    const p = await twice("POST", "/profile-changes", owner, { field: "name", unit_id: unit, value: "Hany Adel" });
    await twice("POST", `/dash/profile-changes/${p.id}/decide`, manager, { approve: true });
    assert.deepEqual([await count("maintenance_requests", "unit_id = $1", [unit]), await count("posts", "compound_id = $1", [C]), await count("files", "uploaded_by_user_id = $1", [ownerId])], [1, 1, 1]);
  });
  test("a code that was already used up isn't needed again", async () => {
    await newCodes();
    await ok("POST", "/me/code", owner, { use: "contact_number", mobile: "+201199999902" });
    const p = await twice("POST", "/profile-changes", owner, { field: "mobile", unit_id: unit, value: "+201199999902", code: whatsappCode });
    await ok("POST", `/profile-changes/${p.id}/cancel`, owner);
    await newCodes();
    await ok("POST", "/me/code", owner, { use: "new_sign_in_number", mobile: "+201199999903" });
    assert.ok((await twice("POST", "/me/sign-in-number", owner, { method: "new_code", new_mobile: "+201199999903", code: whatsappCode })).proof);
  });
  test("an employee is added once, and gets one email", async () => {
    const before = mails, add = { kind: "office", full_name: "Karim", email: "karim@gatex.test", role_id: 5 };
    assert.equal((await twice("POST", "/dash/team", manager, add)).emailed, true);
    assert.equal(mails, before + 1);
    mailWorks = false;
    try { assert.equal((await twice("POST", "/dash/team", manager, { ...add, email: "karim2@gatex.test" })).emailed, false); } finally { mailWorks = true; }
  });
  test("a request that failed can be sent again, and a key belongs to one person and one request", async () => {
    const key = randomUUID(), pay = (amount: string, who = manager) => call("POST", `/dash/fees/${fee}/payments`, who, { amount }, key);
    assert.equal((await pay("999999")).error, "more_than_remaining");
    assert.equal((await pay("50")).status, 201);
    assert.equal((await pay("60")).error, "key_used_before");
    const mine = { unit_id: unit, guest_name: "Laila", visit_date: day(4) }, shared = randomUUID();
    const [a, b] = [await call("POST", "/passes", owner, mine, shared), await call("POST", "/passes", wife, mine, shared)];
    assert.deepEqual([a.status, b.status], [201, 201]);
    assert.notEqual(a.json.id, b.json.id);
    assert.equal((await call("POST", "/passes", owner, mine, "not-a-key")).status, 422);
  });
  test("answers are forgotten after a day, and with the account", async () => {
    assert.ok(await count("saved_answers") > 0);
    const gone = await user(), theirs = await phone(gone);
    await twice("POST", "/notifications/read", theirs, {});
    assert.equal(await count("saved_answers", "who = 'user' AND person = $1", [gone]), 1);
    await sql("SELECT delete_account($1)", [gone]);
    assert.equal(await count("saved_answers", "who = 'user' AND person = $1", [gone]), 0);
    await sql("UPDATE saved_answers SET created_at = now() - interval '25 hours'");
    await sql("SELECT run_hourly_jobs()");
    assert.equal(await count("saved_answers"), 0);
  });
});

describe("who may do what", () => {
  test("a driver sees, changes and cancels only his own bookings", async () => {
    const book = (who: Who, hour: string) => ok("POST", "/bookings", who, { unit_id: unit, facility_id: pool, day: day(3), start_time: hour, people: 1 });
    const family = await book(wife, "10:00"), own = await book(driver, "11:00");
    const seen = async (who: Who) => (await ok("GET", `/bookings?unit_id=${unit}`, who)).bookings.map((b: any) => b.id);
    assert.deepEqual(await seen(driver), [own.id]);
    assert.equal((await call("PATCH", `/bookings/${family.id}`, driver, { people: 2 })).status, 404);
    assert.equal((await call("POST", `/bookings/${family.id}/cancel`, driver)).status, 404);
    assert.ok((await seen(owner)).includes(own.id) && (await seen(owner)).includes(family.id));
    await ok("POST", `/bookings/${family.id}/cancel`, owner);
    await ok("POST", `/bookings/${own.id}/cancel`, driver);
  });
  test("taking the permission away also stops the passes that person made", async () => {
    const his = await ok("POST", "/passes", driver, { unit_id: unit, guest_name: "Cousin", visit_date: day(5) });
    const hers = await ok("POST", "/passes", wife, { unit_id: unit, guest_name: "Friend", visit_date: day(5) });
    const id = await one("SELECT id::int FROM unit_members WHERE user_id = $1", [driverId]);
    const r = await ok("POST", `/members/${id}/changes`, owner, { kind: "pass_access", can_create_passes: false });
    await ok("POST", `/dash/household-requests/${r.id}/decide`, manager, { approve: true });
    const status = (pass: number) => one("SELECT status FROM guest_passes WHERE id = $1", [pass]);
    assert.deepEqual([await status(his.id), await status(hers.id)], ["cancelled", "active"]);
    assert.equal(await one("SELECT accepted FROM scan_guest_pass((SELECT share_code FROM guest_passes WHERE id = $1), (SELECT add FROM (SELECT min(id) AS add FROM gates) g))", [his.id]), false);
  });
  test("a stranger who copied the phone's token and renews it twice is found when the phone comes back", async () => {
    const mine = await phone(ownerId), renew = async (refresh_token: string) => (await call("POST", "/auth/refresh", {}, { refresh_token })).json;
    let stolen = await renew(mine.refresh);
    for (let i = 0; i < 5; i++) { assert.equal((await call("GET", "/me", { token: stolen.access_token })).status, 200); stolen = await renew(stolen.refresh_token); }
    await call("GET", "/me", { token: stolen.access_token });
    assert.ok((await renew(mine.refresh)).error); // seconds later it may be an old request that came late: only refused
    assert.equal((await call("GET", "/me", { token: stolen.access_token })).status, 200);
    await sql("UPDATE app_devices SET last_used_at = now() - interval '11 minutes' WHERE refresh_hash = $1", [sha(stolen.refresh_token)]);
    assert.ok((await renew(mine.refresh)).error);
    assert.equal((await call("GET", "/me", { token: stolen.access_token })).status, 401); // the stranger is out too
  });
});

describe("nobody is left guessing", () => {
  test("a lost number can't be replaced by one that already has an account", async () => {
    const other = await mobileOf(driverId), file = (await call("POST", "/files", owner, JPEG)).json.id;
    await newCodes();
    await ok("POST", "/me/code", owner, { use: "new_sign_in_number", mobile: other });
    assert.equal((await call("POST", "/me/sign-in-number", owner, { method: "id_check", new_mobile: other, code: whatsappCode, id_file_id: file })).error, "number_has_account");
    // taken during the two days of waiting: the change stops, and they are told
    const taken = await user();
    const change = await one(`INSERT INTO login_changes (user_id, old_mobile, new_mobile, method, new_verified_at, id_file_id, checked_compound_id, checked_by, apply_after)
      VALUES ($1, $2, $3, 'id_check', now(), $4, $5, $6, now()) RETURNING id::int`, [ownerId, await mobileOf(ownerId), await mobileOf(taken), file, C, managerId]);
    await sql("SELECT run_hourly_jobs()");
    assert.equal(await one("SELECT status FROM login_changes WHERE id = $1", [change]), "stopped");
    assert.equal(await count("notifications", "user_id = $1 AND title = 'Your sign-in number wasn''t changed'", [ownerId]), 1);
  });
  test("asking for a document and taking the activity log are written down", async () => {
    const asker = await user();
    const r = await one("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name) VALUES ($1, $2, 'E1', 'owner', 'Tarek') RETURNING id::int", [C, asker]);
    await ok("POST", `/dash/access-requests/${r}/ask-document`, manager, { document: "id_card_front" });
    await call("GET", `/dash/activity/export?from=${day(-1)}&to=${day(0)}&lang=en`, manager);
    const lines = (await sql("SELECT action, about FROM activity_log WHERE compound_id = $1", [C])).map((l) => `${l.action}: ${l.about}`);
    assert.ok(lines.includes("Asked for a document: Tarek, E1"), lines.join("\n"));
    assert.ok(lines.some((l) => l.startsWith("Exported the activity log: ")), lines.join("\n"));
  });
  test("management hears about a rental that is over while the tenant still has access", async () => {
    await sql("SELECT start_rental($1, 'Ziad', '+201199999905', current_date + 5, $2)", [unit, managerId]);
    await sql("UPDATE residencies SET contract_ends_on = current_date - 1 WHERE unit_id = $1 AND kind = 'tenant'", [unit]);
    for (let i = 0; i < 2; i++) await sql("SELECT run_hourly_jobs()");
    assert.equal(await count("staff_notifications", "staff_id = $1 AND title LIKE 'The rental of E1 is over%'", [managerId]), 1);
  });
  test("the question to the other owners opens the sale", async () => {
    const second = await user();
    await sql("SELECT add_owner($1, $2, 'Dina', $3, $4)", [unit, second, await mobileOf(second), managerId]);
    const contract = (await call("POST", "/files", owner, JPEG)).json.id;
    const t = await twice("POST", "/transfers", owner, { unit_id: unit, buyer_name: "Buyer", buyer_mobile: "+201199999906", contract_file_id: contract });
    assert.equal(await one("SELECT link FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [second]), `/transfers/${t.id}`);
    await twice("POST", `/transfers/${t.id}/answer`, await phone(second), { accepted: false });
    assert.equal(await one("SELECT link FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [ownerId]), `/transfers/${t.id}`);
  });
});
