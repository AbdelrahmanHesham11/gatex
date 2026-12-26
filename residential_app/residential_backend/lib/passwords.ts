import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { key } from "./config";
import { decrypt, encrypt } from "./crypto";
import { asSignIn, type Db } from "./db";
import { ApiError } from "./errors";

// Slow and 16 MB each on purpose, so guessing is expensive. To change the numbers, add a VERSION: old passwords keep theirs.
const VERSION = 1;
const COST = { N: 2 ** 14, r: 8, p: 5 };
const LENGTH = 32;

const slowHash = (password: string, salt: Buffer) => new Promise<Buffer>((done, fail) =>
  scrypt(password.normalize("NFKC"), salt, LENGTH, COST, (error, hash) => (error ? fail(error) : done(hash))));

/** What the database keeps: the hash, encrypted. A copy of the database alone isn't enough to start guessing. */
export async function sealPassword(password: string): Promise<Buffer> {
  const salt = randomBytes(16);
  return encrypt(key("PASSWORD_KEY"), Buffer.concat([Buffer.from([VERSION]), salt, await slowHash(password, salt)]));
}

export async function matches(password: string, sealed: Buffer | null | undefined): Promise<boolean> {
  if (!sealed) {
    await slowHash(password, randomBytes(16)); // the same wait, so the time doesn't tell who has an account
    return false;
  }
  const opened = decrypt(key("PASSWORD_KEY"), sealed);
  if (opened[0] !== VERSION) throw new Error("Unknown password version");
  return timingSafeEqual(await slowHash(password, opened.subarray(1, 17)), opened.subarray(17));
}

const COMMON = /^(password|passw0rd|p@ssw0rd|qwerty|qwertyui|qwertyuiop|iloveyou|welcome|abc|abcd|abcdefgh|admin|gatex)[\d!@.]*$/i;
const ROWS = ["01234567890123456789", "98765432109876543210"];

/** The passwords people try first. */
export function refuseEasy(password: string, mobile: string): void {
  const digits = password.replace(/\D/g, "");
  const isMobile = digits.length >= 8 && digits.length === password.replace("+", "").length && mobile.endsWith(digits.replace(/^0+/, ""));
  if (isMobile || new Set(password).size < 4 || COMMON.test(password) || ROWS.some((row) => row.includes(password))) {
    throw new ApiError(422, "password_too_easy", ["password"]);
  }
}

/** Checks the password, then runs `start` in the same transaction. A new password saved meanwhile stops it. */
export async function signInWithPassword<T>(mobile: string, password: string, network: string, start: (db: Db, userId: number) => Promise<T>): Promise<T> {
  // Counted before looking, in its own transaction, so many guesses at one moment don't get through.
  const [{ ok }] = await asSignIn((db) => db<{ ok: boolean }>("SELECT start_password_check($1, $2) AS ok", [mobile, network]));
  if (!ok) throw new ApiError(429, "too_many_passwords");
  const wrong = () => new ApiError(422, "wrong_password", ["password"]); // the same for an unknown number
  const [user] = await asSignIn((db) => db<{ id: number; password_hash: Buffer | null }>("SELECT id, password_hash FROM users WHERE mobile = $1", [mobile]));
  if (!(await matches(password, user?.password_hash))) throw wrong();
  return asSignIn(async (db) => {
    const [row] = await db<{ ok: boolean }>("SELECT finish_sign_in($1, $2) AS ok", [user.id, user.password_hash]);
    if (!row.ok) throw wrong();
    await db("SELECT clear_password_failures($1, $2)", [mobile, network]);
    return start(db, user.id);
  });
}
