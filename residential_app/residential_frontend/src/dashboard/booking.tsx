import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Booking } from '../lib/types';
import { Button, Card, Fact, Header, History, Loaded, Phone, Tag } from '../ui/kit';
import { useLength } from './facilities';
import { Why } from './queue';

/** One booking, who made it, and cancelling it with a reason. */
export function BookingPage({ id, back }: { id: number; back: { label: string; onClick: () => void } }) {
  const { t, lang } = useLook();
  const f = useFormat(), length = useLength(), manage = canManage(useMe(), 'facilities'), query = useGet<Booking>(`/bookings/${id}`);
  const [asking, setAsking] = useState(false);
  const cancel = useAction((v: { reason: string; note?: string }) => api('POST', `/bookings/${id}/cancel`, v), t('Booking cancelled. The resident is notified.', 'أُلغي الحجز وأُبلغ الساكن.'), () => setAsking(false));
  const name = (x: { name_en: string; name_ar: string }) => (lang === 'ar' ? x.name_ar : x.name_en);
  return <Loaded query={query}>{(b) => (
    <>
      <Header back={back} title={name(b)} tag={b.status === 'booked' ? <Tag tone="copper">{t('Booked', 'محجوز')}</Tag> : <Tag>{t('Cancelled', 'ملغى')}</Tag>} about={`${f.day(b.day)}, ${f.hour(b.start_time)}`} />
      <div className="cols">
        <div>
          <Card title={t('Booking', 'الحجز')}><dl className="facts"><Fact name={t('Number', 'الرقم')}>{b.booking_no}</Fact><Fact name={t('Facility', 'المرفق')}><Link to={`/dashboard/facilities/${b.facility_id}`}>{name(b)}</Link></Fact><Fact name={t('Day', 'اليوم')}>{f.day(b.day)}</Fact><Fact name={t('Starts at', 'يبدأ الساعة')}>{f.hour(b.start_time)}</Fact><Fact name={t('Length', 'المدة')}>{length(b.minutes)}</Fact>{b.mode === 'shared' && <Fact name={t('People', 'الأشخاص')}>{b.people}</Fact>}</dl></Card>
          <Card title={t('Resident', 'الساكن')}><dl className="facts"><Fact name={t('Name', 'الاسم')}>{b.resident}</Fact><Fact name={t('Apartment', 'الشقة')}>{b.unit}</Fact><Fact name={t('Mobile', 'الموبايل')}>{b.mobile && <Phone number={b.mobile} />}</Fact></dl></Card>
          <Card title={t('Other bookings of this apartment', 'حجوزات أخرى لهذه الشقة')}>{b.others.length ? <div className="lines">{b.others.map((o) => <Link key={o.id} className="row between" style={{ minHeight: 44 }} to={`/dashboard/facilities?booking=${o.id}`}><span className="strong">{name(o)}</span><span className="muted small">{f.day(o.day)}, {f.hour(o.start_time)}</span></Link>)}</div> : <p className="muted">{t('No other bookings in the next 7 days.', 'لا توجد حجوزات أخرى خلال 7 أيام.')}</p>}</Card>
        </div>
        <div>
          {b.can_cancel && manage && <Card title={t('Decision', 'القرار')}>{asking
            ? <Why flow="booking" question={t('Why are you cancelling it?', 'لماذا تلغي الحجز؟')} sendLabel={t('Cancel booking', 'إلغاء الحجز')} busy={cancel.isPending} error={cancel.error} onBack={() => setAsking(false)} onSend={(reason, note) => cancel.mutate({ reason, note })} />
            : <><p className="muted">{t('If you cancel, the resident gets a notification and the time becomes free.', 'عند الإلغاء يصل إشعار للساكن ويصبح الموعد متاحًا.')}</p><Button look="danger" big onClick={() => setAsking(true)}>{t('Cancel booking', 'إلغاء الحجز')}</Button></>}</Card>}
          <Card title={t('History', 'السجل')}><History items={[{ title: t('Booked', 'تم الحجز'), about: [f.when(b.created_at), b.resident].filter(Boolean).join(' · ') },
            ...(b.cancelled_at ? [{ title: t('Cancelled', 'أُلغي'), about: [`${f.when(b.cancelled_at)} · ${b.cancelled_by ?? t('by the resident', 'بواسطة الساكن')}`, lang === 'ar' ? b.reason_ar : b.reason_en, b.note].filter(Boolean).join('\n') }] : [])]} /></Card>
        </div>
      </div>
    </>)}</Loaded>;
}
