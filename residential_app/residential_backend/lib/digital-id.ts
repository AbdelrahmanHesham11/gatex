import { randomBytes } from "node:crypto";
import { key } from "./config";
import { decrypt, encrypt, hmac } from "./crypto";
import type { Db } from "./db";

const SECONDS = 60;

/** What the QR shows. The gate's check repeats the same sum, so a screenshot is useless a minute later. */
export function codeAt(secret: Buffer, memberId: number, step: number): string {
  const claim = `D1.${memberId}.${step}`;
  return `${claim}.${hmac(secret, claim).toString("base64url").slice(0, 22)}`;
}

/** This minute's code and the next one, so the QR doesn't go blank between two calls. The secret never leaves the server. */
export async function digitalId(db: Db, memberId: number) {
  const read = () => db<{ secret: Buffer }>("SELECT secret FROM digital_ids WHERE member_id = $1", [memberId]);
  let [row] = await read();
  if (!row) {
    await db("INSERT INTO digital_ids (member_id, secret) VALUES ($1, $2) ON CONFLICT DO NOTHING", [memberId, encrypt(key("DIGITAL_ID_KEY"), randomBytes(32))]);
    [row] = await read();
  }
  const secret = decrypt(key("DIGITAL_ID_KEY"), row.secret);
  const step = Math.floor(Date.now() / 1000 / SECONDS);
  return [step, step + 1].map((s) => ({
    code: codeAt(secret, memberId, s),
    from: new Date(s * SECONDS * 1000),
    until: new Date((s + 1) * SECONDS * 1000),
  }));
}
