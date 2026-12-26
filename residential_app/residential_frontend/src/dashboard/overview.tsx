import { Link } from 'react-router';
import { pageName } from '../lib/labels';
import { useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useGet } from '../lib/query';
import type { Overview as Data } from '../lib/types';
import { Empty, Header, Loaded } from '../ui/kit';

export function Overview() {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe();
  const query = useGet<Data>('/overview');
  const links = [['access_requests', 'apartments'], ['profile_changes', 'profiles'], ['household', 'household'], ['news', 'news'], ['maintenance', 'maintenance']] as const;
  return (
    <>
      <Header title={t('Overview', 'نظرة عامة')} about={f.day(me.compound.today)} />
      <section className="tiles">
        {links.filter(([page]) => me.can[page]).map(([page, to]) => (
          <Link key={page} className="card tile" to={to}><span className="muted">{pageName(page, t)}</span><b className="num">{me.waiting[page] ?? 0}</b>
            <span className="muted small">{page === 'maintenance' ? t('without a technician', 'بدون فني') : t('waiting for you', 'في انتظارك')}</span></Link>))}
      </section>
      <Loaded query={query}>{(o) => (
        <>
          {!!o.late && <p className="note warn">{t(`${o.late} waiting for more than 24 hours. Start with these.`, `${o.late} في الانتظار لأكثر من 24 ساعة. ابدأ بها.`)}</p>}
          <section className="halves">
            {o.fees && <Link className="card pad stack" to="fees"><h2>{t("This month's fees", 'رسوم هذا الشهر')}</h2>
              <div className="row between"><b className="num">{f.money(o.fees.paid)}</b><span className="muted num">{t('of', 'من')} {f.money(o.fees.billed)}</span></div>
              <div className="bar"><i style={{ width: `${Number(o.fees.billed) ? Math.min(100, (Number(o.fees.paid) / Number(o.fees.billed)) * 100) : 0}%` }} /></div>
              <span className="muted small">{t(`${o.fees.unpaid_bills} apartments still have to pay`, `${o.fees.unpaid_bills} شقة لم تسدد بعد`)}</span></Link>}
            {o.technicians && <div className="card pad stack"><h2>{t('Technicians', 'الفنيون')}</h2>
              {o.technicians.length ? <ul className="stack">{o.technicians.map((p) => <li key={p.id} className="row between"><span className="cut">{p.full_name}</span><span className="muted num">{t(`${p.open} open`, `${p.open} مفتوح`)}</span></li>)}</ul>
                : <p className="muted">{t('No technicians yet. Add them in Team and permissions.', 'لا يوجد فنيون بعد. أضفهم من الفريق والصلاحيات.')}</p>}</div>}
            {o.bookings && <div className="card pad stack"><h2>{t("Today's bookings", 'حجوزات اليوم')}</h2>
              {o.bookings.length ? <ul className="stack">{o.bookings.map((b) => <li key={b.id} className="row"><span className="num" style={{ minWidth: 72 }}>{f.hour(b.start_time)}</span><span className="grow cut">{lang === 'ar' ? b.name_ar : b.name_en}</span><span className="muted">{b.unit}</span></li>)}</ul>
                : <p className="muted">{t('No bookings today', 'لا توجد حجوزات اليوم')}</p>}</div>}
            {o.entries && <Link className="card pad stack" to="entries"><h2>{t("Today's entries", 'دخول اليوم')}</h2><p><b className="num">{o.entries.reduce((n, e) => n + e.n, 0)}</b> <span className="muted">{t('at all gates', 'على كل البوابات')}</span></p></Link>}
            {o.guests && <Link className="card pad stack" to="passes"><h2>{t("Today's guests", 'زوار اليوم')}</h2><p><b className="num">{o.guests.arrived}</b> <span className="muted">{t(`of ${o.guests.today} arrived`, `من ${o.guests.today} وصلوا`)}</span></p></Link>}
          </section>
          {!Object.keys(me.can).length && <Empty icon="shield">{t("You don't have access to any page yet. Ask your manager.", 'ليست لديك صلاحية لأي صفحة بعد. اطلبها من مديرك.')}</Empty>}
        </>)}</Loaded>
    </>
  );
}
