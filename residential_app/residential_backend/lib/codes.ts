import { randomInt, timingSafeEqual } from "node:crypto";
import { key, setting } from "./config";
import { hmac } from "./crypto";
import { asSignIn } from "./db";
import { ApiError } from "./errors";

export type Purpose = "sign_in" | "login_old" | "login_new" | "contract_mobile";
export type Channel = "whatsapp" | "sms";
type Sender = (mobile: string, code: string, language: "en" | "ar") => Promise<void>;

interface CodeFor {
  mobile: string;
  purpose: Purpose;
  /** Who asked and what for. A code only works for exactly that. */
  use?: string;
}

/** The database keeps only this. Without CODE_KEY nobody can work the code back out of it. */
const hashOf = ({ mobile, purpose, use = "" }: CodeFor, code: string) => hmac(key("CODE_KEY"), [purpose, mobile, use, code].join("|"));

const whatsapp: Sender = async (mobile, code, language) => {
  const text = { type: "text", text: code };
  const response = await fetch(`${setting("WHATSAPP_API_URL")}/${setting("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${setting("WHATSAPP_TOKEN")}` },
    body: JSON.stringify({
      messaging_product: "whatsapp", recipient_type: "individual", to: mobile.slice(1), type: "template",
      template: {
        name: setting("WHATSAPP_TEMPLATE"), language: { code: language },
        components: [{ type: "body", parameters: [text] }, { type: "button", sub_type: "url", index: "0", parameters: [text] }],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`whatsapp_${response.status}`);
};

/** Only while developing (`npm run dev`) and before WhatsApp is set up. A production build doesn't contain it. */
const terminal: Sender = async (_mobile, code) => console.info(`\n  Sign-in code: ${code}\n`);

function sender(channel: Channel): Sender | undefined {
  if (process.env.NODE_ENV === "development" && !process.env.WHATSAPP_TOKEN) return terminal;
  if (channel === "whatsapp") return whatsapp;
  //comment: The SMS backup does nothing, if WhatsApp is down nobody can sign up or reset a password ~AbdoHe
  return undefined; // SMS: add the company's sender here once it is chosen. Only for +20 numbers.
}

export async function sendCode(input: CodeFor & { channel: Channel; network: string; language: "en" | "ar" }): Promise<void> {
  const channels: Channel[] = input.channel === "whatsapp" ? ["whatsapp", "sms"] : ["sms"]; // SMS is the backup
  for (const channel of channels) {
    const send = sender(channel);
    if (!send || (channel === "sms" && !input.mobile.startsWith("+20"))) continue;
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    // Counts it against today's limits first. When a limit is reached this fails and nothing is sent.
    const [row] = await asSignIn((db) =>
      db<{ id: number }>("SELECT create_otp($1, $2, $3, $4, $5) AS id", [channel, input.mobile, input.purpose, hashOf(input, code), input.network]));
    try {
      return await send(input.mobile, code, input.language);
    } catch (error) {
      console.error(JSON.stringify({ event: "code_not_sent", channel, reason: (error as Error).message.slice(0, 40) }));
      await asSignIn((db) => db("SELECT otp_not_sent($1)", [row.id]));
    }
  }
  throw new ApiError(503, "code_not_sent");
}

const wrongCode = () => new ApiError(422, "wrong_code", ["code"]);

export async function requireCode(input: CodeFor, code: string): Promise<void> {
  // Its own transaction: a wrong try is saved even though the request fails.
  const [row] = await asSignIn((db) => db<{ ok: boolean }>("SELECT verify_otp($1, $2, $3) AS ok", [input.mobile, input.purpose, hashOf(input, code)]));
  if (!row.ok) throw wrongCode();
}

const PROOF_SECONDS = 15 * 60;
const proofOf = (userId: number, oldMobile: string, newMobile: string, at: number) =>
  hmac(key("CODE_KEY"), ["new_number_proof", userId, oldMobile, newMobile, at].join("|")).toString("base64url");

/** Says that this person entered the code sent to their new number. Only for that person, from that number to that number. */
export function proveNewNumber(userId: number, oldMobile: string, newMobile: string): string {
  const at = Math.floor(Date.now() / 1000);
  return `${at}.${proofOf(userId, oldMobile, newMobile, at)}`;
}

/** When the new number was confirmed, in Unix seconds. */
export function requireProof(proof: string, userId: number, oldMobile: string, newMobile: string): number {
  const at = Number(proof.split(".")[0]);
  const right = timingSafeEqual(Buffer.from(proof), Buffer.from(`${at}.${proofOf(userId, oldMobile, newMobile, at)}`));
  if (!right || at < Date.now() / 1000 - PROOF_SECONDS) throw new ApiError(422, "confirm_new_number", ["proof"]);
  return at;
}

/** Creates the account and saves its password. Only with `reset` may it replace the password of an account that exists. The slow `seal` runs only after a right code. */
export async function registerWithCode(mobile: string, code: string, language: "en" | "ar", reset: boolean, seal: () => Promise<Buffer>): Promise<number> {
  const input: CodeFor = { mobile, purpose: "sign_in" };
  await requireCode(input, code);
  const sealed = await seal();
  const [row] = await asSignIn((db) =>
    db<{ id: number | null }>("SELECT register_with_code($1, $2, $3, $4, $5) AS id", [mobile, hashOf(input, code), language, sealed, reset]));
  if (!row.id) throw wrongCode();
  return row.id;
}
