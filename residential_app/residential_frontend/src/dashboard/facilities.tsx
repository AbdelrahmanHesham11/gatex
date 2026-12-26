import { useState } from 'react';
import { Link } from 'react-router';
import { api, fileUrl } from '../lib/api';
import { addMinutes, useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Facility, FacilityFields } from '../lib/types';
import { Icon } from '../ui/icon';
import { Button, Check, Chips, Dialog, Empty, Failure, Header, Input, Loaded, PhotoInput, Select, Tag } from '../ui/kit';

export function Facilities() {
  const { t, lang } = useLook();
  const opening = useOpening(), me = useMe(), query = useGet<{ facilities: Facility[] }>('/facilities');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Header title={t('Facilities', 'المرافق')} about={t('Open one to see its bookings or close a session', 'افتح مرفقًا لعرض حجوزاته أو إغلاق فترة')}>{canManage(me, 'add_facilities') && <Button look="primary" icon="plus" onClick={() => setAdding(true)}>{t('Add a facility', 'إضافة مرفق')}</Button>}</Header>
      <Loaded query={query}>{({ facilities }) => facilities.length ? (
        <div className="places">{facilities.map((x) => (
          <Link key={x.id} className="card place" to={String(x.id)}>
            {x.photo_file_id ? <img className="cover" src={fileUrl(x.photo_file_id)} alt="" loading="lazy" /> : <span className="cover"><Icon name="pool" size={34} /></span>}
            <div className="pad stack tight"><div className="row between"><h2 className="cut">{lang === 'ar' ? x.name_ar : x.name_en}</h2>{!x.is_on && <Tag tone="warn">{t('Off', 'متوقف')}</Tag>}</div>
              {opening(x).map((line) => <span key={line} className="muted small">{line}</span>)}
              <span className="muted small">{x.today ? t(`Bookings today: ${x.today}`, `حجوزات اليوم: ${x.today}`) : t('No bookings today', 'لا توجد حجوزات اليوم')}</span></div>
          </Link>))}</div>)
        : <div className="card"><Empty icon="pool">{t('No facilities yet', 'لا توجد مرافق بعد')}</Empty></div>}</Loaded>
      {adding && <FacilityForm onClose={() => setAdding(false)} />}
    </>
  );
}

/** One weekday: from opening to closing in sessions of the same length. `starts` are the ones that can be booked, the others are breaks. */
interface Day { open: string; close: string; starts: string[] }
const LENGTHS = [30, 45, 60, 75, 90, 120, 150, 180, 240];
const QUARTERS = Array.from({ length: 96 }, (_, i) => addMinutes('00:00', i * 15));
const sessions = (from: string, to: string, length: number) => { const all: string[] = []; for (let s = from; addMinutes(s, length) <= to; s = addMinutes(s, length)) all.push(s); return all; };
const shownIn = (d: Day, length: number) => [...new Set([...sessions(d.open, d.close, length), ...d.starts])].sort();
/** The same day with other times or another length. Breaks stay breaks. */
function refit(d: Day, open: string, close: string, was: number, length: number): Day {
  const breaks = shownIn(d, was).filter((s) => !d.starts.includes(s));
  const from = addMinutes(open, length) <= '24:00' ? open : addMinutes('24:00', -length);
  const to = sessions(from, '24:00', length).map((s) => addMinutes(s, length)).findLast((s) => s <= close) ?? addMinutes(from, length);
  const all = sessions(from, to, length), left = all.filter((s) => !breaks.some((b) => s < addMinutes(b, was) && b < addMinutes(s, length)));
  return { open: from, close: to, starts: left.length ? left : all };
}
const toDay = (starts: string[], length: number): Day => ({ open: starts[0], close: addMinutes(starts.at(-1)!, length), starts });

export function useLength() {
  const { t } = useLook();
  return (m: number) => (m === 60 ? t('1 hour', 'ساعة') : m === 120 ? t('2 hours', 'ساعتان') : m % 60 === 0 ? t(`${m / 60} hours`, `${m / 60} ساعات`) : t(`${m} minutes`, `${m} دقيقة`));
}
/** "8:00 AM – 10:00 PM · every day". One line for each group of days with the same hours. */
export function useOpening() {
  const { t } = useLook();
  const f = useFormat();
  return (x: FacilityFields) => {
    const groups = new Map<string, number[]>();
    for (const [d, starts] of Object.entries(x.hours)) {
      const end = addMinutes(starts.at(-1)!, x.session_minutes);
      const line = starts[0] === '00:00' && end === '24:00' ? t('Open 24 hours', 'مفتوح 24 ساعة') : `${f.hour(starts[0])} – ${f.hour(end)}`;
      groups.set(line, [...(groups.get(line) ?? []), Number(d)]);
    }
    return [...groups].map(([line, days]) => `${line} · ${days.length === 7 ? t('every day', 'كل يوم') : days.map((d) => f.weekday(d)).join(t(', ', '، '))}`);
  };
}

const FIRST: FacilityFields = { name_en: '', name_ar: '', mode: 'shared', capacity: 10, max_per_booking: 4, max_per_unit_day: null, book_days_ahead: 6, session_minutes: 60, hours: {}, photo_file_id: null, is_on: true };
const WEEK = [0, 1, 2, 3, 4, 5, 6];

export function FacilityForm({ facility, onClose }: { facility?: Facility; onClose: () => void }) {
  const { t } = useLook();
  const f = useFormat(), length = useLength();
  const [v, setV] = useState<FacilityFields>(() => {
    if (!facility) return FIRST;
    const { id: _, today: __, ...rest } = facility;
    return rest;
  });
  const set = (change: Partial<FacilityFields>) => setV((old) => ({ ...old, ...change }));
  const lists = Object.values(v.hours), minutes = v.session_minutes;
  const [on, setOn] = useState(() => (facility ? Object.keys(v.hours).map(Number) : WEEK));
  const [same, setSame] = useState(() => lists.every((x) => x.join() === lists[0].join()));
  const [one, setOne] = useState<Day>(() => (lists.length ? toDay(lists[0], minutes) : { open: '08:00', close: '22:00', starts: sessions('08:00', '22:00', 60) }));
  const [each, setEach] = useState<Record<number, Day>>(() => Object.fromEntries(WEEK.map((d) => [d, v.hours[d] ? toDay(v.hours[d], minutes) : one])));
  const setLength = (n: number) => {
    set({ session_minutes: n });
    const change = (d: Day) => refit(d, d.open, d.close, minutes, n);
    setOne(change(one)); setEach(Object.fromEntries(WEEK.map((d) => [d, change(each[d])])));
  };
  const setSameHours = (yes: boolean) => {
    if (yes) setOne(each[on[0] ?? 0]); else setEach(Object.fromEntries(WEEK.map((d) => [d, one])));
    setSame(yes);
  };
  const hours = Object.fromEntries(on.map((d) => [d, [...(same ? one : each[d]).starts].sort()]));
  const save = useAction(() => api(facility ? 'PUT' : 'POST', facility ? `/facilities/${facility.id}` : '/facilities', { ...v, hours, name_en: v.name_en.trim(), name_ar: v.name_ar.trim() }), t('Saved', 'تم الحفظ'), onClose);
  const number = (label: string, key: 'capacity' | 'max_per_booking' | 'book_days_ahead', min: number, max: number) =>
    <Input label={label} type="number" required min={min} max={max} value={Number.isNaN(v[key]) ? '' : v[key]} onChange={(e) => set({ [key]: e.target.valueAsNumber })} />;
  return (
    <Dialog wide title={facility ? t('Edit facility', 'تعديل المرفق') : t('Add a facility', 'إضافة مرفق')} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="two"><Input label={t('Name in English', 'الاسم بالإنجليزية')} dir="ltr" required minLength={2} maxLength={60} value={v.name_en} onChange={(e) => set({ name_en: e.target.value })} /><Input label={t('Name in Arabic', 'الاسم بالعربية')} dir="rtl" required minLength={2} maxLength={60} value={v.name_ar} onChange={(e) => set({ name_ar: e.target.value })} /></div>
        <PhotoInput value={v.photo_file_id} onChange={(photo_file_id) => set({ photo_file_id })} />
        <div className="field">{t('How is it booked?', 'كيف يُحجز؟')}<Chips options={[{ value: 'shared', label: t('Shared: several apartments at one time', 'مشترك: عدة شقق في نفس الوقت') }, { value: 'whole', label: t('Whole: one apartment at a time', 'كامل: شقة واحدة في كل مرة') }]} picked={[v.mode]} onPick={(m) => set({ mode: m as FacilityFields['mode'] })} /></div>
        <div className="two">{number(t('Places for people', 'عدد الأماكن'), 'capacity', 1, 1000)}{number(t('People in one booking, at most', 'أقصى عدد في الحجز الواحد'), 'max_per_booking', 1, v.capacity || 1)}</div>
        <div className="two">{number(t('Days ahead residents can book', 'عدد الأيام المتاحة للحجز مقدمًا'), 'book_days_ahead', 0, 60)}
          <Input label={t('Bookings per apartment in a day', 'حجوزات الشقة في اليوم')} type="number" min={1} max={1000} placeholder={t('No limit', 'بدون حد')} value={v.max_per_unit_day ?? ''} onChange={(e) => set({ max_per_unit_day: e.target.valueAsNumber || null })} /></div>
        <h2>{t('Timing', 'المواعيد')}</h2>
        <div className="two"><Select label={t('How long is one session?', 'مدة الفترة الواحدة')} value={minutes} onChange={(e) => setLength(Number(e.target.value))}>{[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{length(n)}</option>)}</Select></div>
        <div className="field">{t('Open on', 'أيام العمل')}<Chips options={WEEK.map((n) => ({ value: n, label: f.weekday(n) }))} picked={on} onPick={(n) => setOn(on.includes(n) ? on.filter((d) => d !== n) : [...on, n].sort())} /></div>
        <Check label={t('The same hours on every open day', 'نفس المواعيد في كل أيام العمل')} checked={same} onChange={setSameHours} />
        {same ? <DayHours d={one} minutes={minutes} onChange={setOne} /> : on.map((n) => (
          <fieldset key={n} className="day"><legend className="strong">{f.weekday(n, 'long')}</legend><DayHours d={each[n]} minutes={minutes} onChange={(d) => setEach({ ...each, [n]: d })} /></fieldset>))}
        <Check label={t('Residents can book it', 'متاح للحجز')} checked={v.is_on} onChange={(is_on) => set({ is_on })} />
        {facility && <p className="muted small">{t('Bookings already made keep their time. To cancel some, close their session in the day view.', 'تحتفظ الحجوزات الحالية بمواعيدها. لإلغاء بعضها، أغلق الفترة من عرض اليوم.')}</p>}
        <Failure error={save.error} />
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" disabled={!on.length || Object.values(hours).some((x) => !x.length)} busy={save.isPending}>{t('Save', 'حفظ')}</Button></div>
      </form>
    </Dialog>
  );
}

function DayHours({ d, minutes, onChange }: { d: Day; minutes: number; onChange: (d: Day) => void }) {
  const { t } = useLook();
  const f = useFormat();
  const opens = [...new Set([...QUARTERS.filter((q) => addMinutes(q, minutes) <= '24:00'), d.open])].sort(), closes = [...new Set([...sessions(d.open, '24:00', minutes).map((s) => addMinutes(s, minutes)), d.close])].sort();
  return (
    <div className="stack">
      <div className="two">
        <Select label={t('Opens at', 'يفتح الساعة')} value={d.open} onChange={(e) => onChange(refit(d, e.target.value, d.close, minutes, minutes))}>{opens.map((h) => <option key={h} value={h}>{f.hour(h)}</option>)}</Select>
        <Select label={t('Closes at', 'يغلق الساعة')} value={d.close} onChange={(e) => onChange(refit(d, d.open, e.target.value, minutes, minutes))}>{closes.map((h) => <option key={h} value={h}>{h === '24:00' ? t('12:00 AM (midnight)', '12:00 ص (منتصف الليل)') : f.hour(h)}</option>)}</Select>
      </div>
      <div className="field">{t(`Sessions: ${d.starts.length}. Tap one to make it a break.`, `الفترات: ${d.starts.length}. اضغط على فترة لتصبح استراحة.`)}
        <Chips options={shownIn(d, minutes).map((s) => ({ value: s, label: `${f.hour(s)} – ${f.hour(addMinutes(s, minutes))}` }))} picked={d.starts} onPick={(s) => onChange({ ...d, starts: d.starts.includes(s) ? d.starts.filter((x) => x !== s) : [...d.starts, s] })} /></div>
    </div>
  );
}
