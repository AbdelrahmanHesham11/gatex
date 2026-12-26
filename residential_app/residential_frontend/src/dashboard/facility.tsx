import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../lib/api';
import { addDays, addMinutes, useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Facility, FacilityHour } from '../lib/types';
import { Button, Chips, Dialog, Empty, Failure, Header, Loaded, Tag } from '../ui/kit';
import { FacilityForm, useLength, useOpening } from './facilities';

/** One facility, one day: who comes when. */
export function FacilityPage() {
  const { t, lang } = useLook();
  const id = Number(useParams().id), me = useMe(), f = useFormat(), opening = useOpening(), length = useLength(), manage = canManage(me, 'facilities');
  const list = useGet<{ facilities: Facility[] }>('/facilities');
  const [day, setDay] = useState(me.compound.today), [editing, setEditing] = useState(false), [closing, setClosing] = useState<FacilityHour | null>(null);
  const hours = useGet<{ hours: FacilityHour[] }>(`/facilities/${id}/day?day=${day}`, Number.isInteger(id));
  const open = useAction((h: FacilityHour) => api('POST', `/facilities/${id}/hours`, { open: true, day, start_time: h.start_time.slice(0, 5) }), t('The session is open again', 'تم فتح الفترة'));
  return <Loaded query={list}>{({ facilities }) => {
    const x = facilities.find((y) => y.id === id);
    if (!x) return <Empty icon="pool">{t("This facility isn't there", 'هذا المرفق غير موجود')}</Empty>;
    return (
      <>
        <Link className="muted small" to="/dashboard/facilities">{t('Facilities', 'المرافق')}</Link>
        <Header title={lang === 'ar' ? x.name_ar : x.name_en} about={`${opening(x).join(t('; ', '؛ '))} · ${length(x.session_minutes)} · ${x.mode === 'whole' ? t('One apartment at a time', 'شقة واحدة في كل مرة') : t(`${x.capacity} places`, `${x.capacity} مكان`)}`}>
          {!x.is_on && <Tag tone="warn">{t('Off: nobody can book', 'متوقف: لا يمكن الحجز')}</Tag>}{manage && <Button icon="edit" onClick={() => setEditing(true)}>{t('Edit', 'تعديل')}</Button>}</Header>
        <div className="row"><Button icon="back" aria-label={t('Day before', 'اليوم السابق')} onClick={() => setDay(addDays(day, -1))} /><strong style={{ minWidth: 130, textAlign: 'center' }}>{f.day(day)}</strong><Button icon="next" aria-label={t('Next day', 'اليوم التالي')} onClick={() => setDay(addDays(day, 1))} />
          {day !== me.compound.today && <Button look="plain" onClick={() => setDay(me.compound.today)}>{t('Today', 'اليوم')}</Button>}</div>
        <Failure error={open.error} />
        <div className="card"><Loaded query={hours}>{({ hours: all }) => all.length ? all.map((h) => (
          <div key={h.start_time} className="item wrap">
            <span className="strong num" style={{ minWidth: 150 }}>{f.hour(h.start_time)} – {f.hour(addMinutes(h.start_time, h.minutes))}</span>
            <span className="grow">{h.bookings?.map((b) => <span key={b.id}>{b.unit} · {b.name} <span className="muted small">{t(`${b.people} people, booking ${b.no}`, `${b.people} أشخاص، حجز ${b.no}`)}</span></span>) ?? <span className="muted">{h.closed ? t('Closed', 'مغلق') : h.taken_beside ? t(`An earlier booking takes ${h.taken_beside} places at this time`, `حجز سابق يشغل ${h.taken_beside} مكان في هذا الوقت`) : t('No bookings', 'لا توجد حجوزات')}</span>}</span>
            {h.closed ? <Tag tone="bad">{t('Closed', 'مغلق')}</Tag> : x.mode === 'shared' && !!h.used && <span className="muted num">{h.used} / {h.capacity}</span>}
            {manage && !h.over && (h.closed ? <Button busy={open.isPending} onClick={() => open.mutate(h)}>{t('Open again', 'فتح')}</Button> : <Button look="plain" onClick={() => setClosing(h)}>{t('Close', 'إغلاق')}</Button>)}
          </div>)) : <Empty icon="pool">{t('Not open on this day', 'لا يعمل في هذا اليوم')}</Empty>}</Loaded></div>
        {editing && <FacilityForm facility={x} onClose={() => setEditing(false)} />}
        {closing && <CloseHour id={id} day={day} h={closing} onClose={() => setClosing(null)} />}
      </>);
  }}</Loaded>;
}

function CloseHour({ id, day, h, onClose }: { id: number; day: string; h: FacilityHour; onClose: () => void }) {
  const { t, lang } = useLook();
  const { reasons } = useMe(), f = useFormat();
  const [reason, setReason] = useState('');
  const close = useAction(() => api('POST', `/facilities/${id}/hours`, { open: false, day, start_time: h.start_time.slice(0, 5), reason }), t('The session is closed', 'تم إغلاق الفترة'), onClose);
  const n = h.bookings?.length ?? 0;
  return (
    <Dialog title={t(`Close ${f.day(day)}, ${f.hour(h.start_time)}`, `إغلاق ${f.day(day)}، ${f.hour(h.start_time)}`)} onClose={onClose}>
      {!!n && <p className="note warn">{t(`Bookings that will be cancelled: ${n}. These residents are told why.`, `حجوزات ستُلغى: ${n}. سيتم إبلاغ هؤلاء السكان بالسبب.`)}</p>}
      <Chips options={reasons.filter((r) => r.flow === 'booking').map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} picked={[reason]} onPick={setReason} />
      <Failure error={close.error} />
      <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="danger" disabled={!reason} busy={close.isPending} onClick={() => close.mutate()}>{t('Close this session', 'إغلاق هذه الفترة')}</Button></div>
    </Dialog>
  );
}
