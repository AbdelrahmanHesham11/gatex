import pg from "pg";
import { binding, key, onCloudflare, setting } from "./config";
import { hmac } from "./crypto";

/** Values always go in `values`, never inside `text`. */
export type Db = <Row = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<Row[]>;
type Account = "DB_AUTH" | "DB_APP" | "DB_DASH";

const readers: Record<number, (value: string) => unknown> = {
  20: Number, // bigint ids stay far below the largest exact number
  1082: String, // a date is a calendar day: no time zone may move it
};
const types = {
  getTypeParser: ((oid: number, format?: "text") => readers[oid] ?? pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
};

const pools: Partial<Record<Account, pg.Pool>> = {};

async function connect(account: Account): Promise<{ client: pg.ClientBase; close: (broken: boolean) => Promise<void> }> {
  if (onCloudflare()) {
    // A Worker may not share a connection between requests. Hyperdrive keeps the real pool.
    const client = new pg.Client({ connectionString: binding(account)!.connectionString, types });
    client.on("error", () => {}); // a lost connection also fails the query that is running, and that one is handled
    await client.connect();
    return { client, close: () => client.end() };
  }
  if (!pools[account]) {
    pools[account] = new pg.Pool({ connectionString: setting(`${account}_URL`), max: 10, types });
    pools[account].on("error", () => console.error(JSON.stringify({ event: "database_connection_lost", account })));
  }
  const client = await pools[account].connect();
  return { client, close: async (broken) => client.release(broken) };
}

async function transaction<T>(account: Account, actor: string, work: (db: Db) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { client, close } = await connect(account);
    let broken = false;
    try {
      await client.query("BEGIN");
      // `true` = only until this transaction ends, so the next request on this connection starts as nobody
      await client.query("SELECT set_config('app.actor', $1, true)", [actor]);
      const result = await work(async (text, values) => (await client.query(text, values)).rows);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => { broken = true; });
      const { code } = error as { code?: string };
      if (attempt === 1 && (code === "40P01" || code === "40001")) continue; // two requests waited for each other
      throw error;
    } finally {
      await close(broken);
    }
  }
}

/** Signing in only. This account can't read homes, passes or files. */
export const asSignIn = <T>(work: (db: Db) => Promise<T>) => transaction("DB_AUTH", "", work);

/** Nobody: every table is empty. Only for the shared pass page. */
export const asNobody = <T>(work: (db: Db) => Promise<T>) => transaction("DB_APP", "", work);

/** A signed-in resident. The database checks the signature and shows only this person's rows. */
export const asUser = <T>(userId: number, work: (db: Db) => Promise<T>) => transaction("DB_APP", signed("user", userId), work);

/** An employee on the dashboard. The database shows only their own compound. */
export const asStaff = <T>(staffId: number, work: (db: Db) => Promise<T>) => transaction("DB_DASH", signed("staff", staffId), work);

function signed(kind: "user" | "staff", id: number): string {
  const claim = `${kind}:${id}:${Math.floor(Date.now() / 1000) + 60}`;
  return `${claim}:${hmac(key("ACTOR_KEY"), claim).toString("hex")}`;
}
