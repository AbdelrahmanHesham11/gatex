import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { codeAt } from "../lib/totp.ts";

const env = process.env as Record<string, string>;
const WEB = "https://gatex.test", PASSWORD = "Copper-door 58";
const db = new pg.Client(env.TEST_DB_URL);
const sql = async (text: string, values?: unknown[]) => (await db.query(text, values)).rows;
const mails: { to: string; text: string }[] = [];
let mailWorks = true;
const resend = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    if (!mailWorks) { res.writeHead(500).end(); return; }
    const m = JSON.parse(body);
    mails.push({ to: m.to[0], text: m.text });
    res.end("{}");
  });
});
let network = 0;
async function call(method: string, path: string, cookie?: string, body?: unknown, origin: string | null = WEB) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.9.${network >> 8}.${network++ & 255}` };
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  if (Buffer.isBuffer(body)) return done(await fetch(env.API_URL + "/v1/dash" + path, { method, headers, body: new Uint8Array(body as Uint8Array) }));
  if (body !== undefined) headers["content-type"] = "application/json";
  return done(await fetch(env.API_URL + "/v1/dash" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
}
async function done(r: Response) {
  const text = Buffer.from(await r.arrayBuffer());
  let json: any;
  try { json = JSON.parse(text.toString()); } catch { /* a file or nothing */ }
  return { status: r.status, json, cookie: r.headers.get("set-cookie")?.split(";")[0], device: r.headers.getSetCookie()[1]?.split(";")[0], setCookie: r.headers.get("set-cookie") };
}
const ok = async (method: string, path: string, cookie: string, body?: unknown) => {
  const r = await call(method, path, cookie, body);
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
};
const refused = async (code: string, method: string, path: string, cookie: string, body?: unknown) => {
  const r = await call(method, path, cookie, body);
  assert.equal(r.json?.error?.code, code, `${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
};
const link = (to: string) => mails.findLast((m) => m.to === to)!.text.match(/#([\w-]{43})/)![1];
const forgot = async (email: string) => { const r = await call("POST", "/auth/forgot", undefined, { email }); assert.equal(r.status, 200, JSON.stringify(r.json)); await new Promise((r) => setTimeout(r, 300)); };
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const bytesOf = (text: string) => Buffer.from([...text].map((l) => LETTERS.indexOf(l).toString(2).padStart(5, "0")).join("").match(/.{8}/g)!.map((b) => parseInt(b, 2)));
const step = () => Math.floor(Date.now() / 30_000);
const apps: Record<string, Buffer> = {}; // everybody's authenticator app
/** The code after a right password. */
async function code(email: string, next: any, device?: string) {
  if (next.step === "set_up") apps[email] = bytesOf(next.secret);
  await sql("UPDATE staff SET totp_last_step = 0 WHERE lower(email) = lower($1) AND totp_last_step IS NOT NULL", [email]); // no waiting 30 seconds
  return call("POST", "/auth/code", device, { ticket: next.ticket, code: codeAt(apps[email], step()) });
}
const password = (email: string, device?: string, word = PASSWORD) => call("POST", "/auth/sign-in", device, { email, password: word });
async function enter(email: string) {
  await sql("DELETE FROM staff_links");
  await forgot(email);
  const r = await call("POST", "/auth/password", undefined, { token: link(email), password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const done = await code(email, r.json);
  assert.equal(done.status, 200, JSON.stringify(done.json));
  return done.cookie!;
}
const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffda0008010100003f00d2cf20ffd9", "hex");
const today = async (plus = 0) => String((await sql("SELECT ((now() AT TIME ZONE 'Africa/Cairo')::date + $1::int)::text AS d", [plus]))[0].d);
let a: string, b: string, view: string; // managers of A and B, and somebody who only looks

before(async () => {
  await db.connect();
  await new Promise<void>((r) => resend.listen(Number(env.RESEND_PORT), "127.0.0.1", r));
  await sql("UPDATE staff SET email = replace(email, '@x.y', '@gatex.test') WHERE email LIKE '%@x.y'");
  a = await enter("ma@gatex.test"); b = await enter("mb@gatex.test"); view = await enter("va@gatex.test");
});
after(async () => { resend.close(); await db.end(); });

describe("employees sign in", () => {
  test("with a password, in a cookie scripts can't read", async () => {
    const first = await password("MA@gatex.test");
    assert.deepEqual([first.status, first.json.step, first.setCookie], [200, "code", null]); // the password alone opens nothing
    const r = await code("ma@gatex.test", first.json);
    assert.equal(r.status, 200);
    assert.match(r.setCookie!, /^__Host-gatex-dash=.*HttpOnly; SameSite=Strict; Secure$/);
    const [{ password_hash }] = await sql("SELECT password_hash FROM staff WHERE id = 1");
    assert.ok(password_hash.startsWith("v1:") && !password_hash.includes(PASSWORD));
    assert.equal((await ok("GET", "/me", r.cookie!)).compound.name, "A");
    await ok("POST", "/auth/sign-out", r.cookie!);
    assert.equal((await call("GET", "/me", r.cookie)).status, 401);
  });
  test("a wrong password and an unknown email get the same answer", async () => {
    const [x, y] = await Promise.all(["ma@gatex.test", "nobody@gatex.test"].map((email) => call("POST", "/auth/sign-in", undefined, { email, password: "wrong" })));
    assert.deepEqual([x.status, x.json.error.code], [422, "wrong_password"]);
    assert.deepEqual([y.status, y.json.error.code], [422, "wrong_password"]);
  });
  test("a link works once, and only one is sent in 5 minutes", async () => {
    await sql("DELETE FROM staff_links");
    const before = mails.length;
    await Promise.all([1, 2, 3].map(() => call("POST", "/auth/forgot", undefined, { email: "va@gatex.test" })));
    await forgot("nobody@gatex.test");
    assert.equal(mails.length, before + 1);
    const token = link("va@gatex.test");
    assert.equal((await call("POST", "/auth/password", undefined, { token, password: "12345678" })).json.error.code, "password_too_easy");
    const both = await Promise.all([1, 2].map(() => call("POST", "/auth/password", undefined, { token, password: PASSWORD })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 422]);
    assert.equal((await call("GET", "/me", view)).status, 401); // the older session ended
    const right = both.find((r) => r.status === 200)!;
    assert.deepEqual([right.json.step, right.setCookie], ["code", null]); // the email alone doesn't get past the code
    view = (await code("va@gatex.test", right.json)).cookie!;
  });
  test("the code: right, once, soon, and after this password only", async () => {
    const send = (ticket: string, code: string) => call("POST", "/auth/code", undefined, { ticket, code });
    const why = async (ticket: string, code: string) => (await send(ticket, code)).json?.error?.code;
    await sql("DELETE FROM password_failures");
    const { ticket } = (await password("mb@gatex.test")).json, app = apps["mb@gatex.test"];
    await sql("UPDATE staff SET totp_last_step = 0 WHERE id = 2");
    const now = step(), good = codeAt(app, now);
    assert.equal(await why(ticket, codeAt(app, now - 5)), "wrong_code"); // an old one
    assert.equal(await why(ticket, codeAt(apps["ma@gatex.test"], now)), "wrong_code"); // of somebody else
    assert.equal(await why("A".repeat(200), good), "sign_in_again");
    assert.equal(await why(ticket.slice(0, -2) + (ticket.endsWith("AA") ? "BB" : "AA"), good), "sign_in_again");
    const both = await Promise.all([send(ticket, good), send(ticket, good)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 422]); // once, also at the same moment
    const [{ totp_secret }] = await sql("SELECT totp_secret FROM staff WHERE id = 2");
    assert.ok(!totp_secret.includes(app)); // encrypted
    // A new password ends a ticket made with the old one
    await sql("UPDATE staff SET password_hash = password_hash || ' ', totp_last_step = 0 WHERE id = 2");
    assert.equal(await why(ticket, codeAt(app, step())), "sign_in_again");
    await sql("UPDATE staff SET password_hash = rtrim(password_hash) WHERE id = 2");
    // Guessing codes stops, even from many places
    await sql("DELETE FROM password_failures");
    const guesses = await Promise.all(Array.from({ length: 30 }, () => why(ticket, codeAt(app, now - 9))));
    assert.deepEqual([guesses.filter((g) => g === "wrong_code").length, guesses.filter((g) => g === "too_many_codes").length], [10, 20]);
    await sql("DELETE FROM password_failures");
  });
  test("strangers' wrong passwords don't lock out a computer the employee used before", async () => {
    await sql("DELETE FROM password_failures");
    const { device } = await code("mb@gatex.test", (await password("mb@gatex.test")).json);
    assert.match(device!, /^__Host-gatex-dash-device=/);
    await sql("INSERT INTO password_failures VALUES ('mb@gatex.test', 50, now()), ('ma@gatex.test', 50, now())");
    assert.equal((await password("mb@gatex.test")).json.error.code, "too_many_passwords"); // a new computer
    const known = await password("mb@gatex.test", device);
    assert.equal(known.json.step, "code"); // the code is still needed
    assert.equal((await code("mb@gatex.test", known.json, device)).status, 200);
    assert.equal((await password("ma@gatex.test", device)).json.error.code, "too_many_passwords"); // it is only for that employee
    assert.equal((await password("mb@gatex.test", device!.slice(0, -1) + (device!.endsWith("0") ? "1" : "0"))).json.error.code, "too_many_passwords"); // made up
    for (let i = 0; i < 5; i++) assert.equal((await password("mb@gatex.test", device, "wrong")).status, 422);
    assert.equal((await password("mb@gatex.test", device, "wrong")).json.error.code, "too_many_passwords"); // and it can't guess either
    await sql("DELETE FROM password_failures");
  });
  test("another website can't use the cookie", async () => {
    assert.equal((await call("PATCH", "/me", a, { theme: "dark" }, null)).status, 403);
    assert.equal((await call("PATCH", "/me", a, { theme: "dark" }, "https://evil.test")).status, 403);
  });
});

const routes = (readdirSync("app/v1/dash", { recursive: true }) as string[]).filter((f) => f.endsWith("route.ts")).flatMap((file) =>
  [...readFileSync(`app/v1/dash/${file}`, "utf8").matchAll(/export const (GET|POST|PUT|PATCH|DELETE) = dash\((null|"\w+"), (\d)/g)]
    .map((m) => ({ method: m[1], path: "/" + file.replace(/\/?route\.ts$/, "").replace("[id]", "1"), page: m[2], level: Number(m[3]) })));

describe("who may do what", () => {
  test("viewing gives no changes, and every change needs a permission", async () => {
    assert.ok(routes.length > 30, String(routes.length));
    for (const r of routes) {
      if (r.page === "null") { assert.match(`${r.method} ${r.path}`, /^(GET|PATCH) \/me$|^POST \/auth\/sign-out$|^POST \/me\/password$|^GET \/me\/activity$|^GET \/overview$|^POST \/files$|^GET \/files\/1$|^(GET|PATCH) \/notifications$/); continue; }
      if (r.method !== "GET") assert.equal(r.level, 2, r.path);
      if (r.method !== "GET") await refused("not_allowed", r.method, r.path, view, {});
    }
  });
  test("somebody without permissions opens nothing", async () => {
    await sql("INSERT INTO staff (compound_id, kind, full_name, email, status, password_hash) VALUES (1, 'office', 'Nothing', 'no@gatex.test', 'active', 'h')");
    const none = await enter("no@gatex.test");
    for (const r of routes.filter((x) => x.page !== "null")) await refused("not_allowed", r.method, r.path, none, r.method === "GET" ? undefined : {});
    const me = await ok("GET", "/me", none);
    assert.deepEqual([me.can, me.waiting, await ok("GET", "/overview", none)], [{}, {}, {}]);
  });
  test("another compound's rows don't exist", async () => {
    const [{ id }] = await sql("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name) VALUES (1, 5, 'A2', 'owner', 'Hidden') RETURNING id::int");
    for (const [path, body] of [[`/access-requests/${id}/decide`, { approve: true, unit_id: 1 }], ["/fees/1/payments", { amount: "1" }], ["/facilities/1/hours", { open: true, day: await today(1), start_time: "10:00" }]] as const) {
      const r = await call("POST", path, b, body);
      assert.ok([403, 404, 409].includes(r.status), `${path} ${r.status}`);
    }
    assert.equal((await call("GET", `/access-requests/${id}`, b)).status, 404);
    assert.equal((await call("GET", "/fees/1", b)).status, 404);
    assert.equal((await call("PATCH", "/team/3", b, { change: "access", on: false })).status, 404);
    assert.ok(!(await ok("GET", "/team", b)).people.some((p: any) => p.email === "ma@gatex.test"));
    await sql("DELETE FROM access_requests WHERE id = $1", [id]);
  });
});

describe("hostile addresses", () => {
  test("are refused", async () => {
    await sql("INSERT INTO staff (compound_id, kind, full_name, email, status, password_hash, role_id) VALUES (1, 'office', 'Second', 'second@gatex.test', 'active', 'h', 1)");
    const second = await enter("second@gatex.test"); // their own, so the limit per person isn't used up for the others
    for (const r of routes.filter((x) => x.path.includes("/1"))) for (const v of ["1 OR 1=1", "'", "-1", "1e3", "99999999999999999999"]) {
      const { status } = await call(r.method, r.path.replace("/1", "/" + encodeURIComponent(v)), second, r.method === "GET" ? undefined : {});
      assert.ok([400, 403, 404, 422].includes(status), `${r.method} ${r.path} ${v}: ${status}`);
    }
  });
});

describe("the work", () => {
  test("access: ask for a document, approve, and the person is in", async () => {
    const [{ id: user }] = await sql("INSERT INTO users (mobile) VALUES ('+201000000301') RETURNING id::int");
    const [{ id }] = await sql("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name) VALUES (1, $1, 'z9', 'owner', 'Hany Nabil') RETURNING id::int", [user]);
    assert.ok((await ok("GET", "/access-requests", a)).requests.some((r: any) => r.id === id));
    await ok("POST", `/access-requests/${id}/ask-document`, a, { document: "id_card_front", note: "Please send it" });
    const lists = await ok("GET", "/me", a);
    const unit = await ok("POST", "/units", a, { number: "Z9", area_id: lists.areas[0].id, unit_type_id: lists.unit_types[0].id });
    const full = await ok("GET", `/access-requests/${id}`, a);
    assert.deepEqual([full.mobile, full.unit.id, full.status], ["+201000000301", unit.id, "document_needed"]);
    await refused("reason_needed", "POST", `/access-requests/${id}/decide`, a, { approve: false, reason: "profile.mismatch" });
    const twice = await Promise.all([1, 2].map(() => call("POST", `/access-requests/${id}/decide`, a, { approve: true, unit_id: unit.id })));
    assert.deepEqual(twice.map((r) => r.status).sort(), [204, 409]);
    assert.deepEqual(await sql("SELECT role::text, status::text, full_name FROM unit_members WHERE user_id = $1", [user]), [{ role: "owner", status: "active", full_name: "Hany Nabil" }]);
    assert.deepEqual((await ok("GET", `/access-requests/${id}`, a)).history.map((h: any) => h.event), ["sent", "document_asked", "approved"]);
  });
  test("access: a tenant with an unproven number still gets their own account", async () => {
    const [{ id: user }] = await sql("INSERT INTO users (mobile, mobile_proven) VALUES ('+201000000302', false) RETURNING id::int");
    const [{ id }] = await sql("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name, rental_ends_on) VALUES (1, $1, 'Z9', 'tenant', 'Tia', current_date + 90) RETURNING id::int", [user]);
    const { unit } = await ok("GET", `/access-requests/${id}`, a);
    await ok("POST", `/access-requests/${id}/decide`, a, { approve: true, unit_id: unit.id });
    assert.equal((await sql("SELECT 1 FROM unit_members WHERE user_id = $1 AND role = 'tenant' AND status = 'active'", [user])).length, 1);
  });
  test("profile and household changes are really made", async () => {
    await sql("DELETE FROM profile_changes"); await sql("DELETE FROM household_requests WHERE member_id = 4");
    const [{ id: p }] = await sql("INSERT INTO profile_changes (compound_id, user_id, unit_id, field, old_value, new_value) VALUES (1, 1, 1, 'name', 'Omar', 'Omar A.') RETURNING id::int");
    await ok("POST", `/profile-changes/${p}/decide`, a, { approve: true });
    assert.equal((await sql("SELECT full_name FROM unit_members WHERE id = 1"))[0].full_name, "Omar A.");
    await refused("already_decided", "POST", `/profile-changes/${p}/decide`, a, { approve: false, reason: "profile.mismatch" });
    const [{ id: h }] = await sql("INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_can_create_passes) VALUES (1, 4, 'pass_access', 1, false) RETURNING id::int");
    await ok("POST", `/household-requests/${h}/decide`, a, { approve: true });
    assert.equal((await sql("SELECT can_create_passes FROM unit_members WHERE id = 4"))[0].can_create_passes, false);
    // a new member who already uses the app is connected at once; a refused one never gets in
    const add = async (mobile: string) => {
      const [{ id }] = await sql("INSERT INTO unit_members (compound_id, unit_id, residency_id, role, relationship, status, full_name, contract_mobile, added_by_user_id) VALUES (1, 1, 1, 'household', 'family', 'waiting', 'New', $1, 1) RETURNING id::int", [mobile]);
      const [r] = await sql("INSERT INTO household_requests (compound_id, member_id, kind, requested_by) VALUES (1, $1, 'new_member', 1) RETURNING id::int", [id]);
      return { member: id, request: r.id };
    };
    const [{ id: user }] = await sql("INSERT INTO users (mobile) VALUES ('+201000000303') RETURNING id::int");
    const yes = await add("+201000000303"), no = await add("+201000000304");
    await ok("POST", `/household-requests/${yes.request}/decide`, a, { approve: true });
    await ok("POST", `/household-requests/${no.request}/decide`, a, { approve: false, reason: "household.unconfirmed", note: "Call us" });
    assert.deepEqual(await sql("SELECT status::text, user_id::int FROM unit_members WHERE id = ANY ($1) ORDER BY id", [[yes.member, no.member]]), [{ status: "active", user_id: user }, { status: "rejected", user_id: null }]);
    for (const q of ["access-requests", "profile-changes", "household-requests", "transfers"]) for (const tab of ["waiting", "document_needed", "approved", "rejected"]) await ok("GET", `/${q}?tab=${tab}`, a);
    await ok("GET", "/login-changes", a);
  });
  test("overview", async () => {
    await ok("POST", "/team", a, { kind: "technician", full_name: "Not signed in yet", mobile: "+201000000499", skills: [] });
    const o = await ok("GET", "/overview", a);
    assert.ok(o.technicians.some((x: any) => x.full_name === "Not signed in yet"));
    assert.ok(o.jobs.open >= 0 && Array.isArray(o.bookings) && Number(o.fees.billed) > 0);
    // the list has everything the menu counts, also somebody who lost their number
    const { waiting } = await ok("GET", "/me", a);
    assert.equal(o.waiting.length, waiting.access_requests + waiting.profile_changes + waiting.household);
    assert.deepEqual(o.waiting.filter((w: any) => w.kind === "number").map((w: any) => w.unit), ["A1"]);
    const few = await ok("GET", "/overview", view);
    assert.ok(few.entries && !JSON.stringify((await ok("GET", "/overview", b)).waiting).includes("A1"));
  });
  test("requests: found by name, apartment and link, with how many are waiting", async () => {
    const all = await ok("GET", "/access-requests?tab=approved", a), one = all.requests[0];
    assert.ok(one.decided_at && all.counts.waiting >= 0);
    for (const q of [one.full_name.slice(0, 4).toLowerCase(), one.mobile, one.unit_number]) assert.ok((await ok("GET", `/access-requests?tab=approved&q=${encodeURIComponent(q)}`, a)).requests.some((r: any) => r.id === one.id), q);
    assert.equal((await ok("GET", "/access-requests?tab=approved&q=%25", a)).requests.length, 0); // a % is only a letter
    assert.deepEqual((await ok("GET", `/access-requests?id=${one.id}`, a)).requests.map((r: any) => r.id), [one.id]);
    assert.equal((await ok("GET", `/access-requests?id=${one.id}`, b)).requests.length, 0);
    for (const path of ["transfers", "profile-changes", "household-requests"]) assert.ok((await ok("GET", `/${path}?q=zzz`, a)).counts, path);
  });
  test("fees: pay a part, never too much, and undo", async () => {
    const [fee] = await sql("SELECT id::int, to_char(month, 'YYYY-MM') AS month, amount::text FROM service_fees WHERE id = 1");
    const list = await ok("GET", `/fees?month=${fee.month}`, a);
    assert.ok(list.fees.length && list.totals.bills);
    const before = (await ok("GET", "/fees/1", a)).remaining;
    const p = await ok("POST", "/fees/1/payments", a, { amount: "100.50" });
    assert.equal(Number((await ok("GET", "/fees/1", a)).remaining), Number(before) - 100.5);
    await refused("more_than_remaining", "POST", "/fees/1/payments", a, { amount: fee.amount + "" === before ? before : "99999" });
    for (const amount of ["-5", "0", "1.234", "1e3", 5]) assert.equal((await call("POST", "/fees/1/payments", a, { amount })).status, 422);
    await ok("POST", `/payments/${p.id}/undo`, a);
    await refused("already_decided", "POST", `/payments/${p.id}/undo`, a);
    assert.equal((await ok("GET", "/fees/1", a)).remaining, before);
    const { unit_types } = await ok("GET", "/me", a);
    await ok("PATCH", `/unit-types/${unit_types[0].id}`, a, { monthly_fee: "2100" });
    assert.equal((await call("PATCH", "/unit-types/2", a, { monthly_fee: "1" })).status, 404); // B's
  });
  test("posts: draft, publish in both languages, and neighbours' posts", async () => {
    const file = await ok("POST", "/files", a, JPEG);
    const post = { kind: "announcement", save: "draft", title_en: "Water off", title_ar: null, body_en: null, body_ar: null, photo_file_id: file.id, area_id: null, event_at: null, publish_at: null, send_notification: true };
    const { id } = await ok("POST", "/posts", a, post);
    assert.equal((await call("PUT", `/posts/${id}`, a, { ...post, save: "publish" })).status, 422); // no Arabic
    assert.equal((await call("GET", `/files/${file.id}`, view)).status, 200); // View only can open news
    assert.equal((await call("GET", `/files/${file.id}`, b)).status, 404);
    assert.equal((await call("POST", "/posts", b, { ...post, title_ar: "x" })).status, 403); // A's photo
    const full = { ...post, save: "publish", title_ar: "قطع المياه", body_en: "From 10", body_ar: "من 10" };
    await ok("PUT", `/posts/${id}`, a, full);
    assert.ok((await sql("SELECT 1 FROM notifications WHERE link = $1", [`/posts/${id}`])).length);
    await ok("PUT", `/posts/${id}`, a, { ...full, body_en: "From 11" });
    assert.equal((await ok("GET", "/posts?tab=published", a)).posts.find((p: any) => p.id === id).body_en, "From 11");
    await ok("POST", `/posts/${id}/decide`, a, { action: "hide" });
    const [{ id: n }] = await sql("INSERT INTO posts (compound_id, kind, status, title_en, body_en, author_user_id) VALUES (1, 'neighbour', 'waiting', 'Lost cat', 'Grey', 1) RETURNING id::int");
    assert.equal((await ok("GET", "/posts?tab=waiting", a)).posts.find((p: any) => p.id === n).unit, "A1");
    await ok("POST", `/posts/${n}/decide`, a, { action: "publish" });
    assert.deepEqual([(await ok("GET", "/posts?kind=neighbour&q=cat", a)).posts.map((p: any) => p.id), (await ok("GET", `/posts?id=${n}`, a)).posts.length, (await ok("GET", `/posts?id=${n}`, b)).posts.length, (await ok("GET", "/posts?kind=event&q=cat", a)).posts.length], [[n], 1, 0, 0]);
    await refused("already_decided", "POST", `/posts/${n}/decide`, a, { action: "reject", reason: "post.duplicate" });
    const soon = new Date(Date.now() + 864e5).toISOString();
    await refused("reason_needed", "POST", `/posts/${n}/decide`, a, { action: "hide", reason: "pass.security" });
    await ok("POST", `/posts/${n}/decide`, a, { action: "hide", reason: "post.private_details", note: "It shows a phone number" });
    assert.deepEqual(await sql("SELECT status::text, reason_code, note FROM posts WHERE id = $1", [n]), [{ status: "hidden", reason_code: "post.private_details", note: "It shows a phone number" }]);
    await ok("POST", "/posts", a, { ...full, kind: "event", save: "schedule", event_at: soon, publish_at: soon });
    assert.equal((await ok("GET", "/posts?tab=scheduled", a)).posts.length, 1);
  });
  test("facilities: managers add them, others can't; closing an hour cancels its bookings", async () => {
    const gym = { name_en: "Gym", name_ar: "جيم", mode: "shared", capacity: 10, max_per_booking: 2, max_per_unit_day: null, book_days_ahead: 6, session_minutes: 60, hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, ["10:00", "11:00"]])), photo_file_id: null, is_on: true };
    await refused("not_allowed", "POST", "/facilities", view, gym);
    const { id } = await ok("POST", "/facilities", a, gym);
    assert.equal((await call("PUT", `/facilities/${id}`, a, { ...gym, max_per_booking: 11 })).status, 422);
    await ok("PUT", `/facilities/${id}`, a, { ...gym, capacity: 12 });
    const day = await today(2);
    await sql("INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time) VALUES (1, $1, 1, 1, $2, '10:00')", [id, day]);
    assert.equal((await ok("GET", `/facilities/${id}/day?day=${day}`, a)).hours[0].bookings[0].unit, "A1");
    assert.equal((await ok("POST", `/facilities/${id}/hours`, a, { open: false, day, start_time: "10:00", reason: "booking.repairs" })).cancelled, 1);
    await ok("POST", `/facilities/${id}/hours`, a, { open: true, day, start_time: "10:00" });
    const [h] = (await ok("GET", `/facilities/${id}/day?day=${day}`, a)).hours;
    assert.deepEqual([h.closed, h.bookings], [false, null]);
    assert.equal((await ok("GET", "/facilities", a)).facilities.find((f: any) => f.id === id).capacity, 12);
  });
  test("bookings: the whole day on one plan, one booking opened, and cancelled once with a reason", async () => {
    const day = await today(1), [{ id }] = await sql("INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time, people) VALUES (1, 1, 1, 1, $1, '15:00', 3) RETURNING id::int", [day]);
    const hour = (hours: any[]) => hours.find((h) => h.facility_id === 1 && h.start_time.startsWith("15:00"));
    const { hours } = await ok("GET", `/facilities/day?day=${day}`, a);
    assert.deepEqual([hour(hours).used, hour(hours).bookings[0].id], [3, id]);
    assert.ok((await ok("GET", `/facilities/day?day=${day}`, b)).hours.every((h: any) => h.facility_id === 2 && !h.bookings));
    const full = await ok("GET", `/bookings/${id}`, a);
    assert.deepEqual([full.unit, full.people, full.can_cancel, full.others.some((o: any) => o.id === id)], ["A1", 3, true, false]);
    assert.equal((await call("GET", `/bookings/${id}`, b)).status, 404);
    assert.equal((await call("POST", `/bookings/${id}/cancel`, b, { reason: "booking.repairs" })).status, 404);
    for (const reason of ["pass.security", "booking.moved_out"]) await refused("reason_needed", "POST", `/bookings/${id}/cancel`, a, { reason });
    const both = await Promise.all([1, 2].map(() => call("POST", `/bookings/${id}/cancel`, a, { reason: "booking.repairs", note: "The pump broke" })));
    assert.deepEqual(both.map((r) => r.status).sort(), [204, 409]);
    assert.equal(hour((await ok("GET", `/facilities/day?day=${day}`, a)).hours).used, 0); // the place is free again
    assert.ok((await sql("SELECT 1 FROM notifications WHERE user_id = 1 AND link = $1", [`/bookings/${id}`])).length);
    const [{ id: old }] = await sql("SELECT max(id)::int AS id FROM bookings WHERE status = 'cancelled'");
    await refused("booking_is_final", "POST", `/bookings/${old}/cancel`, a, { reason: "booking.repairs" });
  });
  test("one apartment: everything that happened there, but only what this employee may open", async () => {
    const all = await ok("GET", "/apartments/1/activity", a);
    assert.deepEqual(Object.keys(all).sort(), ["bookings", "changes", "entries", "household", "maintenance", "passes", "requests"]);
    assert.ok(all.bookings.n >= 1 && all.passes.rows.length <= 5 && !JSON.stringify(all).includes("share_code"));
    const other = await ok("GET", "/apartments/1/activity", b);
    assert.ok(Object.values(other).every((p: any) => p.n === 0 && !p.rows.length)); // A's apartment, seen from B
  });
  test("facilities: session lengths and hours of each weekday", async () => {
    const day = await today(3), next = await today(4), dow = (d: string) => String(new Date(d + "T12:00:00Z").getUTCDay());
    const padel = { name_en: "Padel", name_ar: "بادل", mode: "whole", capacity: 4, max_per_booking: 4, max_per_unit_day: null, book_days_ahead: 6, session_minutes: 60, hours: { [dow(day)]: ["10:00", "11:00", "13:00"], [dow(next)]: ["18:30"] }, photo_file_id: null, is_on: true };
    for (const wrong of [{ hours: {} }, { hours: { 7: ["10:00"] } }, { hours: { 1: [] } }, { hours: { 1: ["10:00", "10:30"] } }, { hours: { 1: ["11:00", "10:00"] } }, { hours: { 1: ["23:30"] } }, { session_minutes: 0 }, { session_minutes: 120 }])
      assert.equal((await call("POST", "/facilities", a, { ...padel, ...wrong })).status, 422, JSON.stringify(wrong));
    const { id } = await ok("POST", "/facilities", a, padel);
    const book = (unit: number, d: string, time: string) => sql("INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time) VALUES (1, $1, $2, $2, $3, $4) RETURNING id::int, minutes", [id, unit, d, time]);
    await assert.rejects(book(1, next, "10:00"), /slot_is_closed/);
    await book(1, next, "18:30");
    const [old] = await book(1, day, "11:00");
    // longer sessions from now on: the old booking (11:00 to 12:00) stays and keeps its place
    await ok("PUT", `/facilities/${id}`, a, { ...padel, session_minutes: 90, hours: { [dow(day)]: ["10:00", "11:30", "13:00"] } });
    await assert.rejects(book(2, day, "10:00"), /not_enough_places/);
    await assert.rejects(book(2, day, "11:30"), /not_enough_places/);
    assert.equal((await book(2, day, "13:00"))[0].minutes, 90);
    const hours = (await ok("GET", `/facilities/${id}/day?day=${day}`, a)).hours.map((h: any) => [h.start_time.slice(0, 5), h.minutes, h.bookings?.length ?? 0, h.taken_beside > 0]);
    assert.deepEqual(hours, [["10:00", 90, 0, true], ["11:00", 60, 1, true], ["11:30", 90, 0, true], ["13:00", 90, 1, false]].map((x) => (x[0] === "11:00" ? [...x.slice(0, 3), false] : x)));
    await sql("UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [old.id]);
    await book(2, day, "10:00");
    // a closed session keeps blocking what it covers, whatever the hours are later
    await ok("POST", `/facilities/${id}/hours`, a, { open: false, day, start_time: "11:30", reason: "booking.repairs" });
    await ok("PUT", `/facilities/${id}`, a, { ...padel, hours: { [dow(day)]: ["12:00"] } });
    await assert.rejects(book(1, day, "12:00"), /slot_is_closed/);
    await ok("POST", `/facilities/${id}/hours`, a, { open: true, day, start_time: "11:30" });
    await book(1, day, "12:00");
  });
  test("team and maintenance", async () => {
    const add = (body: object) => ok("POST", "/team", a, body);
    const tech = await add({ kind: "technician", full_name: "Hassan Ali", mobile: "+201000000401", skills: ["plumbing"] });
    assert.equal((await call("POST", "/team", a, { kind: "guard", full_name: "Mostafa", mobile: "+201000000402", gate_id: 1 })).status, 422); // there are no guards
    const [{ id: job }] = await sql("INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, description) VALUES (1, 1, 1, 'plumbing', 'The tap leaks') RETURNING id::int");
    await refused("choose_a_technician", "PATCH", `/maintenance/${job}`, a, { action: "close" });
    assert.equal((await ok("GET", `/maintenance/${job}`, a)).technicians[0].id, tech.id);
    for (const step of [{ action: "assign", technician_id: tech.id }, { action: "start" }, { action: "close" }]) await ok("PATCH", `/maintenance/${job}`, a, step);
    await refused("request_is_closed", "PATCH", `/maintenance/${job}`, a, { action: "start" });
    assert.deepEqual((await ok("GET", `/maintenance/${job}`, a)).history.map((h: any) => h.event), ["sent", "assigned", "in_progress", "closed"]);

    // technician and status in one step; work never goes backwards, and one search finds it
    const [{ id: two, no }] = await sql("INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, title, description) VALUES (1, 1, 1, 'plumbing', 'Cold shower', 'No hot water at all') RETURNING id::int, request_no::int AS no");
    const save = (technician_id: number | null, status: string) => ({ action: "save", technician_id, status });
    await refused("choose_a_technician", "PATCH", `/maintenance/${two}`, a, save(null, "in_progress"));
    await refused("not_a_technician", "PATCH", `/maintenance/${two}`, a, save(1, "in_progress"));
    await ok("PATCH", `/maintenance/${two}`, a, save(tech.id, "in_progress"));
    await ok("PATCH", `/maintenance/${two}`, a, save(tech.id, "received"));
    assert.deepEqual(await sql("SELECT status::text, technician_id::int FROM maintenance_requests WHERE id = $1", [two]), [{ status: "in_progress", technician_id: tech.id }]);
    for (const q of [`R-${no}`, "omar", "hassan"]) assert.ok((await ok("GET", `/maintenance?q=${q}`, a)).jobs.some((r: any) => r.id === two), q);
    assert.ok((await ok("GET", "/maintenance", a)).counts.in_progress >= 1);
    await ok("PATCH", `/maintenance/${two}`, a, save(tech.id, "closed"));

    mailWorks = false;
    const office = await add({ kind: "office", full_name: "Nour", email: "nour@gatex.test", role_id: 5 });
    mailWorks = true;
    assert.equal(office.emailed, false);
    assert.equal((await ok("POST", `/team/${office.id}/invite`, a)).emailed, true);
    const nour = (await code("nour@gatex.test", (await call("POST", "/auth/password", undefined, { token: link("nour@gatex.test"), password: PASSWORD })).json)).cookie!;
    assert.equal((await ok("GET", "/me", nour)).can.fees, undefined);
    await ok("PATCH", `/team/${office.id}`, a, { change: "permissions", can: { team: 2, fees: 1, add_employees: 2 } });
    assert.deepEqual((await ok("GET", "/me", nour)).can, { team: 2, fees: 1, add_employees: 2 });
    await refused("stronger_than_you", "PATCH", "/team/1", nour, { change: "access", on: false });
    await refused("stronger_than_you", "PATCH", "/team/1", nour, { change: "role", role_id: 5 });
    await refused("role_is_stronger_than_yours", "POST", "/team", nour, { kind: "office", full_name: "Friend", email: "f@gatex.test", role_id: 1 });
    await refused("not_yourself", "PATCH", "/team/1", a, { change: "access", on: false });
    await ok("PATCH", `/team/${office.id}`, a, { change: "access", on: false });
    assert.equal((await call("GET", "/me", nour)).status, 401);
    assert.equal((await call("POST", "/auth/sign-in", undefined, { email: "nour@gatex.test", password: PASSWORD })).status, 422);
  });
  test("a manager resets the codes of somebody who lost their phone", async () => {
    const lost = await enter("va@gatex.test");
    assert.equal((await ok("GET", "/team", a)).people.find((p: any) => p.id === 3).second_step, true);
    await refused("not_yourself", "PATCH", "/team/1", a, { change: "second_step" });
    assert.equal((await call("PATCH", "/team/3", b, { change: "second_step" })).status, 404); // another compound
    assert.equal((await call("PATCH", "/team/1", lost, { change: "second_step" })).status, 403);
    await ok("PATCH", "/team/3", a, { change: "second_step" });
    assert.equal((await call("GET", "/me", lost)).status, 401);
    const next = (await password("va@gatex.test")).json;
    assert.equal(next.step, "set_up");
    assert.match(next.link, /^otpauth:\/\/totp\/GateX%3Ava%40gatex\.test\?secret=[A-Z2-7]{32}&issuer=GateX$/);
    view = (await code("va@gatex.test", next)).cookie!;
    assert.equal((await call("POST", "/auth/code", undefined, { ticket: next.ticket, code: codeAt(apps["va@gatex.test"], step()) })).json.error.code, "sign_in_again"); // the setup works once
    assert.equal((await ok("GET", "/activity?section=settings_team&q=ViewA", a)).lines[0].action, "Reset the sign-in codes");
  });
  test("ID cards open only for employees who review them", async () => {
    const [{ id: file }] = await sql("INSERT INTO files (storage_key, content_type, size_bytes, uploaded_by_user_id) VALUES ('dash-test', 'image/jpeg', 1, 5) RETURNING id::int");
    const [{ id }] = await sql("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name) VALUES (1, 5, 'A2', 'owner', 'Eve') RETURNING id::int").catch(() => sql("SELECT id::int FROM access_requests WHERE user_id = 5 LIMIT 1"));
    await sql("INSERT INTO access_request_documents (request_id, file_id, kind) VALUES ($1, $2, 'id_card_front')", [id, file]);
    assert.equal((await ok("GET", `/access-requests/${id}`, a)).documents[0].file_id, file);
    const [{ id: role }] = await sql("SELECT id::int FROM roles WHERE name_en = 'Maintenance'");
    await sql("INSERT INTO staff (compound_id, kind, full_name, email, status, password_hash, role_id) VALUES (1, 'office', 'Fixer', 'fix@gatex.test', 'active', 'h', $1)", [role]);
    const query = async (cookie: string) => (await call("GET", `/files/${file}`, cookie)).json?.error?.code;
    assert.equal(await query(await enter("fix@gatex.test")), "not_found");
    assert.equal((await sql("SELECT count(*)::int AS n FROM activity_log WHERE staff_id = 1"))[0].n > 10, true);
  });
  test("opening a contract or an ID card is written in the log, with who and whose", async () => {
    // Real files, given to the residents they belong to
    const fileOf = async (user: number) => {
      const { id } = await ok("POST", "/files", a, JPEG);
      await sql("UPDATE files SET uploaded_by_staff_id = NULL, uploaded_by_user_id = $2 WHERE id = $1", [id, user]);
      return id as number;
    };
    const opened = () => sql("SELECT staff_id::int, action, about FROM activity_log WHERE action LIKE 'Opened a%' AND action <> 'Opened an hour' ORDER BY id");
    const start = (await opened()).length;
    const last = async () => (await opened()).slice(start);
    const idCard = await fileOf(5), contract = await fileOf(5), sale = await fileOf(1), buyer = await fileOf(1), lost = await fileOf(1), photo = (await ok("POST", "/files", a, JPEG)).id;
    const [request] = await sql("SELECT id::int, full_name || ', ' || unit_number AS about FROM access_requests WHERE user_id = 5 AND compound_id = 1 AND status IN ('waiting', 'document_needed') LIMIT 1");
    await sql("INSERT INTO access_request_documents (request_id, file_id, kind) VALUES ($1, $2, 'id_card_back'), ($1, $3, 'rental_contract')", [request.id, idCard, contract]);
    await sql("UPDATE ownership_transfers SET status = 'cancelled' WHERE unit_id = 1 AND status = 'waiting'");
    await sql("INSERT INTO ownership_transfers (compound_id, unit_id, requested_by, buyer_name, buyer_mobile, contract_file_id, buyer_id_file_id) VALUES (1, 1, 1, 'Salma', '+201000000055', $1, $2)", [sale, buyer]);
    await sql("UPDATE login_changes SET status = 'stopped', finished_at = now() WHERE user_id = 1 AND status = 'open'");
    await sql("INSERT INTO login_changes (user_id, old_mobile, new_mobile, method, new_verified_at, id_file_id) VALUES (1, '+201000000001', '+201099999998', 'id_check', now(), $1)", [lost]);

    for (const file of [idCard, contract, sale, buyer, lost, photo]) assert.equal((await call("GET", `/files/${file}`, a)).status, 200);
    const lines = await last();
    assert.deepEqual(lines.map((l) => l.action), ["Opened an ID card", "Opened a contract", "Opened a contract", "Opened an ID card", "Opened an ID card"]); // nothing for the photo
    assert.ok(lines.every((l) => l.staff_id === 1));
    assert.equal(lines[0].about, request.about);
    assert.match(lines[2].about, /^Salma, /);
    assert.match(lines[4].about, /^Omar A\., A1/);
    assert.equal((await ok("GET", "/activity?section=approvals&q=salma", a)).lines[0].action, "Opened an ID card");

    await call("GET", `/files/${idCard}`, a); // each time counts
    assert.equal((await last()).length, 6);
    assert.equal((await call("GET", `/files/${idCard}`, b)).status, 404); // refused, so nobody saw it
    assert.equal((await last()).length, 6);

    // No line, no file
    await sql("CREATE FUNCTION no_log() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''broken''; END'");
    await sql("CREATE TRIGGER no_log BEFORE INSERT ON activity_log FOR EACH ROW EXECUTE FUNCTION no_log()");
    try { assert.equal((await call("GET", `/files/${idCard}`, a)).json.error.code, "broken"); } finally { await sql("DROP TRIGGER no_log ON activity_log"); await sql("DROP FUNCTION no_log()"); }
    await sql("DELETE FROM login_changes WHERE id_file_id = $1", [lost]);
    await sql("UPDATE ownership_transfers SET status = 'cancelled' WHERE contract_file_id = $1", [sale]);
  });

  test("apartments: a rental from start to end, and people", async () => {
    const { areas, unit_types } = await ok("GET", "/me", a);
    const { id } = await ok("POST", "/units", a, { number: "R-7", area_id: areas[0].id, unit_type_id: unit_types[0].id });
    const change = (body: object) => ok("PATCH", `/apartments/${id}`, a, body);
    const [{ id: user }] = await sql("INSERT INTO users (mobile) VALUES ('+201000000501') RETURNING id::int");
    await change({ change: "add_owner", name: "Gamal Said", mobile: "+201000000501" });
    assert.equal((await sql("SELECT user_id::int FROM unit_members WHERE unit_id = $1", [id]))[0].user_id, user); // has the app already
    await change({ change: "start_rental", name: "Nour Adel", mobile: "+201000000502", ends_on: await today(20) });
    await refused("already_rented", "PATCH", `/apartments/${id}`, a, { change: "start_rental", name: "Other", mobile: "+201000000503", ends_on: await today(20) });
    await refused("not_valid", "PATCH", `/apartments/${id}`, a, { change: "extend_rental", ends_on: await today(0) });
    await change({ change: "extend_rental", ends_on: await today(200) });
    let full = await ok("GET", `/apartments/${id}`, a);
    assert.deepEqual([full.status, full.people.length, String(full.rental.contract_ends_on), full.people[0].joined, full.people[1].joined], ["rented", 2, await today(200), false, true]);
    for (const q of ["r-7", "Nour", "+201000000502"]) assert.deepEqual((await ok("GET", `/apartments?q=${encodeURIComponent(q)}`, a)).apartments.map((u: any) => [u.id, u.name]), [[id, "Nour Adel"]]);
    await refused("not_found", "PATCH", `/apartments/1`, a, { change: "remove_person", member_id: full.people[0].id }); // somebody from another apartment
    await change({ change: "end_rental" });
    await refused("residency_not_open", "PATCH", `/apartments/${id}`, a, { change: "end_rental" });
    full = await ok("GET", `/apartments/${id}`, a);
    assert.deepEqual([full.status, full.earlier[0].names], ["owner_lives", "Nour Adel"]);
    await change({ change: "details", number: "R-8", area_id: areas[0].id, unit_type_id: unit_types[0].id, owner_name: null, owner_mobile: null });
    await refused("already_exists", "PATCH", `/apartments/${id}`, a, { change: "details", number: "A1", area_id: areas[0].id, unit_type_id: unit_types[0].id, owner_name: null, owner_mobile: null });
    assert.ok((await call("PATCH", `/apartments/${id}`, a, { change: "details", number: "R-8", area_id: 2, unit_type_id: 2, owner_name: null, owner_mobile: null })).status >= 400); // B's area
    for (const body of [{ change: "remove" }, { change: "end_rental" }]) assert.equal((await call("PATCH", `/apartments/${id}`, b, body)).status, 404);
    assert.equal((await call("GET", `/apartments/${id}`, b)).status, 404);
    await change({ change: "remove" });
    assert.equal((await call("GET", `/apartments/${id}`, a)).status, 404);
    assert.equal((await sql("SELECT 1 FROM unit_members WHERE unit_id = $1 AND status = 'active'", [id])).length, 0);
  });
  test("import: mistakes are listed, 2,000 apartments fit, pages of 50 miss nothing", async () => {
    const row = (row_no: number, more = {}) => ({ row_no, number: `Q${row_no}`, area: "A", type: "Ap", owner_name: null, owner_mobile: null, ...more });
    const send = (rows: object[], save: boolean) => ok("POST", "/apartments/import", a, { file_name: "units.xlsx", save, rows });
    assert.deepEqual(await send([row(1), row(2, { area: "Moon" }), row(3, { owner_name: "x", owner_mobile: "010" })], true), { saved: false, problems: [{ row_no: 2, error: "unknown_area" }, { row_no: 3, error: "bad_mobile" }] });
    for (const rows of [[], [row(1), row(1)], [row(2001)], [{ ...row(1), status: "rented" }]]) assert.equal((await call("POST", "/apartments/import", a, { file_name: "x", save: true, rows })).status, 422);
    const evil = await send([row(1, { number: "'); DROP TABLE units;--" })], false);
    assert.deepEqual(evil, { saved: false, problems: [] });
    const many = Array.from({ length: 2000 }, (_, i) => row(i + 1, { owner_name: `Owner ${i}`, owner_mobile: `+2012${String(i).padStart(8, "0")}` }));
    const started = Date.now();
    assert.deepEqual(await send(many, true), { saved: true, problems: [] });
    console.log(`    2,000 apartments in ${Date.now() - started} ms`);
    const seen = new Set<number>();
    let after = "", first: any;
    for (;;) {
      const page = await ok("GET", `/apartments?q=q${after}`, a);
      first ??= page;
      for (const u of page.apartments) seen.add(u.id);
      if (page.apartments.length < 50) break;
      after = `&after=${page.apartments.at(-1).id}`;
    }
    assert.ok(seen.size >= 2000 && first.counts.length);
    await sql("DELETE FROM unit_members WHERE unit_id IN (SELECT id FROM units WHERE number ~ '^Q[0-9]+$')");
    await sql("UPDATE units SET removed_at = now() WHERE number ~ '^Q[0-9]+$' AND removed_at IS NULL");
  });
  test("guest passes: found, cancelled once, given back, and the code never leaves", async () => {
    const day = await today(27);
    const add = async (name: string) => (await sql("INSERT INTO guest_passes (share_code, compound_id, unit_id, created_by, guest_name, visit_date) VALUES (gen_random_uuid()::text, 1, 1, 1, $1, $2) RETURNING id::int", [name, day]))[0].id;
    const id = await add("Sara Mahmoud");
    const list = await call("GET", "/passes?tab=coming&q=sara", a), full = await call("GET", `/passes/${id}`, a);
    const [{ share_code }] = await sql("SELECT share_code FROM guest_passes WHERE id = $1", [id]);
    assert.ok(!JSON.stringify([list.json, full.json]).includes(share_code));
    assert.deepEqual([list.json.passes.length, full.json.unit, full.json.can_cancel], [1, "A1", true]);
    const used = async () => (await sql("SELECT used FROM pass_day_counts WHERE unit_id = 1 AND day = $1", [day]))[0].used;
    const before = await used();
    await refused("reason_needed", "POST", `/passes/${id}/cancel`, a, { reason: "pass.moved_out" }); // the resident wouldn't be told
    await refused("reason_needed", "POST", `/passes/${id}/cancel`, a, { reason: "booking.repairs" });
    assert.equal((await call("POST", `/passes/${id}/cancel`, b, { reason: "pass.security" })).status, 404);
    const both = await Promise.all([1, 2].map(() => call("POST", `/passes/${id}/cancel`, a, { reason: "pass.security" })));
    assert.deepEqual(both.map((r) => r.status).sort(), [204, 409]);
    assert.equal(await used(), before - 1);
    assert.ok((await sql("SELECT 1 FROM notifications WHERE link = $1", [`/passes/${id}`])).length);
    for (const tab of ["today", "coming", "past"]) await ok("GET", `/passes?tab=${tab}&status=cancelled`, a);
    assert.equal((await ok("GET", "/passes?tab=coming&q=sara", b)).passes.length, 0);
    assert.equal((await ok("GET", "/passes?tab=coming&q=sara", a)).passes.length, 0); // it has its own tab now
    assert.deepEqual((await ok("GET", "/passes?tab=cancelled&q=omar", a)).passes.map((p: any) => p.id).includes(id), true); // also by the resident
  });
  test("gate entries: pages without gaps, and a file that Excel can't run", async () => {
    await sql("INSERT INTO gate_entries (compound_id, gate_id, unit_id, kind, accepted, person_name) SELECT 1, 1, 1, 'resident', true, 'Person ' || n FROM generate_series(1, 120) n"); // all in the same microsecond
    await sql("INSERT INTO gate_entries (compound_id, gate_id, kind, accepted, reject_reason, person_name) VALUES (1, 1, 'guest', false, 'wrong_day', '=HYPERLINK(\"http://evil\")')");
    const seen = new Set<number>();
    let before = "";
    for (;;) {
      const page = await ok("GET", `/entries?q=person${before}`, a);
      for (const e of page.entries) { assert.ok(!seen.has(e.id)); seen.add(e.id); }
      if (page.entries.length < 50) break;
      before = `&before=${page.entries.at(-1).cursor}`;
    }
    assert.equal(seen.size, 120);
    const refusedOnes = await ok("GET", "/entries?result=refused&kind=guest&gate_id=1", a);
    assert.ok(refusedOnes.counts.refused >= 1 && refusedOnes.entries.every((e: any) => !e.accepted));
    const day = await today(), url = `/entries/export?from=${day}&to=${day}&lang=ar`;
    const file = await fetch(env.API_URL + "/v1/dash" + url, { headers: { cookie: a, "cf-connecting-ip": "10.8.0.1" } });
    const text = await file.text();
    assert.match(file.headers.get("content-disposition")!, /attachment; filename="gate-entries-/);
    assert.ok(text.includes(`"'=HYPERLINK(""http://evil"")"`) && text.includes("ساكن") && text.split("\r\n").length > 120);
    assert.equal((await call("GET", `/entries/export?from=${await today(-40)}&to=${day}`, a)).status, 422);
    assert.equal((await call("GET", `/entries/export?from=${day}&to=${await today(-1)}`, a)).status, 422);
    assert.equal((await ok("GET", "/entries", b)).entries.length, 0);
    assert.equal((await ok("GET", "/activity?section=gate&q=" + day, a)).lines[0].action, "Exported gate entries");
  });
  test("settings: everything can be changed, and nothing that is in use disappears", async () => {
    const set = (body: object) => ok("PATCH", "/settings", a, body), get = () => ok("GET", "/settings", a);
    await set({ change: "contact", office_phone: "+20220000000", security_phone: "19888", email: "office@gatex.test", office_address: "Building A" });
    const week = Array.from({ length: 7 }, (_, i) => ({ open: i < 5, from: "09:00", to: "17:00" }));
    await set({ change: "hours", office_hours: week });
    assert.equal((await call("PATCH", "/settings", a, { change: "hours", office_hours: [{ open: true, from: "17:00", to: "09:00" }, ...week.slice(1)] })).status, 422);
    await set({ change: "due_day", fee_due_day: 5 });
    await set({ change: "area", id: null, name: "Villas" });
    await refused("already_exists", "PATCH", "/settings", a, { change: "area", id: null, name: "villas" });
    await set({ change: "gate", id: null, name: "North" });
    await set({ change: "type", id: null, name: "Villa", daily_pass_limit: 20 });
    const q = { question_en: "How do I book?", question_ar: "كيف أحجز؟", answer_en: "Open Facilities.", answer_ar: "افتح المرافق." };
    await set({ change: "question", id: null, ...q }); await set({ change: "question", id: null, ...q, question_en: "Second one" });
    let s = await get();
    assert.deepEqual([s.compound.security_phone, s.compound.office_hours[6].open, s.compound.fee_due_day], ["19888", false, 5]);
    await set({ change: "order", questions: s.questions.map((x: any) => x.id).reverse() });
    s = await get();
    assert.equal(s.questions[0].question_en, "Second one");
    const byName = (list: any[], name: string) => list.find((x) => x.name === name).id;
    await refused("still_used", "PATCH", "/settings", a, { change: "remove", what: "area", id: byName(s.areas, "A") });
    await refused("still_used", "PATCH", "/settings", a, { change: "remove", what: "type", id: byName(s.types, "Ap") });
    for (const [what, id] of [["area", byName(s.areas, "Villas")], ["type", byName(s.types, "Villa")], ["gate", byName(s.gates, "North")], ["question", s.questions[0].id]]) {
      assert.equal((await call("PATCH", "/settings", b, { change: "remove", what, id })).status, 404);
      await set({ change: "remove", what, id });
    }
    assert.equal((await call("PATCH", "/settings", b, { change: "area", id: 1, name: "Mine" })).status, 404);
    assert.equal((await ok("GET", "/settings", b)).compound.security_phone, null);
  });
  test("analytics: every subject and period, with numbers that add up", async () => {
    const day = await today(-2);
    await sql("SELECT run_compound_day(1)");
    await sql("INSERT INTO gate_hourly (compound_id, day, hour, area_id, gate_id, kind, accepted, rejected) VALUES (1, $1, 18, 1, 1, 'resident', 40, 1), (1, $1, 19, 1, 1, 'guest', 10, 0), (1, $1::date - 7, 19, 1, 1, 'guest', 5, 0)", [day]);
    await sql("WITH s AS (INSERT INTO staff (compound_id, kind, full_name, email, status, password_hash) VALUES (1, 'office', 'Reader', 'reader@gatex.test', 'active', 'h') RETURNING id) INSERT INTO staff_permissions (staff_id, page, level) SELECT id, 'analytics', 1 FROM s");
    const reader = await enter("reader@gatex.test"); // their own, for the limit per person
    for (const topic of ["gate", "approvals", "maintenance", "facilities", "residents"]) for (const days of [7, 30, 90, 365, "month", "quarter", "half", "year"]) for (const area of ["", "&area_id=1"]) await ok("GET", `/analytics?topic=${topic}&days=${days}${area}`, reader);
    const gate = await ok("GET", "/analytics?topic=gate&days=7", a);
    const [live] = await sql("SELECT count(*) FILTER (WHERE accepted)::int AS n FROM gate_entries WHERE compound_id = 1 AND (occurred_at AT TIME ZONE 'Africa/Cairo')::date = $1", [await today()]);
    assert.equal(gate.points.length, 7);
    assert.equal(gate.points.find((x: any) => x.day === day).residents, 40);
    assert.equal(gate.points.reduce((n: number, x: any) => n + x.residents + x.guests, 0), 50 + live.n);
    assert.deepEqual([gate.now.residents + gate.now.guests, gate.before.guests], [50 + live.n, 5]);
    assert.equal((await ok("GET", "/analytics?topic=gate&days=365", a)).points.length, 12);
    const start = async (days: string) => (await ok("GET", `/analytics?days=${days}`, a)).from, now = await today(), month = Number(now.slice(5, 7)), first = (m: number) => `${now.slice(0, 5)}${String(m).padStart(2, "0")}-01`;
    assert.deepEqual([await start("month"), await start("quarter"), await start("half"), await start("year")], [first(month), first(month - ((month - 1) % 3)), first(month > 6 ? 7 : 1), first(1)]);
    const work = await ok("GET", "/analytics?topic=maintenance&days=30", a);
    assert.ok(work.now.received >= 1 && work.categories.some((c: any) => c.category === "plumbing") && work.technicians.some((x: any) => x.closed >= 1));
    const decisions = await ok("GET", "/analytics?topic=approvals&days=30", a);
    assert.equal(decisions.types.reduce((n: number, x: any) => n + x.received, 0), decisions.now.received);
    assert.ok((await ok("GET", "/analytics?topic=residents&days=30", a)).now.units >= 2);
    assert.equal((await ok("GET", "/analytics?topic=gate&days=30", b)).now.residents, 0);
    assert.equal((await call("GET", "/analytics?topic=gate&days=31", a)).status, 422);
  });
  test("notifications: only my own, read, and turned off", async () => {
    await sql("DELETE FROM staff_notifications");
    const repair = () => sql("INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, description) VALUES (1, 1, 1, 'plumbing', 'Shower is weak')");
    await repair(); await repair();
    const mine = await ok("GET", "/notifications", a);
    assert.equal(mine.notifications.length, 2);
    assert.match(mine.notifications[0].link, /^\/maintenance\?id=\d+$/);
    assert.equal((await ok("GET", "/me", a)).unread, 2);
    await ok("PATCH", "/notifications", b, { read_up_to: mine.notifications[0].id }); // does nothing to mine
    await ok("PATCH", "/notifications", a, { read: mine.notifications[0].id });
    assert.equal((await ok("GET", "/me", a)).unread, 1);
    await ok("PATCH", "/notifications", a, { read_up_to: mine.notifications[0].id });
    assert.equal((await ok("GET", "/me", a)).unread, 0);
    await ok("PATCH", "/notifications", a, { alert: "new_request", on: false });
    await repair();
    assert.deepEqual([(await ok("GET", "/me", a)).unread, (await ok("GET", "/notifications", a)).off], [0, ["new_request"]]);
    await ok("PATCH", "/notifications", a, { alert: "new_request", on: true });
    assert.equal((await ok("GET", "/notifications", b)).notifications.length, 0);
  });
  test("my profile: name, photo and password", async () => {
    const photo = await ok("POST", "/files", a, JPEG), theirs = await ok("POST", "/files", view, JPEG);
    await ok("PATCH", "/me", a, { full_name: "ManA Adel", photo_file_id: photo.id });
    const { me } = await ok("GET", "/me", a);
    assert.deepEqual([me.full_name, me.photo_file_id], ["ManA Adel", photo.id]);
    await refused("not_valid", "PATCH", "/me", a, { photo_file_id: theirs.id });
    assert.equal((await call("PATCH", "/me", a, { full_name: "x" })).status, 422);
    assert.equal((await call("PATCH", "/me", a, { email: "new@gatex.test" })).status, 422); // the way to sign in
    assert.equal((await ok("GET", "/me/activity", a)).lines[0].action, "Changed their name");
    assert.equal((await ok("GET", "/me/activity", b)).lines.some((l: any) => l.about.includes("ManA")), false);
    await ok("PATCH", "/me", a, { full_name: "ManA", photo_file_id: null });

    await sql("DELETE FROM password_failures");
    const other = (await code("ma@gatex.test", (await password("ma@gatex.test")).json)).cookie!, fresh = "Copper-gate 77";
    await refused("wrong_password", "POST", "/me/password", a, { current: "nope", password: fresh });
    await refused("password_too_easy", "POST", "/me/password", a, { current: PASSWORD, password: "12345678" });
    const changed = await call("POST", "/me/password", a, { current: PASSWORD, password: fresh });
    assert.ok(changed.status < 300, JSON.stringify(changed.json));
    a = changed.cookie ?? a;
    assert.deepEqual([(await call("GET", "/me", a)).status, (await call("GET", "/me", other)).status], [200, 401]); // this computer stays, the others are out
    assert.equal((await password("ma@gatex.test")).status, 422);
    assert.equal((await password("ma@gatex.test", undefined, fresh)).status, 200);
    await sql("DELETE FROM password_failures");
  });
  test("activity log: what I did, with filters, a file, and no way to change it", async () => {
    const { lines, people } = await ok("GET", "/activity?section=settings_team&staff_id=1", a);
    assert.ok(lines.length > 5 && lines.every((l: any) => l.section === "settings_team" && l.name === "ManA") && people.length > 2);
    const next = await ok("GET", `/activity?before=${lines[2].cursor}&section=settings_team&staff_id=1`, a);
    assert.equal(next.lines[0].id, lines[3].id);
    assert.equal((await call("GET", `/activity/export?from=${await today(-300)}&to=${await today()}`, a)).status, 200);
    assert.ok((await ok("GET", "/activity", b)).lines.every((l: any) => l.name !== "ManA"));
    assert.equal((await call("GET", "/activity?before=1_1;DROP", a)).status, 422);
  });
});
