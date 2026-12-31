import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAddress } from '../lib/address';
import { api, fileUrl } from '../lib/api';
import { addDays, addMinutes, useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Facility, FacilityFields, FacilityHour } from '../lib/types';
import { Icon } from '../ui/icon';
import { Button, Check, Chips, Dialog, Empty, Failure, Header, Input, Loaded, PhotoInput, Select, Switch } from '../ui/kit';
import { BookingPage } from './booking';
import { Session } from './facility';

export function Facilities() {
  const { t } = useLook();
  const me = useMe(), at = useAddress(), go = useNavigate(), query = useGet<{ facilities: Facility[] }>('/facilities');
  const { today } = me.compound, asked = at.text('day'), day = asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? asked : today, booking = at.number('booking');
  const [adding, setAdding] = useState(false);
  if (booking) return <BookingPage key={booking} id={booking} back={at.text('from') === 'overview' ? { label: t('Overview', 'نظرة عامة'), onClick: () => go('/dashboard') } : { label: t('Facilities', 'المرافق'), onClick: () => at.set({ booking: null }) }} />;
  return (
    <>
      <Header title={t('Facilities', 'المرافق')} about={t('Bookings, opening days and times', 'الحجوزات وأيام ومواعيد العمل')}>{canManage(me, 'add_facilities') && <Button look="primary" icon="plus" onClick={() => setAdding(true)}>{t('Add a facility', 'إضافة مرفق')}</Button>}</Header>
      <Loaded query={query}>{({ facilities }) => facilities.length ? (
        <>
          <Days day={day} onChange={(d) => at.set({ day: d === today ? null : d })} />
          <Plan facilities={facilities.filter((x) => x.is_on)} day={day} onBooking={(id) => at.set({ booking: id }, false)} />
          <h2 style={{ marginTop: 6 }}>{t('Facilities and times', 'المرافق والمواعيد')}</h2>
          <div className="places">{facilities.map((x) => <FacilityCard key={x.id} x={x} />)}</div>
        </>)
        : <div className="card"><Empty icon="pool">{t('No facilities yet', 'لا توجد مرافق بعد')}</Empty></div>}</Loaded>
      {adding && <FacilityForm onClose={() => setAdding(false)} />}
    </>
  );
}

/** The next seven days as buttons, and any other day in the box after them. */
function Days({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const { t } = useLook();
  const f = useFormat(), { today } = useMe().compound;
  return (
    <div className="row wrap">
      <div className="days" role="group" aria-label={t('Day', 'اليوم')}>{Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => (
        <button key={d} type="button" className="chip day-chip" aria-pressed={d === day} onClick={() => onChange(d)}><span>{d === today ? t('Today', 'اليوم') : f.weekday(new Date(`${d}T12:00:00Z`).getUTCDay())}</span><b className="num">{Number(d.slice(8))}</b></button>))}</div>
      <input className="input" style={{ width: 'auto', minHeight: 36, fontSize: 13 }} type="date" aria-label={t('Another day', 'يوم آخر')} value={day} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </div>
  );
}

type PlanHour = FacilityHour & { facility_id: number };
/** Every facility and every session of one day. A session opens the booking in it, or can be closed. */
/** The hour that comes next. The plan starts there, because the hours before are over. */
function Next({ children }: { children: string }) {
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const cell = place.current!, box = cell.closest('.scroll')!, a = cell.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollLeft += getComputedStyle(box).direction === 'rtl' ? a.right - b.right + 158 : a.left - b.left - 158; // beside the names, which stay
  }, []);
  return <span ref={place}>{children}</span>;
}

function Plan({ facilities, day, onBooking }: { facilities: Facility[]; day: string; onBooking: (id: number) => void }) {
  const { t, lang } = useLook();
  const f = useFormat(), query = useGet<{ hours: PlanHour[] }>(`/facilities/day?day=${day}`);
  const [open, setOpen] = useState<{ facility: number; start: string } | null>(null);
  if (!facilities.length) return null;
  return (
    <div className="card" style={{ overflow: 'hidden' }}><Loaded query={query}>{({ hours }) => {
      const starts = [...new Set(hours.map((h) => h.start_time))].sort(), found = new Map(hours.map((h) => [`${h.facility_id} ${h.start_time}`, h]));
      const next = starts.find((s) => hours.some((h) => h.start_time === s && !h.over));
      if (!starts.length) return <Empty icon="pool">{t('Nothing is open on this day', 'لا يوجد مرفق مفتوح في هذا اليوم')}</Empty>;
      const chosen = open && found.get(`${open.facility} ${open.start}`), where = chosen && facilities.find((x) => x.id === chosen.facility_id);
      return (
        <>
          <div className="scroll"><div className="plan" role="table" aria-label={t(`Bookings on ${f.day(day)}`, `حجوزات ${f.day(day)}`)} style={{ gridTemplateColumns: `150px repeat(${starts.length}, minmax(104px, 1fr))` }}>
            <div className="plan-row" role="row"><span role="columnheader" className="plan-name" />{starts.map((s) => <span key={s} role="columnheader" className="muted small num">{s === next && s !== starts[0] ? <Next key={day}>{f.hour(s)}</Next> : f.hour(s)}</span>)}</div>
            {facilities.map((x) => {
              const name = lang === 'ar' ? x.name_ar : x.name_en;
              return <div key={x.id} className="plan-row" role="row"><span role="rowheader" className="plan-name strong"><Link to={String(x.id)}>{name}</Link></span>{starts.map((s) => {
                const h = found.get(`${x.id} ${s}`), first = h?.bookings?.[0], single = x.mode === 'whole' && first;
                if (!h || (!first && !h.closed && (h.over || (x.mode === 'whole' && h.taken_beside > 0)))) return <span key={s} role="cell" className="cell shut">{h ? (h.over ? t('Over', 'انتهى') : t('Taken', 'مشغول')) : t('Not open', 'مغلق')}</span>;
                const look = h.closed ? 'closed' : first ? 'booked' : 'free', words = h.closed ? t('Closed', 'مغلق') : single ? <><b className="cut">{first.name ?? first.unit}</b><span className="cut">{first.unit}</span></> : first ? <><b className="num">{h.used} / {h.capacity}</b><span className="cut">{h.bookings!.length === 1 ? t('1 booking', 'حجز واحد') : t(`${h.bookings!.length} bookings`, `${h.bookings!.length} حجوزات`)}</span></> : t('Free', 'متاح');
                return <span key={s} role="cell"><button type="button" className={`cell ${look}`} title={`${name}, ${f.hour(s)}`} onClick={() => (single ? onBooking(first.id) : setOpen({ facility: x.id, start: s }))}>{words}</button></span>;
              })}</div>;
            })}
          </div></div>
          {chosen && where && <Session x={where} day={day} h={chosen} onBooking={onBooking} onClose={() => setOpen(null)} />}
        </>);
    }}</Loaded></div>
  );
}

function FacilityCard({ x }: { x: Facility }) {
  const { t, lang } = useLook();
  const manage = canManage(useMe(), 'facilities'), opening = useOpening(), length = useLength(), [editing, setEditing] = useState(false), name = lang === 'ar' ? x.name_ar : x.name_en;
  const turn = useAction((is_on: boolean) => api('PUT', `/facilities/${x.id}`, { ...fieldsOf(x), is_on }), t('Saved', 'تم الحفظ'));
  return (
    <section className="card pad stack" style={{ gap: 8, alignContent: 'start' }}>
      <div className="row"><Link className="row grow" to={String(x.id)}>{x.photo_file_id ? <img className="avatar" style={{ borderRadius: 9 }} src={fileUrl(x.photo_file_id)} alt="" loading="lazy" /> : <span className="kpi-icon"><Icon name="pool" /></span>}<h2 className="cut">{name}</h2></Link>
        <button type="button" role="switch" className="switch" style={{ width: 'auto', minHeight: 36, padding: 0 }} aria-checked={x.is_on} aria-label={t(`Residents can book ${name}`, `حجز ${name} متاح للسكان`)} disabled={!manage || turn.isPending} onClick={() => turn.mutate(!x.is_on)}><i aria-hidden /></button></div>
      {opening(x).map((line) => <span key={line} className="muted small">{line}</span>)}
      <span className="muted small">{length(x.session_minutes)} · {x.mode === 'whole' ? t('One apartment at a time', 'شقة واحدة في كل مرة') : t(`${x.capacity} places`, `${x.capacity} مكان`)}</span>
      <Failure error={turn.error} />
      <div className="row between" style={{ marginTop: 'auto' }}><span className={`small strong ${x.is_on ? 'good-text' : 'bad-text'}`}>{x.is_on ? t('Open for booking', 'متاح للحجز') : t('Hidden from residents', 'مخفي عن السكان')}</span>{manage && <Button icon="edit" onClick={() => setEditing(true)}>{t('Edit', 'تعديل')}</Button>}</div>
      {editing && <FacilityForm facility={x} onClose={() => setEditing(false)} />}
    </section>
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

const fieldsOf = ({ id: _, today: __, ...fields }: Facility): FacilityFields => fields;
const FIRST: FacilityFields = { name_en: '', name_ar: '', mode: 'shared', capacity: 10, max_per_booking: 4, max_per_unit_day: null, book_days_ahead: 6, session_minutes: 60, hours: {}, photo_file_id: null, is_on: true };
const WEEK = [0, 1, 2, 3, 4, 5, 6];

export function FacilityForm({ facility, onClose }: { facility?: Facility; onClose: () => void }) {
  const { t } = useLook();
  const f = useFormat(), length = useLength();
  const [v, setV] = useState<FacilityFields>(() => {
    if (!facility) return FIRST;
    return fieldsOf(facility);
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
    <Dialog look="drawer" title={facility ? t('Edit facility', 'تعديل المرفق') : t('Add a facility', 'إضافة مرفق')} onClose={onClose}>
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
        <Switch label={t('Residents can book it', 'متاح للحجز')} checked={v.is_on} onChange={(is_on) => set({ is_on })} />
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
