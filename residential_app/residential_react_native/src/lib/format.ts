import { useSettings } from './settings';
import { ltr } from './words';

/** Days travel as "2026-12-08". Noon UTC is the same day everywhere we format it in UTC. */
const asDate = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`);
export const addDays = (day: string, n: number) => new Date(asDate(day).getTime() + n * 864e5).toISOString().slice(0, 10);
export const weekday = (day: string) => asDate(day).getUTCDay();
export const dayIn = (timezone: string, at: Date = new Date()) => {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
};
export const daysBetween = (from: string, to: string) => Math.round((asDate(to).getTime() - asDate(from).getTime()) / 864e5);
export const maskMobile = (mobile: string) => (mobile.startsWith('+20') && mobile.length === 13 ? `+20 ${mobile.slice(3, 6)} *** ${mobile.slice(-4)}` : mobile);
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((x) => [...x][0] ?? '').join('').toUpperCase();
export const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** The iPhone writes Arabic dates with ٠-٩ whatever is asked. The app uses 0-9 everywhere. */
const digits = (text: string) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));

export function useFormat(timezone = 'Africa/Cairo') {
  const { language, t } = useSettings();
  const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
  const on = (day: string, options: Intl.DateTimeFormatOptions) => digits(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(asDate(day)));
  const at = (time: string, options: Intl.DateTimeFormatOptions) => digits(new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options }).format(new Date(time)));
  const today = dayIn(timezone);

  const near = (day: string) => ({ [today]: t.today, [addDays(today, 1)]: t.tomorrow, [addDays(today, -1)]: t.yesterday })[day.slice(0, 10)];
  const date = (day: string) => on(day, { weekday: 'long', month: 'short', day: 'numeric' });
  const clock = (time: string) => at(time, { hour: 'numeric', minute: '2-digit' });
  /** "18:00:00" → "6 PM", and 90 minutes later "7:30 PM" */
  const hour = (start: string, plus = 0) => {
    const all = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + plus, h = Math.floor(all / 60), m = all % 60;
    return digits(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: 'numeric', ...(m ? { minute: '2-digit' } : {}) }).format(new Date(Date.UTC(2000, 0, 1, h, m))));
  };
  return {
    today, date, clock, hour,
    day: (day: string) => near(day) ?? date(day),
    /** Inside a sentence: "tomorrow", "on Friday, Jan 1" */
    fromDay: (day: string) => near(day)?.toLowerCase() ?? (language === 'ar' ? date(day) : `on ${date(day)}`),
    shortDate: (day: string) => on(day, { month: 'short', day: 'numeric' }),
    longDate: (day: string) => on(day, { day: 'numeric', month: 'long', year: 'numeric' }),
    weekday: (day: string) => on(day, { weekday: 'short' }),
    monthDay: (day: string) => String(Number(day.slice(8, 10))),
    month: (day: string) => on(day, { month: 'short' }),
    monthName: (day: string) => on(day, { month: 'long' }),
    monthYear: (day: string) => on(day, { month: 'long', year: 'numeric' }),
    hours: (start: string, minutes: number) => `${hour(start)} – ${hour(start, minutes)}`,
    /** "Today, 9:12 AM" */
    moment: (time: string) => {
      const day = dayIn(timezone, new Date(time));
      return `${near(day) ?? on(day, { weekday: 'short', month: 'short', day: 'numeric' })}${language === 'ar' ? '،' : ','} ${clock(time)}`;
    },
    ago: (time: string) => {
      const minutes = Math.round((Date.now() - new Date(time).getTime()) / 60_000);
      if (minutes < 1) return t.justNow;
      if (minutes < 60) return t.minutesAgo(minutes);
      if (minutes < 24 * 60) return t.hoursAgo(Math.round(minutes / 60));
      const days = daysBetween(dayIn(timezone, new Date(time)), today);
      return days <= 1 ? t.yesterday : days < 7 ? t.daysAgo(days) : on(dayIn(timezone, new Date(time)), { month: 'short', day: 'numeric' });
    },
    money: (amount: string | number, currency: string) => {
      const n = Number(amount);
      const number = new Intl.NumberFormat('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
      return language === 'ar' ? `${number} ${currency === 'EGP' ? 'ج.م' : currency}` : `${currency} ${number}`;
    },
    /** Joins with the comma of the language. */
    list: (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(language === 'ar' ? '، ' : ', '),
    pick: <T extends object>(item: T, key: string) => {
      const both = item as Record<string, string | null>;
      return both[`${key}_${language}`] ?? both[`${key}_${language === 'ar' ? 'en' : 'ar'}`] ?? '';
    },
    mobile: (mobile: string) => ltr(maskMobile(mobile)),
  };
}
