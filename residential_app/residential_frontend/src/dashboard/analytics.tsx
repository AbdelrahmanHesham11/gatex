import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import type { ApprovalFigures, FacilityFigures, GateFigures, HeatCell, MaintenanceFigures, ResidentFigures, Topic } from '../lib/types';
import { Bars, ChartCard, Figure, Heat, Lines } from '../ui/charts';
import { Header, Loaded, Tabs } from '../ui/kit';
import { AreaFilter } from './units';

const TOPICS = ['gate', 'approvals', 'maintenance', 'facilities', 'residents'] as const, DAYS = ['30', '7', '90', '365'] as const;
type Figures = GateFigures | ApprovalFigures | MaintenanceFigures | FacilityFigures | ResidentFigures;

export function Analytics() {
  const { t } = useLook();
  const f = useFormat(), a = useAddress(), topic: Topic = a.pick('topic', TOPICS), days = a.pick('days', DAYS), area = a.number('area_id');
  const query = useQuery({ queryKey: ['analytics', topic, days, area], placeholderData: (old, before) => (before?.queryKey[1] === topic ? keepPreviousData(old) : undefined), queryFn: () => api<Figures>('GET', '/analytics' + queryOf({ topic, days, area_id: area })) });
  const names = { gate: t('Gate', 'البوابات'), approvals: t('Approvals', 'الموافقات'), maintenance: t('Maintenance', 'الصيانة'), facilities: t('Facilities', 'المرافق'), residents: t('Residents', 'السكان') };
  return (
    <>
      <Header title={t('Analytics', 'التحليلات')} about={query.data && `${f.fullDay(query.data.from)} – ${f.fullDay(query.data.to)}`} />
      <div className="row wrap between">
        <Tabs value={topic} onChange={(v) => a.set({ topic: v })} options={TOPICS.map((x) => ({ value: x, label: names[x] }))} />
        <div className="filters" style={{ padding: 0, border: 0 }}>
          <select className="input" aria-label={t('Period', 'الفترة')} value={days} onChange={(e) => a.set({ days: e.target.value })}><option value="7">{t('Last 7 days', 'آخر 7 أيام')}</option><option value="30">{t('Last 30 days', 'آخر 30 يومًا')}</option><option value="90">{t('Last 90 days', 'آخر 90 يومًا')}</option><option value="365">{t('Last 12 months', 'آخر 12 شهرًا')}</option></select>
          <AreaFilter value={area} onChange={(v) => a.set({ area_id: v })} />
        </div>
      </div>
      <div className="stack" style={{ gap: 20, opacity: query.isPlaceholderData ? 0.5 : 1 }}><Loaded query={query}>{(d) => (
        topic === 'gate' ? <Gate d={d as GateFigures} /> : topic === 'approvals' ? <Approvals d={d as ApprovalFigures} /> : topic === 'maintenance' ? <Repairs d={d as MaintenanceFigures} /> : topic === 'facilities' ? <Bookings d={d as FacilityFigures} /> : <Residents d={d as ResidentFigures} />)}</Loaded></div>
    </>
  );
}

/** The last point is today or this month, which isn't over, so a drop there means nothing. */
const useNames = (bucket: 'day' | 'month') => {
  const { t, lang } = useLook();
  const f = useFormat(), number = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { maximumFractionDigits: 1 });
  return { point: (day: string) => (bucket === 'month' ? f.shortMonth(day) : f.shortDay(day)), n: (v: number) => number.format(v), or: (v: number | null) => (v === null ? '—' : number.format(v)), days: Array.from({ length: 7 }, (_, i) => f.weekday(i)), hour: (h: number) => f.wholeHour(h), over: bucket === 'month' ? t('each month', 'كل شهر') : t('each day', 'كل يوم'), so_far: bucket === 'month' ? t("This month isn't over yet", 'هذا الشهر لم ينته بعد') : t("Today isn't over yet", 'اليوم لم ينته بعد'), when: bucket === 'month' ? t('Month', 'الشهر') : t('Day', 'اليوم') };
};
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

function Busy({ title, cells, bucket, unit }: { title: string; cells: HeatCell[]; bucket: 'day' | 'month'; unit: string }) {
  const { t } = useLook();
  const f = useFormat(), n = useNames(bucket), top = cells.reduce<HeatCell | null>((best, c) => (!best || c.n > best.n ? c : best), null);
  return <ChartCard title={title} about={top && t(`Busiest: ${f.weekday(top.dow, 'long')} at ${n.hour(top.hour)}`, `الأكثر ازدحامًا: ${f.weekday(top.dow, 'long')} الساعة ${n.hour(top.hour)}`)} head={[t('Day', 'اليوم'), t('Hour', 'الساعة'), unit]} rows={[...cells].sort((x, y) => y.n - x.n).map((c) => [f.weekday(c.dow, 'long'), n.hour(c.hour), c.n])}>
    <Heat cells={cells} days={n.days} hourName={n.hour} of={(v, d, h) => `${d} ${h}: ${v} ${unit}`} /></ChartCard>;
}

function Gate({ d }: { d: GateFigures }) {
  const { t } = useLook();
  const n = useNames(d.bucket), all = d.now.residents + d.now.guests, before = d.before.residents + d.before.guests, missed = share(d.passes.missed, d.passes.over);
  const residents = t('Residents', 'السكان'), guests = t('Guests', 'الزوار'), entries = t('Entries', 'عمليات الدخول');
  return (
    <>
      <section className="tiles"><Figure label={entries} value={n.n(all)} now={all} before={before} /><Figure label={t('Guests', 'الزوار')} value={n.n(d.now.guests)} now={d.now.guests} before={d.before.guests} /><Figure label={t('Refused scans', 'عمليات مرفوضة')} value={n.n(d.now.refused)} now={d.now.refused} before={d.before.refused} />
        <Figure label={t("Guests who didn't come", 'زوار لم يحضروا')} value={missed === null ? '—' : `${missed}%`} now={missed} before={share(d.passes_before.missed, d.passes_before.over)} unit="points" better="down" /></section>
      <div className="wide-two">
        <ChartCard title={`${entries} ${n.over}`} about={n.so_far} head={[n.when, residents, guests]} rows={all ? d.points.map((p) => [n.point(p.day), p.residents, p.guests]) : []}><Lines title={entries} labels={d.points.map((p) => n.point(p.day))} series={[{ name: residents, values: d.points.map((p) => p.residents) }, { name: guests, values: d.points.map((p) => p.guests) }]} /></ChartCard>
        <ChartCard title={t('By gate', 'حسب البوابة')} head={[t('Gate', 'البوابة'), entries]} rows={d.gates.map((x) => [x.name, x.n])}><Bars items={d.gates} /></ChartCard>
      </div>
      <Busy title={t('When people come in', 'أوقات الدخول')} cells={d.heat} bucket={d.bucket} unit={entries} />
      <ChartCard title={t('By area', 'حسب المنطقة')} head={[t('Area', 'المنطقة'), entries]} rows={d.areas.map((x) => [x.name, x.n])}><Bars items={d.areas} /></ChartCard>
    </>
  );
}

function Approvals({ d }: { d: ApprovalFigures }) {
  const { t, lang } = useLook();
  const n = useNames(d.bucket), requests = t('Requests', 'الطلبات'), approved = share(d.now.approved, d.now.approved + d.now.rejected);
  const steps = [t('Under 1 hour', 'أقل من ساعة'), t('1 to 4 hours', 'من 1 إلى 4 ساعات'), t('4 to 12 hours', 'من 4 إلى 12 ساعة'), t('12 to 24 hours', 'من 12 إلى 24 ساعة'), t('Over 24 hours', 'أكثر من 24 ساعة')];
  const type = { access: t('Apartment requests', 'طلبات الشقق'), transfer: t('Sales', 'البيع'), profile: t('Profile changes', 'تعديلات الملفات'), household: t('Household members', 'أفراد الأسرة') };
  const speed = steps.map((name, i) => ({ name, n: d.speed.find((s) => s.step === i)?.n ?? 0 })), hours = (v: number | null) => (v === null ? '—' : t(`${n.n(v)} h`, `${n.n(v)} س`));
  return (
    <>
      <section className="tiles"><Figure label={t('Requests received', 'الطلبات المستلمة')} value={n.n(d.now.received)} now={d.now.received} before={d.before.received} /><Figure label={t('Average time to decide', 'متوسط وقت القرار')} value={hours(d.now.hours)} now={d.now.hours} before={d.before.hours} better="down" />
        <Figure label={t('Approved', 'المقبولة')} value={approved === null ? '—' : `${approved}%`} now={approved} before={share(d.before.approved, d.before.approved + d.before.rejected)} unit="points" /><Figure label={t('Waited over 24 hours', 'انتظرت أكثر من 24 ساعة')} value={n.n(d.now.late)} now={d.now.late} before={d.before.late} unit="plain" better="down" /></section>
      <div className="wide-two">
        <ChartCard title={`${requests} ${n.over}`} about={n.so_far} head={[n.when, requests]} rows={d.now.received ? d.points.map((p) => [n.point(p.day), p.n]) : []}><Lines title={requests} labels={d.points.map((p) => n.point(p.day))} series={[{ name: requests, values: d.points.map((p) => p.n) }]} /></ChartCard>
        <ChartCard title={t('Time to decide', 'وقت القرار')} head={[t('Time', 'الوقت'), requests]} rows={d.speed.length ? speed.map((s) => [s.name, s.n]) : []}><Bars items={speed} /></ChartCard>
      </div>
      <div className="wide-two">
        <Table title={t('By request', 'حسب نوع الطلب')} head={[t('Request', 'الطلب'), t('Received', 'المستلمة'), t('Approved', 'المقبولة'), t('Rejected', 'المرفوضة'), t('Average time', 'متوسط الوقت')]} rows={d.types.map((x) => [type[x.type], n.n(x.received), n.n(x.approved), n.n(x.rejected), hours(x.hours)])} />
        <ChartCard title={t('Why requests were rejected', 'أسباب الرفض')} head={[t('Reason', 'السبب'), requests]} rows={d.reasons.map((r) => [lang === 'ar' ? r.label_ar : r.label_en, r.n])}><Bars items={d.reasons.map((r) => ({ name: lang === 'ar' ? r.label_ar : r.label_en, n: r.n }))} /></ChartCard>
      </div>
    </>
  );
}

function Repairs({ d }: { d: MaintenanceFigures }) {
  const { t } = useLook();
  const n = useNames(d.bucket), requests = t('Requests', 'الطلبات'), kinds = d.categories.map((c) => ({ name: skillName(c.category, t), n: c.n })), rating = (v: number | null) => (v === null ? '—' : t(`${n.n(v)} of 5`, `${n.n(v)} من 5`));
  return (
    <>
      <section className="tiles"><Figure label={t('New requests', 'الطلبات الجديدة')} value={n.n(d.now.received)} now={d.now.received} before={d.before.received} /><Figure label={t('Average days to close', 'متوسط أيام الإغلاق')} value={n.or(d.now.days)} now={d.now.days} before={d.before.days} unit="plain" better="down" />
        <Figure label={t('Average rating', 'متوسط التقييم')} value={rating(d.now.rating)} now={d.now.rating} before={d.before.rating} unit="plain" better="up" /><Figure label={t('Open now', 'مفتوحة الآن')} value={n.n(d.open)} /></section>
      <div className="wide-two">
        <ChartCard title={`${requests} ${n.over}`} about={n.so_far} head={[n.when, requests]} rows={d.now.received ? d.points.map((p) => [n.point(p.day), p.n]) : []}><Lines title={requests} labels={d.points.map((p) => n.point(p.day))} series={[{ name: requests, values: d.points.map((p) => p.n) }]} /></ChartCard>
        <ChartCard title={t('By type', 'حسب النوع')} head={[t('Type', 'النوع'), requests]} rows={kinds.map((k) => [k.name, k.n])}><Bars items={kinds} /></ChartCard>
      </div>
      <div className="wide-two">
        <Table title={t('Technicians', 'الفنيون')} head={[t('Name', 'الاسم'), t('Closed', 'المغلقة'), t('Average days', 'متوسط الأيام'), t('Rating', 'التقييم'), t('Open now', 'مفتوحة الآن')]} rows={d.technicians.map((x) => [x.name, n.n(x.closed), n.or(x.days), rating(x.rating), n.n(x.open)])} />
        <ChartCard title={t('By area', 'حسب المنطقة')} head={[t('Area', 'المنطقة'), requests]} rows={d.areas.map((x) => [x.name, x.n])}><Bars items={d.areas} /></ChartCard>
      </div>
    </>
  );
}

function Bookings({ d }: { d: FacilityFigures }) {
  const { t, lang } = useLook();
  const n = useNames(d.bucket), bookings = t('Bookings', 'الحجوزات'), name = (x: { name_en: string; name_ar: string }) => (lang === 'ar' ? x.name_ar : x.name_en), cancelled = [...d.facilities].filter((x) => x.cancelled).sort((x, y) => y.cancelled - x.cancelled).map((x) => ({ name: name(x), n: x.cancelled }));
  return (
    <>
      <section className="tiles"><Figure label={bookings} value={n.n(d.now.booked)} now={d.now.booked} before={d.before.booked} /><Figure label={t('People', 'الأشخاص')} value={n.n(d.now.people)} now={d.now.people} before={d.before.people} /><Figure label={t('Apartments that booked', 'شقق حجزت')} value={n.n(d.now.units)} now={d.now.units} before={d.before.units} /><Figure label={t('Cancelled', 'الملغاة')} value={n.n(d.now.cancelled)} now={d.now.cancelled} before={d.before.cancelled} better="down" /></section>
      <div className="wide-two">
        <ChartCard title={`${bookings} ${n.over}`} about={n.so_far} head={[n.when, bookings]} rows={d.now.booked ? d.points.map((p) => [n.point(p.day), p.n]) : []}><Lines title={bookings} labels={d.points.map((p) => n.point(p.day))} series={[{ name: bookings, values: d.points.map((p) => p.n) }]} /></ChartCard>
        <ChartCard title={t('Most booked', 'الأكثر حجزًا')} head={[t('Facility', 'المرفق'), bookings]} rows={d.facilities.map((x) => [name(x), x.n])}><Bars items={d.facilities.map((x) => ({ name: name(x), n: x.n }))} /></ChartCard>
      </div>
      <Busy title={t('When people book', 'أوقات الحجز')} cells={d.heat} bucket={d.bucket} unit={bookings} />
      <ChartCard title={t('Cancelled bookings', 'الحجوزات الملغاة')} head={[t('Facility', 'المرفق'), t('Cancelled', 'الملغاة')]} rows={cancelled.map((x) => [x.name, x.n])}><Bars items={cancelled} /></ChartCard>
    </>
  );
}

function Residents({ d }: { d: ResidentFigures }) {
  const { t } = useLook();
  const n = useNames(d.bucket), occupied = d.now.owner_lives + d.now.rented, last = d.points.at(-1), first = d.points[0], using = last && share(last.using_app, last.occupied), without = last ? last.occupied - last.using_app : 0;
  const words = { occupied: t('Occupied', 'المسكونة'), app: t('Use the app', 'تستخدم التطبيق'), units: t('Apartments', 'الشقق') };
  const use = [{ name: t('Owner lives here', 'يسكنها المالك'), n: d.now.owner_lives }, { name: t('Rented', 'مؤجرة'), n: d.now.rented }, { name: t('Empty', 'خالية'), n: d.now.empty }], sizes = d.sizes.map((s) => ({ name: s.people >= 5 ? t('5 people or more', '5 أشخاص أو أكثر') : s.people === 1 ? t('1 person', 'شخص واحد') : t(`${s.people} people`, `${s.people} أشخاص`), n: s.n }));
  return (
    <>
      <section className="tiles"><Figure label={t('Occupied apartments', 'الشقق المسكونة')} value={t(`${n.n(occupied)} of ${n.n(d.now.units)}`, `${n.n(occupied)} من ${n.n(d.now.units)}`)} /><Figure label={words.app} value={using == null ? '—' : `${using}%`} now={using} before={first && first !== last ? share(first.using_app, first.occupied) : null} unit="points" better="up" />
        <Figure label={t('Residents', 'السكان')} value={n.n(d.now.people)} /><Figure label={t('Rentals ending in 30 days', 'إيجارات تنتهي خلال 30 يومًا')} value={n.n(d.ending)} /></section>
      {without > 0 && <p className="note">{t(`${n.n(without)} occupied apartments don't use the app yet.`, `${n.n(without)} شقة مسكونة لا تستخدم التطبيق بعد.`)}</p>}
      <div className="wide-two">
        <ChartCard title={t('Apartments that use the app', 'الشقق التي تستخدم التطبيق')} about={t('Counted every night', 'تُحسب كل ليلة')} head={[n.when, words.occupied, words.app]} rows={d.points.map((p) => [n.point(p.day), p.occupied, p.using_app])}><Lines title={words.app} labels={d.points.map((p) => n.point(p.day))} series={[{ name: words.occupied, values: d.points.map((p) => p.occupied) }, { name: words.app, values: d.points.map((p) => p.using_app) }]} /></ChartCard>
        <ChartCard title={t('How apartments are used', 'استخدام الشقق')} head={[t('Use', 'الاستخدام'), words.units]} rows={use.map((x) => [x.name, x.n])}><Bars items={use} /></ChartCard>
      </div>
      <div className="wide-two">
        <Table title={t('By area', 'حسب المنطقة')} head={[t('Area', 'المنطقة'), words.units, t('Owner lives here', 'يسكنها المالك'), t('Rented', 'مؤجرة'), t('Empty', 'خالية'), t('Not on the app', 'خارج التطبيق')]} rows={d.areas.map((x) => [x.name, n.n(x.units), n.n(x.owner_lives), n.n(x.rented), n.n(x.empty), n.n(x.owner_lives + x.rented - x.using_app)])} />
        <ChartCard title={t('People in an apartment', 'عدد الأشخاص في الشقة')} head={[t('People', 'الأشخاص'), words.units]} rows={sizes.map((x) => [x.name, x.n])}><Bars items={sizes} /></ChartCard>
      </div>
    </>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  const { t } = useLook();
  return <section className="card"><h2 className="pad" style={{ paddingBottom: 4 }}>{title}</h2>{rows.length ? <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={k ? 'num' : 'strong'}>{v}</td>)}</tr>)}</tbody></table></div> : <p className="pad muted">{t('Nothing in this period', 'لا يوجد شيء في هذه الفترة')}</p>}</section>;
}
