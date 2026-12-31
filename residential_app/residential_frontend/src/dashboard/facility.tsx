import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../lib/api';
import { addDays, addMinutes, useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Facility, FacilityHour } from '../lib/types';
import { Button, Dialog, Empty, Failure, Header, Loaded, Radios, Tag, TwoLines } from '../ui/kit';
import { FacilityForm, useLength, useOpening } from './facilities';

/** One facility, one day: who comes when. */
export function FacilityPage() {
  const { t, lang } = useLook();
  const id = Number(useParams().id), go = useNavigate(), me = useMe(), f = useFormat(), opening = useOpening(), length = useLength(), manage = canManage(me, 'facilities');
  const list = useGet<{ facilities: Facility[] }>('/facilities');
  const [day, setDay] = useState(me.compound.today), [editing, setEditing] = useState(false), [closing, setClosing] = useState<FacilityHour | null>(null);
  const hours = useGet<{ hours: FacilityHour[] }>(`/facilities/${id}/day?day=${day}`, Number.isInteger(id));
  const open = useAction((h: FacilityHour) => api('POST', `/facilities/${id}/hours`, { open: true, day, start_time: h.start_time.slice(0, 5) }), t('The session is open again', 'تم فتح الفترة'));
  return <Loaded query={list}>{({ facilities }) => {
    const x = facilities.find((y) => y.id === id);
    if (!x) return <Empty icon="pool">{t("This facility isn't there", 'هذا المرفق غير موجود')}</Empty>;
    return (
      <>
        <Header back={{ label: t('Facilities', 'المرافق'), onClick: () => go('/dashboard/facilities') }} title={lang === 'ar' ? x.name_ar : x.name_en} about={`${opening(x).join(t('; ', '؛ '))} · ${length(x.session_minutes)} · ${x.mode === 'whole' ? t('One apartment at a time', 'شقة واحدة في كل مرة') : t(`${x.capacity} places`, `${x.capacity} مكان`)}`}>
          {!x.is_on && <Tag tone="warn">{t('Off: nobody can book', 'متوقف: لا يمكن الحجز')}</Tag>}{manage && <Button icon="edit" onClick={() => setEditing(true)}>{t('Edit', 'تعديل')}</Button>}</Header>
        <div className="row"><Button icon="back" aria-label={t('Day before', 'اليوم السابق')} onClick={() => setDay(addDays(day, -1))} /><strong style={{ minWidth: 130, textAlign: 'center' }}>{f.day(day)}</strong><Button icon="next" aria-label={t('Next day', 'اليوم التالي')} onClick={() => setDay(addDays(day, 1))} />
          {day !== me.compound.today && <Button look="plain" onClick={() => setDay(me.compound.today)}>{t('Today', 'اليوم')}</Button>}</div>
        <Failure error={open.error} />
        <div className="card"><Loaded query={hours}>{({ hours: all }) => all.length ? all.map((h) => (
          <div key={h.start_time} className="item wrap">
            <span className="strong num" style={{ minWidth: 150 }}>{f.hour(h.start_time)} – {f.hour(addMinutes(h.start_time, h.minutes))}</span>
            <span className="grow">{h.bookings?.map((b) => <span key={b.id}><Link className="strong" to={`/dashboard/facilities?booking=${b.id}`}>{b.unit} · {b.name}</Link> <span className="muted small">{t(`${b.people === 1 ? '1 person' : `${b.people} people`}, booking ${b.no}`, `${b.people === 1 ? 'شخص واحد' : `${b.people} أشخاص`}، حجز ${b.no}`)}</span></span>) ?? <span className="muted">{h.closed ? t('Closed', 'مغلق') : h.taken_beside ? t(`An earlier booking takes ${h.taken_beside} places at this time`, `حجز سابق يشغل ${h.taken_beside} مكان في هذا الوقت`) : t('No bookings', 'لا توجد حجوزات')}</span>}</span>
            {h.closed ? <Tag tone="bad">{t('Closed', 'مغلق')}</Tag> : x.mode === 'shared' && !!h.used && <span className="muted num">{h.used} / {h.capacity}</span>}
            {manage && !h.over && (h.closed ? <Button busy={open.isPending} onClick={() => open.mutate(h)}>{t('Open again', 'فتح')}</Button> : <Button look="plain" onClick={() => setClosing(h)}>{t('Close', 'إغلاق')}</Button>)}
          </div>)) : <Empty icon="pool">{t('Not open on this day', 'لا يعمل في هذا اليوم')}</Empty>}</Loaded></div>
        {editing && <FacilityForm facility={x} onClose={() => setEditing(false)} />}
        {closing && <Session x={x} day={day} h={closing} closing onBooking={(b) => go(`/dashboard/facilities?booking=${b}`)} onClose={() => setClosing(null)} />}
      </>);
  }}</Loaded>;
}

/** One session: who comes, and closing it or opening it again. Closing asks for a reason, because the people who booked read it. */
export function Session({ x, day, h, closing = false, onBooking, onClose }: { x: Facility; day: string; h: FacilityHour; closing?: boolean; onBooking: (id: number) => void; onClose: () => void }) {
  const { t, lang } = useLook();
  const me = useMe(), f = useFormat(), manage = canManage(me, 'facilities') && !h.over, n = h.bookings?.length ?? 0;
  const [asking, setAsking] = useState(closing), [reason, setReason] = useState<string | null>(null);
  const send = useAction((open: boolean) => api('POST', `/facilities/${x.id}/hours`, { open, day, start_time: h.start_time.slice(0, 5), ...(open ? {} : { reason }) }), h.closed ? t('The session is open again', 'تم فتح الفترة') : t('The session is closed', 'تم إغلاق الفترة'), onClose);
  return (
    <Dialog look="drawer" title={lang === 'ar' ? x.name_ar : x.name_en} about={`${f.day(day)}, ${f.hour(h.start_time)} – ${f.hour(addMinutes(h.start_time, h.minutes))}`} onClose={onClose}>
      {!!n && !asking && <div className="lines">{h.bookings!.map((b) => <button key={b.id} type="button" className="row wide" style={{ minHeight: 56 }} onClick={() => onBooking(b.id)}><span className="grow"><TwoLines about={t(`${b.unit}, ${b.people === 1 ? '1 person' : `${b.people} people`}`, `${b.unit}، ${b.people === 1 ? 'شخص واحد' : `${b.people} أشخاص`}`)}><span className="strong">{b.name ?? b.unit}</span></TwoLines></span><span className="muted small">{t('Open', 'فتح')}</span></button>)}</div>}
      {asking ? <>
        {!!n && <p className="note warn">{t(`Bookings that will be cancelled: ${n}. These residents are told why.`, `حجوزات ستُلغى: ${n}. سيتم إبلاغ هؤلاء السكان بالسبب.`)}</p>}
        <div><h3>{t('Why are you closing it?', 'لماذا تغلقها؟')}</h3><Radios label={t('Why are you closing it?', 'لماذا تغلقها؟')} value={reason} onChange={setReason} options={me.reasons.filter((r) => r.flow === 'booking').map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} /></div>
      </> : !n && <p className="muted">{h.closed ? t('This time is closed. Open it so residents can book it.', 'هذا الموعد مغلق. افتحه ليتمكن السكان من حجزه.') : t('Nobody booked this time. You can close it for cleaning or repairs.', 'لم يحجز أحد هذا الموعد. يمكنك إغلاقه للتنظيف أو الإصلاح.')}</p>}
      <Failure error={send.error} />
      {manage && (h.closed ? <Button look="primary" big busy={send.isPending} onClick={() => send.mutate(true)}>{t('Open this time', 'فتح هذا الموعد')}</Button>
        : asking ? <div className="dialog-foot"><Button onClick={() => (closing ? onClose() : setAsking(false))}>{t('Back', 'رجوع')}</Button><Button look="sure" disabled={!reason} busy={send.isPending} onClick={() => send.mutate(false)}>{t('Close this session', 'إغلاق هذه الفترة')}</Button></div>
          : <Button big look={n ? 'danger' : undefined} onClick={() => setAsking(true)}>{t('Close this time', 'إغلاق هذا الموعد')}</Button>)}
    </Dialog>
  );
}
