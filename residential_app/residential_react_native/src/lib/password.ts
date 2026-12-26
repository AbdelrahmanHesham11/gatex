const COMMON = /^(password|passw0rd|p@ssw0rd|qwerty|qwertyui|qwertyuiop|iloveyou|welcome|abc|abcd|abcdefgh|admin|gatex)[\d!@.]*$/i;
const ROWS = ['01234567890123456789', '98765432109876543210'];

/** The same rules as the backend's lib/passwords.ts, so people hear it before a code is sent. The backend decides. */
export function isEasy(password: string, mobile: string) {
  const digits = password.replace(/\D/g, '');
  const isMobile = digits.length >= 8 && digits.length === password.replace('+', '').length && mobile.endsWith(digits.replace(/^0+/, ''));
  return isMobile || new Set(password).size < 4 || COMMON.test(password) || ROWS.some((row) => row.includes(password));
}
