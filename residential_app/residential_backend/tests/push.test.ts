import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import pg from "pg";

const env = process.env as Record<string, string>;
const db = new pg.Client(env.TEST_DB_URL);
const sql = async (text: string, values?: unknown[]) => (await db.query(text, values)).rows;
const token = (name: string) => `ExponentPushToken[${name.padEnd(12, "x")}]`;

// ---- a pretend Expo
interface Message { to: string; title: string; body?: string; priority: string; data: { link: string } }
let sent: Message[] = [], calls = 0, mode: "ok" | "down" | "unauthorized" = "ok", receipts: Record<string, unknown> = {};
const GONE = token("gone"), FOREIGN = token("foreign");
const expo = createServer((req, res) => {
  let text = "";
  req.on("data", (d) => (text += d)).on("end", () => {
    const answer = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    calls++;
    const body = JSON.parse(text);
    if (mode === "unauthorized" || req.headers.authorization !== "Bearer expo-test") return answer(400, { errors: [{ code: "UNAUTHORIZED" }] });
    if (mode === "down") return answer(503, {});
    if (req.url === "/getReceipts") return answer(200, { data: Object.fromEntries(body.ids.map((id: string) => [id, receipts[id] ?? { status: "ok" }])) });
    if (body.length > 100) return answer(400, { errors: [{ code: "PUSH_TOO_MANY_NOTIFICATIONS" }] });
    const foreign = body.filter((m: Message) => m.to === FOREIGN);
    if (foreign.length && foreign.length < body.length) {
      return answer(400, { errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", details: { "@gatex/resident": body.filter((m: Message) => m.to !== FOREIGN).map((m: Message) => m.to), "@evil/app": [FOREIGN] } }] });
    }
    answer(200, { data: body.map((m: Message) => {
      if (m.to === GONE) return { status: "error", details: { error: "DeviceNotRegistered" } };
      sent.push(m);
      return { status: "ok", id: `ticket-${sent.length}-${calls}` };
    }) });
  });
});
async function run(job: "minute" | "hour" | "day") {
  if (!env.ON_CLOUDFLARE) return void await promisify(execFile)("node", ["--no-warnings", "scripts/jobs.mts", job]);
  const cron = { minute: "* * * * *", hour: "5 * * * *", day: "10 22 * * *" }[job];
  const r = await fetch(`${env.API_URL}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(cron)}`);
  assert.equal(r.status, 200, await r.text());
}
const phone = (user: number, name: string) => sql("INSERT INTO app_devices (user_id, refresh_hash, push_token, expires_at) VALUES ($1, sha256($2::bytea), $3, now() + interval '1 day')", [user, name, token(name)]);
const note = (user: number, title: string) => sql("INSERT INTO notifications (user_id, compound_id, topic, title) VALUES ($1, 1, 'news', $2)", [user, title]);

before(async () => {
  await db.connect();
  await sql("SELECT set_config('timezone', 'Africa/Cairo', false)");
  await new Promise<void>((r) => expo.listen(Number(env.EXPO_PORT), "127.0.0.1", r));
});
beforeEach(async () => {
  [sent, calls, mode, receipts] = [[], 0, "ok", {}];
  await sql("DELETE FROM app_devices"); // and their pushes
  await sql("DELETE FROM notifications");
  await sql("UPDATE users SET language = 'en'");
  await phone(1, "omar");
  await phone(2, "nada");
});
after(async () => { expo.close(); await db.end(); });

const PASS = "INSERT INTO guest_passes (share_code, compound_id, unit_id, created_by, guest_name, visit_date) VALUES (gen_random_uuid(), 1, 1, 1, 'Sara', (now() AT TIME ZONE 'Africa/Cairo')::date) RETURNING id, share_code";

test("a guest arrives: the right person's phone, once, in their language", async () => {
  await sql("UPDATE users SET language = 'ar' WHERE id = 1");
  const [pass] = await sql(PASS);
  await sql("SELECT scan_guest_pass($1, 1, 4)", [pass.share_code]);
  await Promise.all([run("minute"), run("minute"), run("minute")]); // three jobs at the same moment
  await run("minute");
  assert.deepEqual(sent.map((m) => [m.to, m.title, m.priority, m.data.link]), [[token("omar"), "وصول Sara", "high", `/passes/${pass.id}`]]);
});

test("every event tells the resident", async () => {
  const [{ id: job }] = await sql("INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, description) VALUES (1, 1, 1, 'plumbing', 'Leaking tap') RETURNING id");
  const [{ id: tech }] = await sql("INSERT INTO staff (compound_id, kind, status, full_name, mobile) VALUES (1, 'technician', 'active', 'Hassan', '+201555500099') RETURNING id");
  await sql("UPDATE maintenance_requests SET technician_id = $2, status = 'in_progress' WHERE id = $1", [job, tech]);
  await sql("UPDATE maintenance_requests SET status = 'closed', closed_at = now() WHERE id = $1", [job]);
  const by = "decided_by = 1, decided_at = now()";
  const [{ id: change }] = await sql("INSERT INTO profile_changes (compound_id, user_id, unit_id, field, new_value) VALUES (1, 1, 1, 'name', 'Omar A') RETURNING id");
  await sql(`UPDATE profile_changes SET status = 'approved', ${by} WHERE id = $1`, [change]);
  const [{ id: hh }] = await sql("INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_value) VALUES (1, 4, 'name', 1, 'D') RETURNING id");
  await sql(`UPDATE household_requests SET status = 'rejected', reason_code = 'household.unconfirmed', ${by} WHERE id = $1`, [hh]);
  const [{ id: b }] = await sql("INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time) VALUES (1, 1, 1, 1, current_date + 5, '15:00') RETURNING id");
  await sql("UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = 1, reason_code = 'booking.repairs' WHERE id = $1", [b]);
  const [{ id: own }] = await sql(PASS);
  await sql("UPDATE guest_passes SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [own]); // Omar did this himself: nothing to tell
  const [{ id: post }] = await sql("INSERT INTO posts (compound_id, kind, status, title_en, body_en, author_user_id) VALUES (1, 'neighbour', 'waiting', 'Bike', 'For sale', 1) RETURNING id");
  await sql("UPDATE posts SET status = 'published', published_at = now() WHERE id = $1", [post]);
  await sql("UPDATE posts SET status = 'hidden' WHERE id = $1", [post]);
  const [{ id: fee }] = await sql("SELECT id FROM service_fees WHERE unit_id = 1");
  await sql("INSERT INTO payments (compound_id, service_fee_id, amount, method, status, recorded_by, paid_at) VALUES (1, $1, 500, 'office', 'succeeded', 1, now())", [fee]);
  const [{ id: ask }] = await sql("INSERT INTO access_requests (compound_id, user_id, unit_number, role, full_name) VALUES (1, 2, 'A9', 'owner', 'Nada') RETURNING id");
  await sql("UPDATE access_requests SET status = 'document_needed', needed_document = 'id_card_front' WHERE id = $1", [ask]);
  await sql(`UPDATE access_requests SET status = 'approved', unit_id = 1, ${by} WHERE id = $1`, [ask]); // Nada didn't ask for a push about this
  await run("minute");
  assert.deepEqual(sent.filter((m) => m.to === token("nada")).map((m) => m.title), ["Management needs a document"]);
  assert.deepEqual((await sql("SELECT title FROM notifications WHERE user_id = 2 ORDER BY id")).map((n) => n.title), ["Management needs a document", "Your apartment is approved"]);
  sent = sent.filter((m) => m.to !== token("nada"));
  assert.deepEqual(sent.map((m) => m.title.replace(/\d+/, "N")).sort(), ["Payment received", "Request R-N is done", "Request R-N is in progress", "The change for Driver wasn't approved",
    "Your Pool booking was cancelled", "Your new name is approved", "Your post is published"].sort());
  assert.ok(sent.every((m) => m.to === token("omar")));
});

test("a scheduled post goes out at its time, to its area only, once", async () => {
  const post = "INSERT INTO posts (compound_id, kind, status, title_en, body_en, title_ar, body_ar, author_staff_id, send_notification, publish_at) VALUES (1, 'announcement', 'scheduled', $1, 'b', 'ا', 'ب', 1, true, $2)";
  await sql(post, ["Pool reopens", new Date(Date.now() - 1000)]);
  await sql(post, ["Tomorrow", new Date(Date.now() + 864e5)]);
  await phone(3, "bob"); // another compound
  await run("minute"); await run("minute");
  assert.deepEqual(sent.map((m) => [m.to, m.title]).sort(), [[token("nada"), "Pool reopens"], [token("omar"), "Pool reopens"]]);
});

test("a phone without the app is forgotten, now or from the result later", async () => {
  await phone(1, "gone");
  await note(1, "a");
  await run("minute");
  assert.equal((await sql("SELECT 1 FROM app_devices WHERE push_token = $1", [GONE])).length, 0);
  const [{ ticket_id }] = await sql("SELECT ticket_id FROM push_messages");
  receipts[ticket_id] = { status: "error", details: { error: "DeviceNotRegistered" } };
  await sql("UPDATE push_messages SET next_at = now()"); // 15 minutes later
  await run("minute");
  assert.equal((await sql("SELECT 1 FROM app_devices WHERE push_token = $1", [token("omar")])).length, 0);
  assert.equal((await sql("SELECT 1 FROM push_messages")).length, 0);
});

test("one person's false token can't stop everyone else's pushes", async () => {
  await phone(1, "foreign");
  await note(1, "a"); await note(2, "b");
  await run("minute");
  assert.deepEqual(sent.map((m) => m.to).sort(), [token("nada"), token("omar")]);
  assert.equal((await sql("SELECT 1 FROM app_devices WHERE push_token = $1", [FOREIGN])).length, 0);
});

test("when Expo is down or our key is wrong, nothing is lost", async () => {
  await note(1, "a");
  for (const bad of ["down", "unauthorized"] as const) {
    mode = bad;
    await sql("UPDATE push_messages SET next_at = now()");
    await run("minute");
  }
  assert.equal((await sql("SELECT push_token FROM app_devices WHERE user_id = 1"))[0].push_token, token("omar"));
  mode = "ok";
  await run("minute");
  assert.equal(sent.length, 0); // waits its turn
  await sql("UPDATE push_messages SET next_at = now()");
  await run("minute");
  assert.equal(sent.length, 1);
  await sql("INSERT INTO push_messages (notification_id, device_id, next_at, created_at) SELECT id, (SELECT id FROM app_devices WHERE user_id = 2), now(), now() - interval '2 days' FROM notifications LIMIT 1");
  await run("minute");
  assert.equal(sent.length, 1); // too old to be useful
});

test("2,000 phones at once", async () => {
  await sql("INSERT INTO app_devices (user_id, refresh_hash, push_token, expires_at) SELECT 1, sha256(('many' || g)::bytea), 'ExponentPushToken[many' || lpad(g::text, 8, '0') || ']', now() + interval '1 day' FROM generate_series(1, 2000) g");
  await note(1, "a");
  await run("minute");
  assert.equal(new Set(sent.map((m) => m.to)).size, 2001);
  assert.ok(calls <= 25, `${calls} calls`);
});

test("the night job bills, ends old passes, and keeps the phones quiet until morning", async () => {
  await sql("DELETE FROM payments"); await sql("DELETE FROM service_fees");
  await sql("ALTER TABLE compounds DISABLE TRIGGER USER");
  await sql("UPDATE compounds SET fee_due_day = 28 WHERE id = 1"); // so it bills today, whatever day it is
  await sql("ALTER TABLE compounds ENABLE TRIGGER USER");
  const [{ id }] = await sql(PASS);
  await sql("ALTER TABLE guest_passes DISABLE TRIGGER USER");
  await sql("UPDATE guest_passes SET visit_date = visit_date - 1 WHERE id = $1", [id]);
  await sql("ALTER TABLE guest_passes ENABLE TRIGGER USER");
  await run("day");
  await run("hour");
  assert.equal((await sql("SELECT status FROM guest_passes WHERE id = $1", [id]))[0].status, "missed");
  const billed = (await sql("SELECT extract(day FROM now() AT TIME ZONE 'Africa/Cairo') <= 28 AS yes"))[0].yes;
  const told = await sql("SELECT topic, extract(hour FROM push_at AT TIME ZONE 'Africa/Cairo')::int AS hour FROM notifications WHERE user_id = 1 AND (topic = 'money' OR link = $1) ORDER BY 1", [`/passes/${id}`]);
  assert.deepEqual(told.map((t) => t.topic).sort(), billed ? ["gate", "money"] : ["gate"]);
  for (const t of told) assert.ok(t.hour >= 9 && t.hour <= 21, `${t.hour}`);
  const nobody = await sql("SELECT count(*)::int AS n FROM notifications WHERE topic = 'money' AND user_id = 4");
  assert.equal(nobody[0].n, 0); // a driver isn't billed
});
