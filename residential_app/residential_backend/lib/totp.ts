import { createHmac, timingSafeEqual } from "node:crypto";

/** Codes of an authenticator app (RFC 6238): 6 digits, a new one every 30 seconds. */
const SECONDS = 30;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** How authenticator apps take the secret. */
export function base32(bytes: Buffer): string {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((five) => LETTERS[parseInt(five.padEnd(5, "0"), 2)]).join("");
}

export function codeAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const start = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(start) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Which 30 seconds this code belongs to, or undefined when it is wrong. One step early or late is fine: clocks differ. */
export function stepOf(secret: Buffer, code: string, now = Date.now()): number | undefined {
  const current = Math.floor(now / 1000 / SECONDS);
  return [current, current - 1, current + 1].find((step) => timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code)));
}
