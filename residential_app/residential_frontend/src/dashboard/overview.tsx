import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { addDays, toLocal, useFormat } from '../lib/format';
import { changeName, roleName, skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useGet } from '../lib/query';
import type { Change, DayCount, Overview as Data, Role, WaitingItem } from '../lib/types';
import { Bars, ChartCard, Lines, Spark } from '../ui/charts';
import { Icon, type IconName } from '../ui/icon';
import { Avatar, Button, Card, Empty, Header, Loaded, Tag } from '../ui/kit';

const sum = (rows: { n: number }[]) => rows.reduce((n, r) => n + r.n, 0);

export function Overview() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), query = useGet<Data>('/overview');
  const [back, setBack] = useState(1); // days to compare with; 0 = none
  const day = addDays(me.compound.today, -back), weekday = f.weekday(new Date(`${me.compound.today}T12:00:00Z`).getUTCDay(), 'long');
  const than = back === 1 ? t('yesterday', 'أمس') : t(`last ${weekday}`, `${weekday} الماضي`);
  return (
    <>
      <Header title={t('Overview', 'نظرة عامة')} about={f.day(me.compound.today)}>
        <select className="input" style={{ width: 'auto', minHeight: 36, fontSize: 13 }} aria-label={t('Compare with', 'المقارنة مع')} value={back} onChange={(e) => setBack(Number(e.target.value))}>
          <option value={1}>{t('Compare: yesterday', 'المقارنة: أمس')}</option><option value={7}>{t(`Compare: last ${weekday}`, `المقارنة: ${weekday} الماضي`)}</option><option value={0}>{t('No comparison', 'بدون مقارنة')}</option></select>
        {me.can.analytics && <Link className="btn" to="analytics"><Icon name="chart" size={16} />{t('Open Analytics', 'فتح التحليلات')}</Link>}
      </Header>
      <Loaded query={query}>{(o) => <Body o={o} day={back ? day : null} than={than} />}</Loaded>
    </>
  );
}

function Body({ o, day, than }: { o: Data; day: string | null; than: string }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe();
  const now = Number(toLocal(new Date().toISOString(), me.compound.timezone).slice(11, 13));
  /** How a number moved, only when that day was counted. */
  const moved = (n: number, week: DayCount[]) => {
    const before = week.find((d) => d.day === day)?.n;
    if (before === undefined) return null;
    return n === before ? t(`Same as ${than}`, `مثل ${than}`) : n > before ? t(`${n - before} more than ${than}`, `أكثر بـ ${n - before} من ${than}`) : t(`${before - n} fewer than ${than}`, `أقل بـ ${before - n} من ${than}`);
  };
  const waiting = (['access_requests', 'profile_changes', 'household'] as const).reduce((n, p) => n + (me.waiting[p] ?? 0), 0), entered = sum(o.entries?.today ?? []);
  const then = o.entries?.before.filter((e) => e.day === day) ?? [];
  const soFar = (rows: { hour: number; n: number }[]) => sum(rows.filter((e) => e.hour < now)); // a day that is over is only fair up to this hour
  const entries = then.length ? moved(soFar(o.entries!.today), [{ day: day!, n: soFar(then) }]) : null;
  return (
    <>
      <section className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))' }}>
        {o.waiting && <Kpi icon="door" name={t('Waiting for you', 'في انتظارك')} n={waiting} week={o.waiting_week} note={o.late ? <span className="bad-text">{t(`${o.late} late, more than 24 hours`, `${o.late} متأخر، أكثر من 24 ساعة`)}</span> : moved(waiting, o.waiting_week ?? [])} />}
        {o.jobs && <Kpi icon="tool" to="maintenance" name={t('Open maintenance', 'صيانة مفتوحة')} n={o.jobs.open} week={o.jobs.week} note={o.jobs.nobody ? <span className="bad-text">{t(`${o.jobs.nobody} without a technician`, `${o.jobs.nobody} بدون فني`)}</span> : moved(o.jobs.open, o.jobs.week)} />}
        {o.guests && <Kpi icon="ticket" to="passes" name={t('Guests today', 'زوار اليوم')} n={o.guests.today} week={o.guests.week} note={[t(`${o.guests.arrived} arrived`, `وصل ${o.guests.arrived}`), moved(o.guests.today, o.guests.week)].filter(Boolean).join(' · ')} />}
        {o.entries && <Kpi icon="gate" to="entries" name={t('Gate entries', 'دخول البوابات')} n={entered} week={o.entries.week} note={entries && `${entries} ${t('by this hour', 'حتى هذه الساعة')}`} />}
      </section>
      {o.entries && <div className="wide-two"><ByHour entries={o.entries} then={then} name={than} now={now} />
        <Card title={t('Entries by gate', 'الدخول حسب البوابة')}>{me.gates.length ? <Bars share items={me.gates.map((g) => ({ name: g.name, n: sum(o.entries!.today.filter((e) => e.gate_id === g.id)) })).sort((a, b) => b.n - a.n)} /> : <p className="muted">{t('No gates yet', 'لا توجد بوابات بعد')}</p>}</Card></div>}
      <div className={o.waiting && o.technicians ? 'wide-two' : 'stack'}>
        {o.waiting && <Decisions items={o.waiting} all={waiting} />}
        {o.technicians && o.jobs && <Technicians people={o.technicians} jobs={o.jobs} />}
      </div>
      {(o.fees || o.bookings) && <section className="halves">
        {o.fees && <Link className="card pad stack" to="fees"><h2>{t("This month's fees", 'رسوم هذا الشهر')}</h2>
          <div className="row between"><b className="num">{f.money(o.fees.paid)}</b><span className="muted num">{t('of', 'من')} {f.money(o.fees.billed)}</span></div>
          <div className="bar"><i style={{ width: `${Number(o.fees.billed) ? Math.min(100, (Number(o.fees.paid) / Number(o.fees.billed)) * 100) : 0}%` }} /></div>
          <span className="muted small">{t(`${o.fees.unpaid_bills} apartments still have to pay`, `${o.fees.unpaid_bills} شقة لم تسدد بعد`)}</span></Link>}
        {o.bookings && <Card title={t("Today's bookings", 'حجوزات اليوم')}>{o.bookings.length ? <ul className="lines">{o.bookings.slice(0, 6).map((b) => <li key={b.id}><Link className="row" style={{ minHeight: 44 }} to={`facilities?booking=${b.id}&from=overview`}><span className="num muted" style={{ minWidth: 72 }}>{f.hour(b.start_time)}</span><span className="grow cut strong">{lang === 'ar' ? b.name_ar : b.name_en}</span><span className="muted">{b.unit}</span></Link></li>)}{o.bookings.length > 6 && <li><Link className="row muted" style={{ minHeight: 44 }} to="facilities">{t(`See all ${o.bookings.length}`, `عرض الكل ${o.bookings.length}`)}</Link></li>}</ul>
          : <p className="muted">{t('No bookings today', 'لا توجد حجوزات اليوم')}</p>}</Card>}
      </section>}
      {!Object.keys(me.can).length && <div className="card"><Empty icon="shield">{t("You don't have access to any page yet. Ask your manager.", 'ليست لديك صلاحية لأي صفحة بعد. اطلبها من مديرك.')}</Empty></div>}
    </>
  );
}

function Kpi({ icon, name, n, week = [], note, to }: { icon: IconName; name: string; n: number; week?: DayCount[]; note: ReactNode; to?: string }) {
  const { t } = useLook();
  const inside = <><span className="row"><span className="kpi-icon"><Icon name={icon} /></span>{name}</span><b className="num">{n}</b><span title={t('The last 7 days', 'آخر 7 أيام')}><Spark values={[...week.map((d) => d.n), n]} /></span><span className="muted small">{note || '\u00A0'}</span></>;
  return to ? <Link className="card kpi" to={to}>{inside}</Link> : <div className="card kpi">{inside}</div>;
}

function ByHour({ entries, then, name, now }: { entries: NonNullable<Data['entries']>; then: { hour: number; n: number }[]; name: string; now: number }) {
  const { t } = useLook();
  const f = useFormat(), first = Math.min(6, now, ...entries.today.map((e) => e.hour), ...then.map((e) => e.hour));
  const hours = Array.from({ length: 24 - first }, (_, i) => first + i), at = (rows: { hour: number; n: number }[], h: number) => sum(rows.filter((e) => e.hour === h));
  const today = t('Today', 'اليوم'), title = t('Gate entries by hour', 'دخول البوابات بالساعة'), before = name[0].toUpperCase() + name.slice(1);
  return (
    <ChartCard title={title} head={[t('Hour', 'الساعة'), today, ...(then.length ? [before] : [])]} rows={hours.filter((h) => h <= now || then.length).map((h) => [f.wholeHour(h), h <= now ? at(entries.today, h) : '—', ...(then.length ? [at(then, h)] : [])])}>
      <Lines title={title} labels={hours.map(f.wholeHour)} series={[{ name: today, values: hours.map((h) => (h <= now ? at(entries.today, h) : null)) }, ...(then.length ? [{ name: before, values: hours.map((h) => at(then, h)), before: true }] : [])]} />
    </ChartCard>);
}

const PAGE = { access: 'apartments?', transfer: 'apartments?kind=transfers&', profile: 'profiles?', household: 'household?', number: 'profiles?kind=numbers&' };
function Decisions({ items, all }: { items: WaitingItem[]; all: number }) {
  const { t } = useLook();
  const f = useFormat(), [more, setMore] = useState(false);
  const what = (w: WaitingItem) => w.kind === 'access' ? t(`Wants access, ${roleName(w.what as Role, t)}`, `يطلب الدخول، ${roleName(w.what as Role, t)}`) : w.kind === 'transfer' ? t('Buys this apartment', 'يشتري هذه الشقة') : w.kind === 'number' ? t('Lost their sign-in number', 'فقد رقم الدخول') : w.kind === 'household' && w.what === 'new_member' ? t('New household member', 'فرد جديد في الأسرة') : t(`New ${changeName(w.what as Change, t).toLowerCase()}`, `تعديل ${changeName(w.what as Change, t)}`);
  return (
    <section className="card card-list">
      <div className="head"><h2>{t('Needs your decision', 'يحتاج قرارك')}</h2></div>
      {items.length ? items.slice(0, more ? undefined : 5).map((w) => (
        <Link key={w.kind + w.id} className="item" to={`${PAGE[w.kind]}id=${w.id}&from=overview`}><Avatar name={w.name ?? '?'} /><span className="grow two-line"><span className="strong cut">{w.name}</span><span className="cut">{w.unit} · {what(w)}</span></span>
          {Date.now() - Date.parse(w.created_at) > 864e5 && <Tag tone="bad">{t('Late', 'متأخر')}</Tag>}<span className="muted small">{f.ago(w.created_at)}</span><Icon name="next" size={16} turn /></Link>))
        : <Empty icon="check"><h2>{t('Nothing is waiting', 'لا يوجد شيء في الانتظار')}</h2><p>{t('New requests show up here.', 'تظهر الطلبات الجديدة هنا.')}</p></Empty>}
      {items.length > 5 && <div className="foot"><Button look="plain" onClick={() => setMore(!more)}>{more ? t('Show fewer', 'عرض أقل') : t(`See all ${items.length}`, `عرض الكل ${items.length}`)}</Button>{more && all > items.length && <span className="muted small"> {t('The oldest ones are here. The rest are in the menu.', 'هذه الأقدم، والباقي في القائمة.')}</span>}</div>}
    </section>
  );
}
function Technicians({ people, jobs }: { people: NonNullable<Data['technicians']>; jobs: NonNullable<Data['jobs']> }) {
  const { t } = useLook();
  const f = useFormat();
  return (
    <section className="card card-list">
      <div className="head"><h2>{t('Technicians now', 'الفنيون الآن')}</h2></div>
      {people.map((p) => <div key={p.id} className="item"><Avatar name={p.full_name} /><span className="grow two-line"><span className="strong cut">{p.full_name}</span><span className="cut">{p.skills.map((s) => skillName(s, t)).join(t(', ', '، ')) || t('No speciality', 'بدون تخصص')}</span></span><span className="muted small num">{t(`${p.open} open`, `${p.open} مفتوح`)}</span></div>)}
      {!people.length && <Empty icon="tool">{t('No technicians yet. Add them in Team and permissions.', 'لا يوجد فنيون بعد. أضفهم من الفريق والصلاحيات.')}</Empty>}
      <div className="foot row between">{jobs.nobody
        ? <><span className="two-line"><span className="strong bad-text">{jobs.nobody === 1 ? t('1 request has nobody', 'طلب واحد بلا فني') : t(`${jobs.nobody} requests have nobody`, `${jobs.nobody} طلبات بلا فني`)}</span><span>{jobs.oldest_nobody && t(`The oldest came ${f.ago(jobs.oldest_nobody)}`, `الأقدم ${f.ago(jobs.oldest_nobody)}`)}</span></span><Link className="btn" to="maintenance">{t('Assign', 'تعيين')}</Link></>
        : <span className="muted">{t('Every request has a technician', 'لكل طلب فني')}</span>}</div>
    </section>
  );
}
