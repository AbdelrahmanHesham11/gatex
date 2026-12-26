import { setting } from "./config";

/** Only while developing, and before Resend is set up. A production build doesn't contain it. */
const terminal = () => process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY;

/** The link opens the page where an employee chooses a password. The token is after the #, so it never reaches a server log. */
export async function sendPasswordLink(to: string, token: string, purpose: "invite" | "reset", language: "en" | "ar"): Promise<void> {
  const link = `${setting("WEB_URL")}/dashboard/password#${token}`;
  if (terminal()) { console.info(`\n  Password link: ${link}\n`); return; }
  const ar = language === "ar";
  const [subject, text] = purpose === "invite"
    ? ar ? ["دعوة إلى لوحة إدارة GateX", `تمت دعوتك إلى لوحة إدارة الكمبوند على GateX. اختر كلمة المرور من هنا خلال 7 أيام:\n\n${link}`]
      : ["You're invited to the GateX dashboard", `You can now manage your compound on GateX. Choose your password here within 7 days:\n\n${link}`]
    : ar ? ["كلمة مرور جديدة", `اختر كلمة مرور جديدة خلال ساعة:\n\n${link}\n\nلم تطلب ذلك؟ تجاهل هذه الرسالة.`]
      : ["Choose a new password", `Choose a new password within 1 hour:\n\n${link}\n\nDidn't ask for this? Ignore this email.`];
  const response = await fetch(`${process.env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${setting("RESEND_API_KEY")}` },
    body: JSON.stringify({ from: setting("EMAIL_FROM"), to: [to], subject, text }), signal: AbortSignal.timeout(8000),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`email_${response.status}`);
}

/** True when it was sent. The work it belongs to is already saved, so a failure only means "send it again". */
export const trySendPasswordLink = (...args: Parameters<typeof sendPasswordLink>) =>
  sendPasswordLink(...args).then(() => true, (error: Error) => {
    console.error(JSON.stringify({ event: "email_not_sent", reason: error.message.slice(0, 40) }));
    return false;
  });
