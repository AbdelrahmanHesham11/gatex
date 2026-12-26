import pg from "pg";

/** Timed jobs. They have no web address: only Cloudflare's clock (worker.ts) or `npm run jobs` starts them. */
export interface JobSettings {
  databaseUrl: string;
  /** Without it notifications still show in the app, but no phone gets a push. */
  expoToken?: string;
  /** "@owner/slug" of the app on expo.dev */
  expoProject?: string;
  expoUrl?: string;
  /** Times it looks for new pushes within one minute. */
  rounds?: number;
}
export type Job = "minute" | "hour" | "day";

interface Push { notification_id: string; device_id: string; push_token: string; title: string; body: string | null; link: string | null; urgent: boolean }
interface Answer { n: string; d: string; ticket?: string; gone?: boolean }
interface Ticket { status: "ok" | "error"; id?: string; details?: { error?: string } }

const PER_REQUEST = 100; // Expo's limit
const AT_ONCE = 5;
const PAUSE = 10_000;
const log = (event: string, more: object = {}) => console.log(JSON.stringify({ event, ...more }));

export async function runJob(job: Job, settings: JobSettings): Promise<void> {
  const client = new pg.Client({ connectionString: settings.databaseUrl });
  client.on("error", () => {}); // the running query fails too, and that one is reported
  await client.connect();
  const started = Date.now();
  try {
    if (job === "day") await everyNight(client);
    else if (job === "hour") await client.query("SELECT run_hourly_jobs()");
    else await everyMinute(client, settings);
    log("job_done", { job, ms: Date.now() - started });
  } finally {
    await client.end();
  }
}

/** One compound at a time: Hyperdrive stops any single call after 60 seconds. */
async function everyNight(client: pg.Client) {
  await client.query("SELECT ensure_partitions()");
  const { rows } = await client.query<{ id: string }>("SELECT id FROM compounds ORDER BY id");
  let failed = 0;
  for (const { id } of rows) {
    await client.query("SELECT run_compound_day($1)", [id]).catch((e: { code?: string }) => {
      failed++;
      console.error(JSON.stringify({ event: "compound_day_failed", compound: id, code: e.code }));
    });
  }
  await client.query("CALL run_daily_cleanup()");
  if (failed) throw new Error(`The night job failed for ${failed} of ${rows.length} compounds`); // so Cloudflare shows it as failed
}

async function everyMinute(client: pg.Client, settings: JobSettings) {
  await client.query("SELECT publish_due_posts()");
  if (!settings.expoToken || !settings.expoProject) return log("push_not_set_up");
  await checkReceipts(client, settings);
  const rounds = settings.rounds ?? 5; // "Sara arrived" shouldn't wait for the next minute
  for (let round = 1; ; round++) {
    await sendPushes(client, settings);
    if (round >= rounds) return;
    await new Promise((r) => setTimeout(r, PAUSE));
  }
}

class ExpoError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, details?: unknown) {
    super(code);
    [this.status, this.code, this.details] = [status, code, details];
  }
}

async function expo<T>(settings: JobSettings, path: string, body: unknown): Promise<T> {
  const response = await fetch(`${settings.expoUrl ?? "https://exp.host/--/api/v2/push"}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${settings.expoToken}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const answer = await response.json().catch(() => ({})) as { data?: T; errors?: { code?: string; details?: unknown }[] };
  const problem = answer.errors?.[0];
  if (!response.ok || problem || !answer.data) throw new ExpoError(response.status, problem?.code ?? `http_${response.status}`, problem?.details);
  return answer.data;
}

async function sendPushes(client: pg.Client, settings: JobSettings) {
  for (;;) {
    const started = Date.now();
    const { rows } = await client.query<Push>("SELECT * FROM take_pushes($1)", [PER_REQUEST * AT_ONCE]);
    if (!rows.length) return;
    const batches = Array.from({ length: Math.ceil(rows.length / PER_REQUEST) }, (_, i) => rows.slice(i * PER_REQUEST, (i + 1) * PER_REQUEST));
    const results = await Promise.allSettled(batches.map((batch) => sendBatch(settings, batch)));
    const answers = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    if (answers.length) await client.query("SELECT pushes_answered($1)", [JSON.stringify(answers)]);
    log("pushes", { taken: rows.length, sent: answers.filter((a) => a.ticket).length });
    const failed = results.find((r) => r.status === "rejected");
    if (failed) { // they come back by themselves in a minute, so don't press on now
      const e = failed.reason as { code?: string; name?: string };
      console.error(JSON.stringify({ event: "push_failed", reason: e.code ?? e.name }));
      return;
    }
    if (rows.length === PER_REQUEST * AT_ONCE) await new Promise((r) => setTimeout(r, Math.max(0, 1000 - (Date.now() - started)))); // Expo takes 600 a second
  }
}

/** Throws when it is worth trying again later. */
async function sendBatch(settings: JobSettings, batch: Push[]): Promise<Answer[]> {
  if (!batch.length) return [];
  let tickets: Ticket[];
  try {
    tickets = await expo<Ticket[]>(settings, "/send", batch.map((p) => ({
      to: p.push_token, title: p.title.slice(0, 200), body: p.body?.slice(0, 500), sound: "default", channelId: "default",
      priority: p.urgent ? "high" : "default", ttl: p.urgent ? 3600 : 86_400, data: { notification_id: Number(p.notification_id), link: p.link },
    })));
  } catch (error) {
    if (!(error instanceof ExpoError) || error.status !== 400 || error.code === "UNAUTHORIZED") throw error;
    // Something in this batch is wrong. One person's bad token must not hold back everyone else's push.
    const others = Object.entries((error.details ?? {}) as Record<string, unknown>)
      .filter(([project, tokens]) => project !== settings.expoProject && Array.isArray(tokens)).flatMap(([, tokens]) => tokens as string[]);
    if (error.code === "PUSH_TOO_MANY_EXPERIENCE_IDS" && others.length) {
      const [bad, good] = [batch.filter((p) => others.includes(p.push_token)), batch.filter((p) => !others.includes(p.push_token))];
      if (bad.length) return [...bad.map((p) => ({ n: p.notification_id, d: p.device_id, gone: true })), ...(await sendBatch(settings, good))];
    }
    if (batch.length === 1) return [{ n: batch[0].notification_id, d: batch[0].device_id }];
    const half = Math.ceil(batch.length / 2);
    return [...(await sendBatch(settings, batch.slice(0, half))), ...(await sendBatch(settings, batch.slice(half)))];
  }
  return batch.flatMap((p, i): Answer[] => {
    const ticket = tickets[i];
    const base = { n: p.notification_id, d: p.device_id };
    if (ticket?.status === "ok" && ticket.id) return [{ ...base, ticket: ticket.id }];
    const reason = ticket?.details?.error;
    if (reason === "DeviceNotRegistered") return [{ ...base, gone: true }];
    if (!ticket || reason === "MessageRateExceeded") return []; // later
    console.error(JSON.stringify({ event: "push_refused", reason }));
    return [base];
  });
}

async function checkReceipts(client: pg.Client, settings: JobSettings) {
  const { rows } = await client.query<{ id: string }>("SELECT take_receipts(1000) AS id");
  if (!rows.length) return;
  try {
    const receipts = await expo<Record<string, Ticket>>(settings, "/getReceipts", { ids: rows.map((r) => r.id) });
    const gone: string[] = [], done: string[] = [];
    for (const [id, r] of Object.entries(receipts)) {
      const reason = r.status === "error" ? r.details?.error ?? "unknown" : undefined;
      (reason === "DeviceNotRegistered" ? gone : done).push(id);
      if (reason && reason !== "DeviceNotRegistered") console.error(JSON.stringify({ event: "push_not_delivered", reason })); // InvalidCredentials: run `eas credentials`
    }
    await client.query("SELECT receipts_answered($1, $2)", [done, gone]);
  } catch (error) {
    console.error(JSON.stringify({ event: "receipts_failed", reason: (error as { code?: string; name?: string }).code ?? (error as Error).name }));
  }
}
