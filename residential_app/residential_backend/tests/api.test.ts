import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, beforeEach, describe, test } from "node:test";
import { SignJWT } from "jose";
import pg from "pg";

const env = process.env as Record<string, string>;
const WEB = "https://gatex.test";
const db = new pg.Client(env.TEST_DB_URL);
const sql = async (text: string, values?: unknown[]) => (await db.query(text, values)).rows;
const jwtKey = Buffer.from(env.JWT_KEY, "hex");

// ---- a pretend WhatsApp
const sent: Record<string, string> = {};
let whatsappWorks = true;
const whatsapp = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    if (!whatsappWorks) { res.writeHead(500).end(); return; }
    const m = JSON.parse(body);
    sent["+" + m.to] = m.template.components[0].parameters[0].text;
    res.end("{}");
  });
});

// ---- calling the API
let network = 0;
const nextNetwork = () => `10.0.${network >> 8}.${network++ & 255}`; // each call from another place, so the limits don't mix
interface Call { token?: string; cookie?: string; origin?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string>; ip?: string }
async function call(method: string, path: string, o: Call = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? nextNetwork(), ...o.headers };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  if (o.cookie) headers.cookie = o.cookie;
  if (o.origin) headers.origin = o.origin;
  if (o.body !== undefined) headers["content-type"] ??= "application/json";
  const response = await fetch(env.API_URL + path, { method, headers, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) });
  const bytes = Buffer.from(await response.arrayBuffer());
  let json: any;
  try { json = JSON.parse(bytes.toString()); } catch { /* a file or nothing */ }
  return { status: response.status, json, bytes, headers: response.headers };
}
async function newCodes() { await sql("DELETE FROM otp_codes"); await sql("DELETE FROM otp_daily_usage"); }
async function codeFor(mobile: string) {
  const r = await call("POST", "/v1/auth/code", { body: { mobile } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return sent[mobile];
}
const PASSWORD = "Blue-gate 47";
const register = (body: object, o: Call = {}) => call("POST", "/v1/auth/register", { ...o, body: { password: PASSWORD, client: "app", reset: true, ...body } });
const logIn = (mobile: string, password = PASSWORD, o: Call = {}) => call("POST", "/v1/auth/sign-in", { ...o, body: { mobile, password, client: "app" } });
const joined = new Set<string>();
/** Another phone of the same person: with the password, because asking for a new one signs the others out. */
async function signIn(mobile: string) {
  await newCodes();
  const r = joined.has(mobile) ? await logIn(mobile) : await register({ mobile, code: await codeFor(mobile) });
  joined.add(mobile);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json as { access_token: string; refresh_token: string };
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const inDays = (n: number) => new Date(Date.now() + n * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffda0008010100003f00d2cf20ffd9", "hex");

let omar: string, nada: string, bob: string, driver: string, eve: string;

before(async () => {
  await db.connect();
  await new Promise<void>((r) => whatsapp.listen(Number(env.WHATSAPP_PORT), "127.0.0.1", r));
  // Omar owns A1 with a driver. Nada is his neighbour in A2. Bob lives in another compound. Eve has no home.
  [omar, nada, bob, driver, eve] = await Promise.resolve().then(async () => {
    const out: string[] = [];
    for (const n of [1, 2, 3, 4, 5]) out.push((await signIn(`+20100000000${n}`)).access_token);
    return out;
  });
});
after(async () => { whatsapp.close(); await db.end(); });

// ---- every route file
const PUBLIC = ["GET /v1/health", "POST /v1/dash/auth/sign-in", "POST /v1/dash/auth/code", "POST /v1/dash/auth/password", "POST /v1/dash/auth/forgot", "POST /v1/auth/code", "POST /v1/auth/register", "POST /v1/auth/sign-in", "POST /v1/auth/refresh", "GET /v1/shared-passes/[code]"];
const routes = (readdirSync("app", { recursive: true }) as string[]).filter((f) => f.endsWith("route.ts") && !f.includes("[[")).flatMap((file) => {
  const text = readFileSync(`app/${file}`, "utf8");
  return [...text.matchAll(/export const (GET|POST|PUT|PATCH|DELETE) = (\w+)\(/g)].map((m) => ({ method: m[1], path: "/" + file.replace(/\/route\.ts$/, ""), kind: m[2], text }));
});
const real = (path: string) => path.replace("[id]", "1").replace("[code]", "a".repeat(43));
const jwt = (o: { sub?: string; device?: number; aud?: string; iss?: string; typ?: string; exp?: string; key?: Buffer; alg?: string }) =>
  new SignJWT({ device: o.device ?? 1 }).setProtectedHeader({ alg: o.alg ?? "HS256", typ: o.typ ?? "at+jwt" }).setSubject(o.sub ?? "1")
    .setAudience(o.aud ?? "gatex-resident").setIssuer(o.iss ?? "gatex").setIssuedAt().setExpirationTime(o.exp ?? "5m").sign(o.key ?? jwtKey);

/** Another adult in Omar's home, because one person may only make 120 calls a minute. */
let people = 100;
async function relative() {
  const mobile = `+20100000${++people}0`;
  const [{ id }] = await sql("INSERT INTO users (mobile) VALUES ($1) RETURNING id::int", [mobile]);
  await sql(`INSERT INTO unit_members (compound_id, unit_id, user_id, residency_id, role, status, full_name, contract_mobile, relationship)
    VALUES (1, 1, $1, 1, 'household', 'active', 'Relative', $2, 'family')`, [id, mobile]);
  const [phone] = await sql("INSERT INTO app_devices (user_id, refresh_hash, expires_at) VALUES ($1, sha256($2::bytea), now() + interval '1 day') RETURNING id::int", [id, mobile]);
  return jwt({ sub: String(id), device: phone.id });
}

describe("nobody gets in without signing in", () => {
  const closed = routes.filter((r) => !PUBLIC.includes(`${r.method} ${r.path}`));
  test("only the listed routes are public", () => {
    assert.ok(routes.length >= 60, `found ${routes.length}`);
    assert.deepEqual(routes.filter((r) => r.kind === "publicEndpoint").map((r) => `${r.method} ${r.path}`).sort(), [...PUBLIC].sort());
    for (const r of routes) {
      assert.match(r.kind, /^(endpoint|signedIn|publicEndpoint|dash)$/);
      assert.match(r.text, /export \{ OPTIONS \}/, r.path);
      assert.doesNotMatch(r.text, /export (async )?function/, r.path);
    }
  });
  test("every other route refuses no token and every kind of false one", async () => {
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const good = await jwt({});
    assert.equal((await call("GET", "/v1/me", { token: good })).status, 200); // so each one below fails for its own reason
    const claims = { sub: "1", device: 1, iss: "gatex", aud: "gatex-resident", exp: 9999999999 };
    const none = `${b64({ alg: "none", typ: "at+jwt" })}.${b64(claims)}.`;
    const fakes: Record<string, Call> = {
      nothing: {}, empty: { headers: { authorization: "" } }, basic: { headers: { authorization: "Basic YTph" } }, rubbish: { token: "a.b.c" },
      "alg none": { token: none }, "alg none with a signature": { token: none + "x" }, "another key": { token: await jwt({ key: Buffer.alloc(32, 7) }) },
      expired: { token: await jwt({ exp: "-1s" }) }, "for employees": { token: await jwt({ aud: "gatex-dash" }) }, "other issuer": { token: await jwt({ iss: "x" }) },
      "other type": { token: await jwt({ typ: "JWT" }) }, "HS512": { token: await jwt({ alg: "HS512", key: Buffer.concat([jwtKey, jwtKey]) }) },
      "someone else's phone": { token: await jwt({ sub: "2" }) }, "a phone that isn't there": { token: await jwt({ device: 999999 }) },
      "changed person": { token: [good.split(".")[0], b64({ ...claims, sub: "2" }), good.split(".")[2]].join(".") },
      "made-up cookie": { cookie: `__Host-gatex=${"a".repeat(43)}`, origin: WEB }, "refresh token as access": { token: (await signIn("+201000000001")).refresh_token },
    };
    let tried = 0;
    for (const r of closed) {
      const answers = await Promise.all(Object.entries(fakes).map(async ([name, o]) => [name, (await call(r.method, real(r.path), { ...o, body: r.method === "GET" ? undefined : {} })).status]));
      for (const [name, status] of answers) { assert.equal(status, 401, `${name}: ${r.method} ${r.path}`); tried++; }
    }
    console.log(`      ${closed.length} routes, ${tried} tries refused`);
  });
  test("a real token without the database signature still reads nothing", async () => {
    assert.equal((await call("GET", "/v1/me", { token: await jwt({ sub: "999" }) })).status, 401); // nobody with this number
  });
  test("unknown addresses say nothing", async () => {
    for (const p of ["/", "/v1", "/v1/admin", "/.env"]) assert.equal((await call("GET", p)).status, 404);
  });
});

describe("signing in", () => {
  test("known and unknown numbers get the same answer", async () => {
    await newCodes();
    const a = await call("POST", "/v1/auth/code", { body: { mobile: "+201000000001" } });
    const b = await call("POST", "/v1/auth/code", { body: { mobile: "+201999999999" } });
    assert.deepEqual([a.status, a.json], [b.status, b.json]);
    assert.ok(!JSON.stringify(a.json).includes(sent["+201000000001"]));
  });
  test("a second code has to wait, and WhatsApp isn't called", async () => {
    delete sent["+201000000001"];
    const r = await call("POST", "/v1/auth/code", { body: { mobile: "+201000000001" } });
    assert.deepEqual([r.status, r.json.error.code], [429, "wait_before_resend"]);
    assert.equal(sent["+201000000001"], undefined);
  });
  test("five wrong tries close the code, also 100 at the same moment", async () => {
    await newCodes();
    const code = await codeFor("+201000000002");
    const guess = () => register({ mobile: "+201000000002", code: wrong(code) });
    for (const r of await Promise.all(Array.from({ length: 100 }, guess))) assert.equal(r.status, 422);
    assert.equal((await register({ mobile: "+201000000002", code })).json.error.code, "wrong_code");
    assert.equal((await sql("SELECT attempts FROM otp_codes ORDER BY id DESC LIMIT 1"))[0].attempts, 5);
  });
  test("a code works once and only for its number", async () => {
    await newCodes();
    const code = await codeFor("+201000000002");
    assert.equal((await register({ mobile: "+201000000001", code })).status, 422);
    const both = await Promise.all([1, 2].map(() => register({ mobile: "+201000000002", code })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 422]);
  });
  test("codes and tokens are never stored as they are", async () => {
    const all = JSON.stringify(await sql("SELECT encode(code_hash,'escape') h FROM otp_codes")) + JSON.stringify(await sql("SELECT encode(refresh_hash,'escape') h FROM app_devices"));
    const { refresh_token } = await signIn("+201000000002");
    assert.ok(!all.includes(refresh_token));
    assert.equal((await sql("SELECT 1 FROM app_devices WHERE refresh_hash = $1", [Buffer.from(refresh_token, "base64url")])).length, 0);
  });
  test("when WhatsApp fails the code isn't counted", async () => {
    await newCodes();
    whatsappWorks = false;
    const r = await call("POST", "/v1/auth/code", { body: { mobile: "+201000000002" } });
    whatsappWorks = true;
    assert.deepEqual([r.status, r.json.error.code], [503, "code_not_sent"]);
    await codeFor("+201000000002"); // no waiting
  });
  test("an invitation is connected at the first sign-in", async () => {
    await sql(`INSERT INTO unit_members (compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, relationship)
      VALUES (1, 1, 1, 'household', 'active', 'Mona', '+201000000077', 'family')`);
    const { access_token } = await signIn("+201000000077");
    assert.equal((await call("GET", "/v1/me", { token: access_token })).json.units[0].number, "A1");
    await sql("UPDATE unit_members SET status = 'removed', removed_at = now() WHERE full_name = 'Mona'");
  });
  const renew = (refresh_token: string) => call("POST", "/v1/auth/refresh", { body: { refresh_token } });
  const later = (token: string, minutes: number) => sql("UPDATE app_devices SET last_used_at = last_used_at - make_interval(mins => $2) WHERE refresh_hash = sha256($1::bytea)", [token, minutes]);
  const use = async (token: string) => (await call("GET", "/v1/me", { token })).status;
  test("when the answer gets lost, asking again gives the same new token, even days later", async () => {
    const first = await signIn("+201000000005");
    assert.equal(await use(first.access_token), 200);
    const lost = await renew(first.refresh_token);
    assert.equal(lost.status, 200);
    assert.equal(await use(first.access_token), 200); // the older access token says nothing about the lost answer
    for (const minutes of [1, 60, 3 * 1440]) {
      await later(lost.json.refresh_token, minutes);
      const again = await renew(first.refresh_token);
      assert.deepEqual([again.status, again.json.refresh_token], [200, lost.json.refresh_token], `${minutes} minutes`);
    }
    const again = await renew(first.refresh_token);
    assert.equal(await use(again.json.access_token), 200); // now it arrived
    assert.equal((await renew(first.refresh_token)).status, 401); // so an old request that comes in late is refused...
    assert.equal(await use(again.json.access_token), 200); // ...without signing the phone out
    assert.equal((await renew(again.json.refresh_token)).status, 200);
    const other = await signIn("+201000000005"); // the same moment, twice
    const both = await Promise.all([renew(other.refresh_token), renew(other.refresh_token)]);
    assert.deepEqual(both.map((r) => r.status), [200, 200]);
    assert.equal(both[0].json.refresh_token, both[1].json.refresh_token);
  });
  test("a stolen refresh token signs the phone out", async () => {
    const first = await signIn("+201000000005");
    const second = await renew(first.refresh_token);
    assert.equal(await use(second.json.access_token), 200);
    await later(second.json.refresh_token, 11);
    assert.equal((await renew(first.refresh_token)).status, 401); // the copy
    assert.equal((await renew(second.json.refresh_token)).status, 401); // and everyone after it
    assert.equal(await use(second.json.access_token), 401); // at once
  });
  test("a thief who follows the phone closely gets nothing after it", async () => {
    const phone = await signIn("+201000000005");
    const mine = await renew(phone.refresh_token), thief = await renew(phone.refresh_token); // before the phone used its answer
    assert.equal(await use(mine.json.access_token), 200);
    const next = await renew(mine.json.refresh_token);
    assert.equal(await use(next.json.access_token), 200);
    assert.equal((await renew(thief.json.refresh_token)).status, 401); // seconds later
    await later(next.json.refresh_token, 11);
    assert.equal((await renew(thief.json.refresh_token)).status, 401);
    assert.equal((await renew(next.json.refresh_token)).status, 401); // found
  });
  test("signing out ends both tokens at once, on that phone only", async () => {
    const s = await signIn("+201000000005"), other = await signIn("+201000000005");
    const works = async (token: string) => (await call("GET", "/v1/me", { token })).status;
    const renewed = await renew(s.refresh_token);
    assert.deepEqual([await works(s.access_token), await works(renewed.json.access_token)], [200, 200]);
    assert.equal((await call("POST", "/v1/auth/sign-out", { token: s.access_token })).status, 204);
    assert.deepEqual([await works(s.access_token), await works(renewed.json.access_token)], [401, 401]); // copies too
    assert.equal((await call("POST", "/v1/files", { token: s.access_token, raw: new Uint8Array(10) })).status, 401);
    assert.equal((await renew(renewed.json.refresh_token)).status, 401);
    assert.equal(await works(other.access_token), 200);
  });
});

describe("passwords", () => {
  const me = "+201000000088";
  const failures = () => sql("DELETE FROM password_failures");
  const saved = async (): Promise<Buffer> => (await sql("SELECT password_hash FROM users WHERE mobile = $1", [me]))[0].password_hash;
  test("no account and no password before the right code", async () => {
    await newCodes();
    const code = await codeFor(me);
    assert.equal((await register({ mobile: me, code: wrong(code) })).json.error.code, "wrong_code");
    assert.equal((await sql("SELECT 1 FROM users WHERE mobile = $1", [me])).length, 0);
    assert.equal((await register({ mobile: me, code })).status, 200);
  });
  test("then the number and the password are enough", async () => {
    const r = await logIn(me);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal((await call("GET", "/v1/me", { token: r.json.access_token })).json.mobile, me);
  });
  test("a wrong password, an unknown number and an account without one get the same answer", async () => {
    await sql("INSERT INTO users (mobile) VALUES ('+201000000089')");
    const all = [await logIn(me, "Blue-gate 48"), await logIn("+201999999998"), await logIn("+201000000089")];
    for (const r of all) assert.deepEqual([r.status, r.json.error], [422, { code: "wrong_password", fields: ["password"] }]);
  });
  test("saved hashed and encrypted, different each time", async () => {
    const first = await saved();
    assert.ok(!first.toString("latin1").includes(PASSWORD));
    assert.equal(first.length, 12 + 16 + 1 + 16 + 32);
    await signIn(me);
    assert.notDeepEqual(await saved(), first);
  });
  test("easy ones are refused, and the code stays good", async () => {
    await newCodes();
    const code = await codeFor(me);
    for (const password of ["12345678", "87654321", "aaaaaaaa", "Password1", "qwerty123", "01000000088", me]) {
      assert.equal((await register({ mobile: me, code, password })).json.error.code, "password_too_easy", password);
    }
    for (const password of ["short", "x".repeat(129), 12345678, null]) assert.equal((await register({ mobile: me, code, password })).json.error.code, "not_valid");
    assert.equal((await register({ mobile: me, code })).status, 200);
  });
  test("five wrong tries stop that network, also when sent at once, but not the owner at home", async () => {
    await failures();
    const ip = "10.9.9.9";
    const tries = await Promise.all(Array.from({ length: 20 }, (_, i) => logIn(me, `Wrong gate ${i}`, { ip })));
    assert.equal(tries.filter((r) => r.status === 422).length, 5);
    assert.equal(tries.filter((r) => r.json.error.code === "too_many_passwords").length, 15);
    assert.equal((await logIn(me, PASSWORD, { ip })).status, 429);
    assert.equal((await logIn(me)).status, 200);
  });
  test("a new password signs every phone out and ends the old one", async () => {
    await failures();
    const old = (await logIn(me)).json;
    await newCodes();
    assert.equal((await register({ mobile: me, code: await codeFor(me), password: "Green-gate 52" })).status, 200);
    assert.equal((await call("GET", "/v1/me", { token: old.access_token })).status, 401); // at once
    assert.equal((await call("POST", "/v1/auth/refresh", { body: { refresh_token: old.refresh_token } })).status, 401);
    assert.equal((await logIn(me)).status, 422);
    assert.equal((await logIn(me, "Green-gate 52")).status, 200);
  });
  test("an invitation that came later is connected when logging in", async () => {
    await sql(`INSERT INTO unit_members (compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, relationship)
      VALUES (1, 1, 1, 'household', 'active', 'Late', $1, 'family')`, [me]);
    const { access_token } = (await logIn(me, "Green-gate 52")).json;
    assert.equal((await call("GET", "/v1/me", { token: access_token })).json.units[0].number, "A1");
    await sql("UPDATE unit_members SET status = 'removed', removed_at = now() WHERE full_name = 'Late'");
  });
  test("the website logs in with a cookie, and only from its own address", async () => {
    const body = { mobile: me, password: "Green-gate 52", client: "web" };
    const r = await call("POST", "/v1/auth/sign-in", { origin: WEB, body });
    assert.deepEqual([r.json, !!r.headers.get("set-cookie")], [{ signed_in: true }, true]);
    assert.equal((await call("POST", "/v1/auth/sign-in", { body })).status, 403);
  });
});

describe("the website", () => {
  let cookie: string;
  test("gets a cookie scripts can't read, and no tokens", async () => {
    await newCodes();
    const r = await register({ mobile: "+201000000001", code: await codeFor("+201000000001"), client: "web" }, { origin: WEB });
    assert.deepEqual(r.json, { signed_in: true });
    const set = r.headers.get("set-cookie")!;
    for (const part of ["__Host-gatex=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(set.includes(part), part);
    cookie = set.split(";")[0];
    assert.equal((await call("GET", "/v1/me", { cookie, origin: WEB })).json.id, 1);
  });
  test("another website can't act with it", async () => {
    const body = { language: "ar" };
    assert.equal((await call("PATCH", "/v1/me", { cookie, origin: "https://evil.test", body })).status, 403);
    assert.equal((await call("PATCH", "/v1/me", { cookie, origin: "https://gatex.test.evil.test", body })).status, 403);
    assert.equal((await call("PATCH", "/v1/me", { cookie, origin: "null", body })).status, 403);
    assert.equal((await call("PATCH", "/v1/me", { cookie, body })).status, 403); // no Origin at all
    assert.equal((await call("PATCH", "/v1/me", { cookie, origin: WEB, headers: { "content-type": "text/plain" }, body })).status, 415);
    assert.equal((await sql("SELECT language FROM users WHERE id = 1"))[0].language, "en");
    assert.equal((await call("PATCH", "/v1/me", { cookie, origin: WEB, body: { theme: "dark" } })).status, 200);
  });
  test("browsers only let our own website read answers", async () => {
    const ours = await call("OPTIONS", "/v1/me", { origin: WEB });
    assert.equal(ours.headers.get("access-control-allow-origin"), WEB);
    const evil = await call("OPTIONS", "/v1/me", { origin: "https://evil.test" });
    assert.deepEqual([evil.status, evil.headers.get("access-control-allow-origin")], [403, null]);
  });
  test("signing out ends the session at once", async () => {
    assert.equal((await call("POST", "/v1/auth/sign-out", { cookie, origin: WEB })).status, 204);
    assert.equal((await call("GET", "/v1/me", { cookie, origin: WEB })).status, 401);
  });
});

const ok = async (method: string, path: string, token: string, body?: unknown, status = method === "GET" ? 200 : 201) => {
  const r = await call(method, path, { token, body });
  assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(r.json)}`);
  return r.json;
};
const upload = async (token: string, raw: Buffer) => call("POST", "/v1/files", { token, raw: new Uint8Array(raw) });
const made: Record<string, number> = {};

describe("normal use", () => {
  before(async () => { // the tests above asked for new passwords, and that signs phones out
    [omar, nada, bob, driver, eve] = (await Promise.all([1, 2, 3, 4, 5].map((n) => logIn(`+20100000000${n}`)))).map((r) => r.json.access_token);
  });
  test("home, apartment and settings", async () => {
    const me = await ok("GET", "/v1/me", omar);
    assert.deepEqual(me.units.map((u: any) => u.number), ["A1"]);
    assert.equal((await ok("PATCH", "/v1/me", omar, { current_unit_id: 1, accept_terms: true }, 200)).current_unit_id, 1);
    assert.equal((await ok("GET", "/v1/units/1/home", omar)).units.length, 1);
    assert.equal((await ok("GET", "/v1/units/1", omar)).compound.name, "A");
    for (const p of ["facilities", "passes", "bookings", "maintenance", "posts", "fees", "gate-entries", "help", "transfers", "profile-changes"]) await ok("GET", `/v1/${p}?unit_id=1`, omar);
    await ok("GET", "/v1/notifications", omar);
    await ok("POST", "/v1/notifications/read", omar, {}, 204);
  });
  test("guest passes, up to the apartment's limit", async () => {
    const pass = await ok("POST", "/v1/passes", omar, { unit_id: 1, guest_name: "Ali", visit_date: inDays(3) });
    made.pass = pass.id;
    assert.equal((await ok("GET", `/v1/passes/left?unit_id=1&day=${inDays(3)}`, omar)).left, 9);
    assert.equal((await ok("GET", `/v1/passes/${pass.id}`, omar)).guest_name, "Ali");
    const shared = await call("GET", `/v1/shared-passes/${pass.share_code}`);
    assert.deepEqual(Object.keys(shared.json).sort(), ["compound", "guest_name", "pass_no", "status", "visit_date"]);
    const many = await Promise.all(Array.from({ length: 15 }, () => call("POST", "/v1/passes", { token: omar, body: { unit_id: 1, guest_name: "Bus", visit_date: inDays(3) } })));
    assert.equal(many.filter((r) => r.status === 201).length, 9);
    assert.equal(many.find((r) => r.status !== 201)!.json.error.code, "daily_pass_limit");
    const other = await ok("POST", "/v1/passes", omar, { unit_id: 1, guest_name: "Sami", visit_date: inDays(4) });
    await ok("POST", `/v1/passes/${other.id}/cancel`, omar, undefined, 204);
    assert.equal((await ok("GET", `/v1/passes/left?unit_id=1&day=${inDays(4)}`, omar)).left, 9); // a cancelled pass still counts
  });
  test("bookings", async () => {
    const hours = (await ok("GET", `/v1/facilities/1/hours?unit_id=1&day=${inDays(4)}`, omar)).hours;
    assert.equal(hours.find((h: any) => h.start_time === "11:00:00").places_left, 20);
    const b = await ok("POST", "/v1/bookings", omar, { unit_id: 1, facility_id: 1, day: inDays(4), start_time: "11:00", people: 2 });
    assert.equal(b.minutes, 60);
    const [pool] = (await ok("GET", "/v1/facilities?unit_id=1", omar)).facilities;
    assert.deepEqual([pool.session_minutes, pool.open_weekdays], [60, [0, 1, 2, 3, 4, 5, 6]]);
    made.booking = b.id;
    assert.equal((await ok("PATCH", `/v1/bookings/${b.id}`, omar, { people: 3 }, 200)).people, 3);
    assert.equal((await ok("GET", `/v1/facilities/1/hours?unit_id=1&day=${inDays(4)}`, omar)).hours.find((h: any) => h.start_time === "11:00:00").places_left, 17);
  });
  test("maintenance with a photo and a rating", async () => {
    const photo = await upload(omar, JPEG);
    assert.equal(photo.status, 201, JSON.stringify(photo.json));
    made.file = photo.json.id;
    const r = await ok("POST", "/v1/maintenance", omar, { unit_id: 1, category: "plumbing", description: "The tap leaks", photo_file_ids: [photo.json.id] });
    made.job = r.id;
    const full = await ok("GET", `/v1/maintenance/${r.id}`, omar);
    assert.deepEqual([full.photo_file_ids, full.history.map((h: any) => h.event)], [[photo.json.id], ["sent"]]);
    assert.deepEqual((await call("GET", `/v1/files/${photo.json.id}`, { token: omar })).bytes, JPEG);
    assert.equal((await call("GET", `/v1/files/${photo.json.id}`, { token: driver })).status, 200); // same household
    assert.equal((await call("POST", `/v1/maintenance/${r.id}/rating`, { token: omar, body: { stars: 5 } })).status, 404); // not closed yet
  });
  test("household: add, change, remove", async () => {
    const m = await ok("POST", "/v1/units/1/members", omar, { full_name: "Laila", mobile: "+201000000088", relationship: "family", can_create_passes: true });
    assert.match(m.invite_url, /^https:\/\/gatex\.test\/j\/[\w-]{43}$/);
    await ok("POST", "/v1/members/4/changes", omar, { kind: "pass_access", can_create_passes: false });
    const list = await ok("GET", "/v1/units/1/members", omar);
    assert.deepEqual([list.members.length, list.requests.length], [3, 2]);
    assert.equal(list.members.find((x: any) => x.id === m.id).invite_url, m.invite_url); // to copy again after approval
    assert.ok((await ok("GET", "/v1/units/1/members", driver)).members.every((x: any) => x.invite_url === null && !("invite_code" in x)));
    await ok("DELETE", `/v1/members/${m.id}`, omar, undefined, 204);
  });
  test("profile changes need a code for a number", async () => {
    await newCodes();
    await ok("POST", "/v1/profile-changes", omar, { unit_id: 1, field: "email", value: "omar@example.com" });
    await ok("POST", "/v1/me/code", omar, { use: "contact_number", mobile: "+201000000099" }, 200);
    const code = sent["+201000000099"];
    assert.equal((await call("POST", "/v1/profile-changes", { token: nada, body: { unit_id: 2, field: "mobile", value: "+201000000099", code } })).status, 422); // somebody else's code
    const change = await ok("POST", "/v1/profile-changes", omar, { unit_id: 1, field: "mobile", value: "+201000000099", code });
    await ok("POST", `/v1/profile-changes/${change.id}/cancel`, omar, undefined, 204);
  });
  test("asking for an apartment, then the document management asked for", async () => {
    const file = (await upload(eve, Buffer.from("%PDF-1.7\nx"))).json.id;
    made.document = file;
    assert.deepEqual((await ok("GET", "/v1/compounds", eve)).compounds.map((c: any) => c.name), ["A", "B"]);
    const r = await ok("POST", "/v1/access-requests", eve, { compound_id: 2, unit_number: "B1", role: "owner", full_name: "Eve Adel", documents: [{ file_id: file, kind: "ownership_contract" }] });
    made.request = r.id;
    await sql("UPDATE access_requests SET status = 'document_needed', needed_document = 'id_card_front' WHERE id = $1", [r.id]);
    await ok("POST", `/v1/access-requests/${r.id}/documents`, eve, { file_id: (await upload(eve, JPEG)).json.id, kind: "id_card_front" }, 204);
    const full = await ok("GET", `/v1/access-requests/${r.id}`, eve);
    assert.deepEqual([full.status, full.history.map((h: any) => h.event)], ["waiting", ["sent", "document_sent"]]);
    const pdf = await call("GET", `/v1/files/${file}`, { token: eve });
    assert.match(pdf.headers.get("content-disposition")!, /^attachment/);
  });
  test("Digital ID changes every minute and is made from an encrypted secret", async () => {
    await sql("DELETE FROM digital_ids WHERE member_id = 1");
    const [a, b] = await Promise.all([1, 2].map(() => ok("GET", "/v1/digital-id?unit_id=1", omar))); // two phones at the same moment
    assert.equal(a.codes.at(-1).code.split(".").at(-1).length, 22);
    assert.ok(b.codes.some((c: any) => a.codes.some((d: any) => c.code === d.code)));
    assert.notEqual(a.codes[0].code, a.codes[1].code);
    assert.equal((await sql("SELECT length(secret) n FROM digital_ids WHERE member_id = 1"))[0].n, 60);
  });
  test("the app sees its own scan, and only its own", async () => {
    await sql("INSERT INTO gate_entries (compound_id, gate_id, unit_id, residency_id, kind, accepted, person_name, member_id) VALUES (1, 1, 1, 1, 'resident', true, 'Driver', 4)");
    assert.equal((await ok("GET", "/v1/digital-id/last-scan?unit_id=1", driver)).scan.gate, "Main");
    assert.equal((await ok("GET", "/v1/digital-id/last-scan?unit_id=1", omar)).scan, null);
  });
  test("notification tabs", async () => {
    assert.equal((await ok("GET", "/v1/notifications?tab=gate", omar)).notifications.length, 1);
    assert.equal((await ok("GET", "/v1/notifications?tab=maintenance", omar)).notifications.length, 0);
  });
  test("a neighbour's post waits for management", async () => {
    const p = await ok("POST", "/v1/posts", nada, { unit_id: 2, language: "ar", title: "دراجة", body: "للبيع" });
    made.post = p.id;
    assert.equal((await call("GET", `/v1/posts/${p.id}`, { token: omar })).status, 404);
    assert.equal((await ok("GET", "/v1/posts?unit_id=2&mine=true", nada)).posts.length, 1);
    await sql("UPDATE posts SET status = 'published', published_at = now() WHERE id = $1", [p.id]);
    assert.equal((await ok("GET", `/v1/posts/${p.id}`, omar)).author, "Nada");
    await ok("POST", `/v1/posts/${p.id}/read`, omar, undefined, 204);
    assert.equal((await ok("GET", "/v1/posts?unit_id=1", omar)).posts[0].read, true);
    // Newest published first, also when it was written earlier; the next page goes on from there
    const [late] = await sql("INSERT INTO posts (compound_id, kind, status, title_en, title_ar, body_en, body_ar, author_staff_id, published_at) SELECT compound_id, 'announcement', 'published', 'Older news', 'خبر أقدم', 'Hello', 'مرحبًا', (SELECT min(id) FROM staff WHERE compound_id = p.compound_id), now() - interval '9 days' FROM posts p WHERE id = $1 RETURNING id", [p.id]);
    const feed = (await ok("GET", "/v1/posts?unit_id=1", omar)).posts.map((x: { id: number }) => x.id);
    assert.ok(feed.includes(Number(late.id)) && feed.indexOf(p.id) < feed.indexOf(Number(late.id)));
    assert.deepEqual((await ok("GET", `/v1/posts?unit_id=1&before=${feed[0]}`, omar)).posts.map((x: { id: number }) => x.id), feed.slice(1));
    assert.equal((await call("DELETE", `/v1/posts/${p.id}`, { token: omar })).status, 404);
  });
  test("selling the apartment", async () => {
    const contract = (await upload(omar, Buffer.from("%PDF-1.7\ncontract"))).json.id;
    const t = await ok("POST", "/v1/transfers", omar, { unit_id: 1, buyer_name: "Salma", buyer_mobile: "+201000000055", contract_file_id: contract });
    made.transfer = t.id;
    assert.deepEqual((await ok("GET", "/v1/transfers?unit_id=1", omar)).transfers[0].owners, [{ name: "Omar", me: true, accepted: true }]);
  });
});

describe("residents can't reach each other", () => {
  test("a neighbour, another compound, a stranger", async () => {
    const paths = ["/v1/units/1", "/v1/units/1/home", "/v1/units/1/members", `/v1/passes/${made.pass}`, `/v1/maintenance/${made.job}`, `/v1/files/${made.file}`, "/v1/access-requests/" + made.request,
      ...["digital-id", "digital-id/last-scan", "passes", "bookings", "maintenance", "posts", "fees", "gate-entries", "help", "transfers", "profile-changes", "facilities"].map((p) => `/v1/${p}?unit_id=1`),
      `/v1/passes/left?unit_id=1&day=${inDays(1)}`, `/v1/facilities/1/hours?unit_id=1&day=${inDays(1)}`];
    for (const [who, token] of Object.entries({ nada, bob, eve })) for (const p of paths) {
      if (who === "eve" && p.includes("access-requests")) continue; // her own
      const r = await call("GET", p, { token });
      assert.ok([403, 404].includes(r.status), `${who} GET ${p}: ${r.status}`);
    }
  });
  test("nor change anything of Omar's", async () => {
    const tries: [string, string, unknown?][] = [
      ["POST", `/v1/passes/${made.pass}/cancel`], ["POST", `/v1/bookings/${made.booking}/cancel`], ["PATCH", `/v1/bookings/${made.booking}`, { people: 1 }],
      ["POST", `/v1/maintenance/${made.job}/rating`, { stars: 1 }], ["DELETE", "/v1/members/1"], ["DELETE", "/v1/members/4"], ["POST", "/v1/members/4/changes", { kind: "name", value: "Hacked" }],
      ["POST", `/v1/transfers/${made.transfer}/answer`, { accepted: false }], ["POST", `/v1/transfers/${made.transfer}/cancel`],
      ["POST", "/v1/passes", { unit_id: 1, guest_name: "Thief", visit_date: inDays(1) }], ["POST", "/v1/bookings", { unit_id: 1, facility_id: 1, day: inDays(2), start_time: "12:00", people: 1 }],
      ["POST", "/v1/maintenance", { unit_id: 1, category: "other", description: "Not my home" }], ["POST", "/v1/units/1/members", { full_name: "Thief", mobile: "+201000000098", relationship: "family", can_create_passes: true }],
      ["POST", "/v1/posts", { unit_id: 1, language: "en", title: "Hi", body: "Hello" }], ["PATCH", "/v1/me", { current_unit_id: 1 }],
      ["POST", "/v1/transfers", { unit_id: 1, buyer_name: "Thief", buyer_mobile: "+201000000098", contract_file_id: made.file }],
      ["POST", "/v1/profile-changes", { unit_id: 1, field: "name", value: "Hacked" }],
    ];
    for (const [who, token] of Object.entries({ nada, bob, eve })) for (const [method, path, body] of tries) {
      const r = await call(method, path, { token, body });
      assert.ok([403, 404].includes(r.status), `${who} ${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
    }
    assert.deepEqual(await sql("SELECT status FROM guest_passes WHERE id = $1 UNION ALL SELECT status::text::pass_status FROM guest_passes WHERE false", [made.pass]), [{ status: "active" }]);
    assert.equal((await sql("SELECT status FROM ownership_transfers WHERE id = $1", [made.transfer]))[0].status, "waiting");
  });
  test("a file's number isn't enough to use it", async () => {
    const r = await call("POST", "/v1/maintenance", { token: nada, body: { unit_id: 2, category: "other", description: "Stolen photo", photo_file_ids: [made.document] } });
    assert.deepEqual([r.status, r.json.error.code], [403, "not_your_file"]);
    assert.equal((await sql("SELECT count(*)::int n FROM maintenance_requests WHERE description = 'Stolen photo'"))[0].n, 0); // the whole request is undone
  });
  test("a driver sees no money, no sale and can't run the household", async () => {
    for (const p of ["fees", "gate-entries", "transfers"]) assert.equal((await call("GET", `/v1/${p}?unit_id=1`, { token: driver })).status, 403, p);
    assert.equal((await call("DELETE", "/v1/members/1", { token: driver })).status, 403);
    assert.equal((await call("POST", "/v1/units/1/members", { token: driver, body: { full_name: "Friend", mobile: "+201000000097", relationship: "family", can_create_passes: true } })).status, 403);
    assert.equal((await ok("GET", "/v1/units/1/members", driver)).members.find((m: any) => m.id === 1).contract_mobile, null);
  });
  test("guest passes: a driver sees only his own, and nobody sees any without permission", async () => {
    const family = await ok("POST", "/v1/passes", omar, { unit_id: 1, guest_name: "Aunt", visit_date: inDays(8) });
    const setDriver = (relationship: string, can: boolean) => sql("UPDATE unit_members SET relationship = $1, can_create_passes = $2 WHERE id = 4", [relationship, can]);
    const seen = async (token: string) => (await ok("GET", "/v1/passes?unit_id=1", token)).passes.map((p: any) => p.id);
    const closed = async (id: number) => {
      assert.equal((await call("GET", `/v1/passes/${id}`, { token: driver })).status, 404);
      assert.equal((await call("POST", `/v1/passes/${id}/cancel`, { token: driver })).status, 404);
    };
    try {
      await setDriver("driver", true);
      const own = await ok("POST", "/v1/passes", driver, { unit_id: 1, guest_name: "Cousin", visit_date: inDays(8) });
      for (const work of ["driver", "domestic_staff"]) {
        await setDriver(work, true);
        assert.deepEqual(await seen(driver), [own.id]);
        assert.equal((await ok("GET", `/v1/passes/${own.id}`, driver)).share_code, own.share_code);
        await closed(family.id);
      }
      for (const who of ["driver", "domestic_staff", "family"]) {
        await setDriver(who, false);
        assert.deepEqual(await seen(driver), [], who);
        await closed(family.id); await closed(own.id);
      }
      await setDriver("family", true);
      assert.ok((await seen(driver)).includes(family.id)); // the family shares its passes
      assert.ok((await seen(omar)).includes(own.id));      // and the owner sees the driver's
      assert.equal((await sql("SELECT status FROM guest_passes WHERE id = $1", [family.id]))[0].status, "active");
    } finally { await setDriver("driver", true); }
  });
});

describe("hostile input", () => {
  let token: string;
  beforeEach(async () => { token = await relative(); });
  const evil = ["1 OR 1=1", "1;DROP TABLE users", "1' UNION SELECT 1--", "-1", "0", "1e3", "٣", "%00", "99999999999999999999", "../1", "NaN"];
  test("in the address", async () => {
    for (const r of routes.filter((x) => x.path.includes("[id]"))) for (const [i, v] of evil.entries()) {
      if (i === 0) token = await relative();
      const { status } = await call(r.method, r.path.replace("[id]", encodeURIComponent(v)), { token, body: r.method === "GET" ? undefined : {} });
      assert.ok(r.path.startsWith("/v1/dash") ? status === 401 : [400, 404, 422].includes(status), `${r.method} ${r.path} ${v}: ${status}`); // a resident is nobody on the dashboard
    }
    for (const v of evil) assert.equal((await call("GET", `/v1/passes?unit_id=${encodeURIComponent(v)}`, { token: token })).status, 422, v);
    assert.equal((await call("GET", "/v1/passes?unit_id=1&unit_id=2&admin=1", { token: token })).status, 422);
  });
  test("SQL in text is only text", async () => {
    const name = "Robert'); DROP TABLE guest_passes;--";
    assert.equal((await ok("POST", "/v1/passes", token, { unit_id: 1, guest_name: name, visit_date: inDays(6) })).guest_name, name);
  });
  test("fields that aren't theirs are refused", async () => {
    const pass = { unit_id: 1, guest_name: "Ali", visit_date: inDays(7) };
    for (const extra of [{ status: "entered" }, { created_by: 2 }, { compound_id: 2 }, { residency_id: 2 }, { share_code: "x".repeat(30) }, { __proto__x: 1 }]) {
      assert.equal((await call("POST", "/v1/passes", { token: token, body: { ...pass, ...extra } })).status, 422, JSON.stringify(extra));
    }
    assert.equal((await call("PATCH", "/v1/me", { token: token, body: { mobile: "+201000000066" } })).status, 422);
    assert.equal((await call("POST", "/v1/posts", { token: token, body: { unit_id: 1, language: "en", title: "Hi", body: "Yo", kind: "announcement" } })).status, 422);
  });
  test("wrong shapes, hidden characters and big bodies", async () => {
    const send = (guest_name: unknown) => call("POST", "/v1/passes", { token: token, body: { unit_id: 1, guest_name, visit_date: inDays(7) } });
    for (const v of [null, 5, {}, ["a"], "", " ", "a\u0000b", "a\nb", "\u202Egnp", "x".repeat(101)]) assert.equal((await send(v)).status, 422, JSON.stringify(v));
    assert.equal((await send("x".repeat(40_000))).status, 413);
    assert.equal((await call("POST", "/v1/passes", { token: token, raw: "{", headers: { "content-type": "application/json" } })).status, 400);
    assert.equal((await call("POST", "/v1/passes", { token: token, raw: "[".repeat(30_000), headers: { "content-type": "application/json" } })).status, 400);
  });
  test("files: only real photos and PDFs, without the location", async () => {
    for (const bad of ["<svg onload=alert(1)>", "<html><script>", "MZ\x90", "", "GIF89a"]) assert.equal((await upload(token, Buffer.from(bad))).status, 415, bad);
    assert.equal((await upload(token, JPEG.subarray(0, 20))).status, 422);
    const exif = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from("49492a000800000001001201030001000000060000000000000", "hex"), Buffer.from("GPS 30.0444,31.2357")]);
    const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
    const photo = Buffer.concat([JPEG.subarray(0, 2), app1, JPEG.subarray(2), Buffer.from("hidden video with location")]);
    const saved = await upload(token, photo);
    const back = (await call("GET", `/v1/files/${saved.json.id}`, { token: token })).bytes;
    assert.ok(!back.includes("GPS") && !back.includes("hidden") && back.includes("Exif"));
    assert.equal(back.readUInt16BE(2 + 2 + 2 + 6 + 8 + 2 + 8), 6); // still the right way up
    assert.equal((await call("POST", "/v1/files", { token: token, raw: new Uint8Array(15 * 1024 * 1024 + 1) })).status, 413);
  });
});

describe("limits and answers", () => {
  // 50 at a time: macOS queues 128 new connections and drops the rest
  const flood = async <T,>(calls: number, one: () => Promise<T>) => {
    const answers: T[] = [];
    while (answers.length < calls) answers.push(...await Promise.all(Array.from({ length: Math.min(50, calls - answers.length) }, one)));
    return answers;
  };
  test("too many calls are stopped", async () => {
    const guesses = await flood(500, () => call("GET", `/v1/shared-passes/${"b".repeat(43)}`, { ip: "2001:db8:1:2::1" }));
    const stopped = guesses.filter((r) => r.status === 429).length;
    assert.ok(stopped >= (env.ON_CLOUDFLARE ? 100 : 140), `stopped ${stopped}`);
    if (!env.ON_CLOUDFLARE) assert.equal((await call("GET", `/v1/shared-passes/${"b".repeat(43)}`, { ip: "2001:db8:1:2:ffff::9" })).status, 429); // same home, other address
  });
  test("one busy Wi-Fi doesn't stop residents from signing in or staying signed in", async () => {
    const ip = "10.8.8.8";
    const phone = (await logIn("+201000000003", PASSWORD, { ip })).json;
    const renewals = await flood(400, () => call("POST", "/v1/auth/refresh", { ip, body: { refresh_token: phone.refresh_token } }));
    assert.deepEqual([...new Set(renewals.map((r) => r.status))], [200]);
    // 60 neighbours with the same password as Bob
    const neighbours = await sql("INSERT INTO users (mobile, password_hash) SELECT '+2011000000' || g, password_hash FROM users, generate_series(10, 69) g WHERE mobile = '+201000000003' RETURNING mobile");
    const signedIn = await flood(60, () => logIn(neighbours.pop()!.mobile, PASSWORD, { ip }));
    assert.deepEqual([...new Set(signedIn.map((r) => r.status))], [200]);
    assert.equal((await sql("SELECT failed FROM password_failures WHERE scope = $1", [`ip:${ip}`]))[0].failed, 0);
  });
  test("a network that tries wrong passwords on many people is stopped, and right ones don't count", async () => {
    const ip = "10.8.8.9", wrongOnes = async () => (await sql("SELECT failed FROM password_failures WHERE scope = $1", [`ip:${ip}`]))[0].failed;
    assert.equal((await logIn("+201000000003", "Wrong gate 1", { ip })).status, 422);
    assert.equal((await logIn("+201000000003", PASSWORD, { ip })).status, 200);
    assert.equal(await wrongOnes(), 1);
    await sql("UPDATE password_failures SET failed = 300 WHERE scope = $1", [`ip:${ip}`]);
    assert.equal((await logIn("+201000000004", PASSWORD, { ip })).json.error.code, "too_many_passwords");
    assert.equal((await logIn("+201000000004")).status, 200); // from another network
  });
  test("one person can't flood the API from many places", async () => {
    const token = await relative();
    const calls = await flood(300, () => call("GET", "/v1/me", { token }));
    assert.ok(calls.filter((r) => r.status === 429).length >= (env.ON_CLOUDFLARE ? 100 : 60));
  });
  test("an app that is too old hears only that, before anything else", async () => {
    const from = (app: string, method = "GET", path = "/v1/me") => call(method, path, { token: nada, headers: { "x-gatex-app": app }, body: method === "GET" ? undefined : {} });
    for (const r of [await from("ios/1.9.9"), await from("ios/1.2.0"), await from("ios/0.99.99"), await from("ios/1.0.0", "POST", "/v1/auth/refresh")]) {
      assert.equal(r.status, 426);
      assert.equal(r.json.error.code, "update_required");
    }
    // As new or newer, no version, rubbish, and Android, whose setting has a typing mistake here
    for (const app of ["ios/1.10.0", "ios/1.10.1", "ios/2.0.0", "", "ios", "ios/x", "web/0.0.1", "android/0.0.1"]) assert.equal((await from(app)).status, 200, app);
  });
  test("every answer has the safety headers", async () => {
    for (const r of [await call("GET", "/v1/me", { token: nada }), await call("GET", "/v1/me")]) {
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      assert.ok(r.headers.get("x-request-id") && !r.headers.get("x-powered-by"));
    }
  });
  test("an unexpected error tells the caller nothing", async () => {
    await sql("ALTER FUNCTION open_compounds() RENAME TO hidden_away");
    const r = await call("GET", "/v1/compounds", { token: eve });
    await sql("ALTER FUNCTION hidden_away() RENAME TO open_compounds");
    assert.deepEqual([r.status, r.json.error], [500, { code: "server_error" }]);
  });
  test("the log has no numbers, names, codes or tokens", async () => {
    const log = readFileSync(env.API_LOG, "utf8").split("\n").filter((l) => l.startsWith("{")).join("\n"); // our lines only
    assert.ok(log.includes('"path"'));
    for (const secret of [/\+?2010{6}/, /Omar|Robert|Laila/, /eyJ[\w-]{10}/, /[\w-]{43}/, new RegExp(env.JWT_KEY)]) assert.doesNotMatch(log.replace(/"request_id":"[^"]+"/g, ""), secret);
  });
});

describe("an account that exists", () => {
  test("signing up never replaces its password, only asking for a new one does", async () => {
    const s = await signIn("+201000000002");
    await newCodes();
    const again = await register({ mobile: "+201000000002", code: await codeFor("+201000000002"), password: "another-Gate-552", reset: false });
    assert.deepEqual([again.status, again.json.error.code, again.json.access_token], [409, "account_exists", undefined]);
    assert.equal((await logIn("+201000000002")).status, 200); // the same password
    assert.equal((await logIn("+201000000002", "another-Gate-552")).status, 422);
    const kept = await call("POST", "/v1/auth/refresh", { body: { refresh_token: s.refresh_token } });
    assert.equal(kept.status, 200); // and still signed in
    assert.equal((await register({ mobile: "+201000000002", code: "000000", reset: undefined })).status, 422); // the app has to say which it is
  });
  test("a wrong code doesn't tell whether the number has an account", async () => {
    await newCodes();
    const known = await register({ mobile: "+201000000002", code: wrong(await codeFor("+201000000002")), reset: false });
    const unknown = await register({ mobile: "+201000000088", code: wrong(await codeFor("+201000000088")), reset: false });
    assert.deepEqual([known.status, known.json.error], [unknown.status, unknown.json.error]);
  });
  test("a new number can sign up", async () => {
    await newCodes();
    assert.equal((await register({ mobile: "+201000000089", code: await codeFor("+201000000089"), reset: false })).status, 200);
  });
});

describe("changing the sign-in number and leaving", () => {
  test("needs a code from the new number and the current one, then every phone signs in again", async () => {
    const s = await signIn("+201000000002");
    const post = (body: object, token = s.access_token) => call("POST", "/v1/me/sign-in-number", { token, body });
    const confirm = async (new_mobile: string, token = s.access_token) => {
      await ok("POST", "/v1/me/code", token, { use: "new_sign_in_number", mobile: new_mobile }, 200);
      return post({ method: "new_code", new_mobile, code: sent[new_mobile] }, token);
    };
    const old = async () => { await newCodes(); await ok("POST", "/v1/me/code", s.access_token, { use: "old_sign_in_number" }, 200); return sent["+201000000002"]; };
    const same = async () => assert.equal((await ok("GET", "/v1/me", s.access_token)).mobile, "+201000000002");

    // The current number alone is not enough: a typing mistake would give the account to a stranger
    let code = await old();
    assert.equal((await post({ method: "old_code", new_mobile: "+201000000022", code })).status, 422);
    assert.equal((await post({ method: "old_code", new_mobile: "+201000000022", proof: `${Math.floor(Date.now() / 1000)}.${"x".repeat(43)}`, code })).json.error.code, "confirm_new_number");
    await ok("POST", "/v1/me/code", s.access_token, { use: "new_sign_in_number", mobile: "+201000000022" }, 200);
    assert.equal((await post({ method: "new_code", new_mobile: "+201000000022", code: wrong(sent["+201000000022"]) })).json.error.code, "wrong_code");
    await same();

    await newCodes(); // the new number already belongs to somebody
    const taken = await confirm("+201000000003");
    assert.deepEqual([taken.status, taken.json.error.code], [409, "number_has_account"]);

    await newCodes();
    const { proof } = (await confirm("+201000000022")).json;
    const [at, seal] = proof.split(".");
    const theirs = (await confirm("+201000000023", bob)).json.proof;
    code = await old();
    for (const bad of [{ proof, new_mobile: "+201000000024" }, { proof: `${Number(at) + 1}.${seal}`, new_mobile: "+201000000022" }, { proof: theirs, new_mobile: "+201000000023" }])
      assert.equal((await post({ method: "old_code", ...bad, code })).json.error.code, "confirm_new_number"); // another number, a later time, another person
    const change = (code: string) => post({ method: "old_code", new_mobile: "+201000000022", proof, code });
    assert.equal((await change(wrong(code))).json.error.code, "wrong_code");
    await newCodes();
    await ok("POST", "/v1/me/code", s.access_token, { use: "delete_account" }, 200);
    assert.equal((await change(sent["+201000000002"])).json.error.code, "wrong_code"); // a code for something else
    await same();

    // Somebody was invited with that number, and a code has now reached it
    await sql("INSERT INTO unit_members (compound_id, unit_id, residency_id, role, relationship, status, full_name, contract_mobile, added_by_user_id, approved_at) SELECT compound_id, unit_id, residency_id, 'household', 'family', 'active', 'Invited', '+201000000022', user_id, now() FROM unit_members WHERE user_id = 1 AND status = 'active' LIMIT 1");
    assert.equal((await change(await old())).status, 204);
    assert.equal((await call("POST", "/v1/auth/refresh", { body: { refresh_token: s.refresh_token } })).status, 401);
    assert.equal((await logIn("+201000000002")).status, 422); // the old number no longer opens the account
    const back = await logIn("+201000000022"); // the new one does, with the same password
    const home = await ok("GET", "/v1/me", back.json.access_token);
    assert.equal(home.id, 2);
    assert.ok(home.units.some((u: any) => u.full_name === "Invited"));
  });
  test("an ID check only starts a request", async () => {
    await newCodes();
    await ok("POST", "/v1/me/code", bob, { use: "new_sign_in_number", mobile: "+201000000033" }, 200);
    const id_file_id = (await upload(bob, JPEG)).json.id;
    assert.equal((await ok("POST", "/v1/me/sign-in-number", bob, { method: "id_check", new_mobile: "+201000000033", code: sent["+201000000033"], id_file_id }, 200)).next, "wait_for_management");
    assert.equal((await ok("GET", "/v1/me", bob)).mobile, "+201000000003");
    const { change } = await ok("GET", "/v1/me/sign-in-number", bob);
    assert.equal((await call("DELETE", `/v1/me/sign-in-number?id=${change.id}`, { token: eve })).status, 403);
    await ok("DELETE", `/v1/me/sign-in-number?id=${change.id}`, bob, undefined, 204);
  });
  test("deleting the account needs a code and ends access at once", async () => {
    await newCodes();
    assert.equal((await call("DELETE", "/v1/me", { token: eve, body: { code: "000000" } })).status, 422);
    await ok("POST", "/v1/me/code", eve, { use: "delete_account" }, 200);
    await ok("DELETE", "/v1/me", eve, { code: sent["+201000000005"] }, 204);
    assert.equal((await call("GET", "/v1/me", { token: eve })).status, 401); // the token itself is still in date
    assert.equal((await call("GET", "/v1/compounds", { token: eve })).status, 401);
  });
});
