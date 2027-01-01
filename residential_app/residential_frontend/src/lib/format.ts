import { useMe } from './me';
import { useLook } from './language';

/** Dates in the compound's own time, wherever the computer is. */
export function useFormat() {
  const { lang, t } = useLook();
  const { compound } = useMe();
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
  const at = (o: Intl.DateTimeFormatOptions, zone = compound.timezone) => new Intl.DateTimeFormat(locale, { ...o, timeZone: zone });
  const plainDay = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`);
  return {
    when: (iso: string) => at({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)),
    clock: (iso: string) => at({ hour: 'numeric', minute: '2-digit' }).format(new Date(iso)),
    date: (iso: string) => at({ day: 'numeric', month: 'short' }).format(new Date(iso)),
    shortDay: (day: string) => at({ day: 'numeric', month: 'short' }, 'UTC').format(plainDay(day)),
    shortMonth: (day: string) => at({ month: 'short', year: '2-digit' }, 'UTC').format(plainDay(day)),
    wholeHour: (h: number) => at({ hour: 'numeric' }, 'UTC').format(new Date(Date.UTC(2026, 0, 1, h))),
    /** A calendar day such as 2026-08-02. */
    day: (day: string) => at({ weekday: 'short', day: 'numeric', month: 'short' }, 'UTC').format(plainDay(day)),
    fullDay: (day: string) => at({ day: 'numeric', month: 'short', year: 'numeric' }, 'UTC').format(plainDay(day)),
    month: (day: string) => at({ month: 'long', year: 'numeric' }, 'UTC').format(plainDay(day)),
    weekday: (n: number, size: 'short' | 'long' = 'short') => at({ weekday: size }, 'UTC').format(new Date(Date.UTC(2026, 1, 1 + n, 12))), // 1 Feb 2026 is a Sunday
    hour: (time: string) => at({ hour: 'numeric', minute: '2-digit' }, 'UTC').format(new Date(Date.parse('2026-01-01T00:00:00Z') + minutesOf(time) * 60_000)),
    money: (value: string | number) => new Intl.NumberFormat(locale, { style: 'currency', currency: compound.currency, minimumFractionDigits: Number(value) % 1 ? 2 : 0 }).format(Number(value)),
    ago: (iso: string) => {
      const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
      if (minutes < 1) return t('Now', 'الآن');
      const r = new Intl.RelativeTimeFormat(locale, { style: 'short', numeric: 'always' });
      return minutes < 60 ? r.format(-minutes, 'minute') : minutes < 1440 ? r.format(-Math.floor(minutes / 60), 'hour') : r.format(-Math.floor(minutes / 1440), 'day');
    },
  };
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** 08:30 and 90 minutes give 10:00. Midnight at the end of the day is 24:00. */
export const addMinutes = (time: string, n: number) => { const m = minutesOf(time) + n; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const addMonths = (month: string, n: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 15)).toISOString().slice(0, 7); };

/** What a clock in the zone shows, as `2026-08-02T18:00`: the value of a date and time input. */
export function toLocal(iso: string, zone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** The other way. Twice, because the zone's offset can change between the two moments. */
export function fromLocal(local: string, zone: string) {
  const wanted = Date.parse(`${local}:00Z`);
  let ms = wanted;
  for (let i = 0; i < 2; i++) ms += wanted - Date.parse(`${toLocal(new Date(ms).toISOString(), zone)}:00Z`);
  return new Date(ms).toISOString();
}
