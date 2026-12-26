import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { passStatusTag, refusedWhy } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Pass, PassList, PassRow } from '../lib/types';
import { Area, Avatar, Button, Chips, Empty, Fact, Failure, Header, Loaded, Phone, Tabs, Tag } from '../ui/kit';
import { AreaFilter, Find } from './units';

const TABS = ['today', 'coming', 'past'] as const, STATUS = ['all', 'active', 'entered', 'missed', 'cancelled'] as const;

export function Passes() {
  const { t } = useLook();
  const f = useFormat(), a = useAddress(), tab = a.pick('tab', TABS), status = a.pick('status', STATUS), area = a.number('area_id'), id = a.number('id');
  const query = usePages<PassList, PassRow>('/passes' + queryOf({ tab, status, area_id: area, q: a.late }), (p) => p.passes, (last) => `&after=${last.id}`);
  const today = query.data?.pages[0].today;
  return (
    <>
      <Header title={t('Guest passes', 'تصاريح الزوار')} about={today ? t(`Today: ${today.entered} entered, ${today.expected} still expected`, `اليوم: دخل ${today.entered} ومتوقع ${today.expected}`) : t('Passes that residents made for their guests', 'تصاريح أنشأها السكان لزوارهم')} />
      <Tabs value={tab} onChange={(v) => a.set({ tab: v, status: null, id: null })} options={[{ value: 'today', label: t('Today', 'اليوم') }, { value: 'coming', label: t('Coming days', 'الأيام القادمة') }, { value: 'past', label: t('Past', 'السابقة') }]} />
      <div className={`split ${id ? 'open' : ''}`}>
        <div className="card">
          <div className="filters">
            <select className="input" aria-label={t('Status', 'الحالة')} value={status} onChange={(e) => a.set({ status: e.target.value === 'all' ? null : e.target.value, id: null })}>{STATUS.filter((s) => tab === 'today' || (tab === 'coming' ? s !== 'entered' && s !== 'missed' : s !== 'active')).map((s) => <option key={s} value={s}>{s === 'all' ? t('Every status', 'كل الحالات') : passStatusTag(s, t, tab === 'coming')[1]}</option>)}</select>
            <AreaFilter value={area} onChange={(v) => a.set({ area_id: v, id: null })} />
            <Find label={t('Guest, apartment or G-1001', 'الزائر أو الشقة أو G-1001')} value={a.q} onChange={(q) => a.set({ q })} />
          </div>
          <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.passes) }}>{(rows) => (
            <>
              {!rows.length && <Empty icon="ticket">{a.q || area || status !== 'all' ? t('No pass matches', 'لا يوجد تصريح مطابق') : t('No passes here', 'لا توجد تصاريح هنا')}</Empty>}
              {rows.map((p) => { const [tone, label] = passStatusTag(p.status, t, tab === 'coming'); return (
                <button key={p.id} type="button" className="item" aria-pressed={p.id === id} onClick={() => a.set({ id: p.id }, false)}><Avatar name={p.guest_name} />
                  <span className="grow"><span className="strong cut"><bdi>{p.guest_name}</bdi></span><span className="muted small cut">{p.unit}{p.resident && <> · <bdi>{p.resident}</bdi></>}</span></span>
                  {tab !== 'today' && <span className="muted small">{f.day(p.visit_date)}</span>}<Tag tone={tone}>{label}</Tag></button>); })}
              {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show more', 'عرض المزيد')}</Button></div>}
            </>)}</Loaded>
        </div>
        <div className="card detail">{id ? <div className="pad stack" key={id}><div className="back"><Button icon="back" onClick={() => a.set({ id: null })}>{t('Back to the list', 'العودة إلى القائمة')}</Button></div><Detail id={id} /></div>
          : <Empty icon="next">{t('Choose one from the list', 'اختر من القائمة')}</Empty>}</div>
      </div>
    </>
  );
}

function Detail({ id }: { id: number }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), query = useGet<Pass>(`/passes/${id}`);
  const [asking, setAsking] = useState(false), [reason, setReason] = useState(''), [note, setNote] = useState('');
  const cancel = useAction(() => api('POST', `/passes/${id}/cancel`, { reason, note: note.trim() || undefined }), t('Cancelled. The resident was told.', 'تم الإلغاء وإبلاغ الساكن.'), () => setAsking(false));
  return (
    <Loaded query={query}>{(p) => {
      const [tone, label] = passStatusTag(p.status, t, p.visit_date > me.compound.today);
      return (
        <>
          <div className="row"><Avatar name={p.guest_name} /><div className="grow"><h2><bdi>{p.guest_name}</bdi></h2><p className="muted small">G-{p.pass_no} · {f.fullDay(p.visit_date)}</p></div><Tag tone={tone}>{label}</Tag></div>
          <dl className="facts">
            <Fact name={t("Guest's number", 'رقم الزائر')}>{p.guest_mobile && <Phone number={p.guest_mobile} />}</Fact><Fact name={t('Apartment', 'الشقة')}>{p.unit} · {p.area}</Fact><Fact name={t('Resident', 'الساكن')}>{p.resident}</Fact><Fact name={t("Resident's number", 'رقم الساكن')}>{p.resident_mobile && <Phone number={p.resident_mobile} />}</Fact>
            <Fact name={t('Made', 'أُنشئ')}>{f.when(p.created_at)}</Fact><Fact name={t('Entered', 'دخل')}>{p.entered_at && `${f.when(p.entered_at)} · ${p.gate ?? ''}`}</Fact>
            <Fact name={t('Cancelled', 'أُلغي')}>{p.cancelled_at && `${f.when(p.cancelled_at)} · ${p.cancelled_by ?? (p.cancelled_by_system ? 'GateX' : t('by the resident', 'بواسطة الساكن'))}`}</Fact><Fact name={t('Why', 'السبب')}>{lang === 'ar' ? p.reason_ar : p.reason_en}</Fact><Fact name={t('Note', 'ملاحظة')}>{p.note}</Fact>
          </dl>
          {!!p.scans.length && <div className="stack"><h2>{t('At the gate', 'على البوابة')}</h2><ul className="history">{p.scans.map((s, i) => <li key={i}><span className="strong">{s.accepted ? t('Entered', 'دخل') : t('Refused', 'مرفوض')}</span> <span className="muted">{f.when(s.occurred_at)} · {s.gate}</span>{s.reject_reason && <p>{refusedWhy(s.reject_reason, t)}</p>}</li>)}</ul></div>}
          {p.can_cancel && canManage(me, 'guest_passes') && (asking ? (
            <div className="stack"><h2>{t('Why?', 'لماذا؟')}</h2>
              <Chips options={me.reasons.filter((r) => r.flow === 'pass').map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} picked={[reason]} onPick={setReason} />
              <Area label={t('Note for your team (optional)', 'ملاحظة لفريقك (اختياري)')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /><Failure error={cancel.error} />
              <div className="row"><Button look="danger" disabled={!reason} busy={cancel.isPending} onClick={() => cancel.mutate()}>{t('Cancel this pass', 'إلغاء التصريح')}</Button><Button look="plain" onClick={() => setAsking(false)}>{t('Back', 'رجوع')}</Button></div></div>)
            : <div className="stack"><p className="muted small">{t('The code stops working right away, and the resident is told why.', 'يتوقف الرمز فورًا ويُبلَّغ الساكن بالسبب.')}</p><div><Button look="danger" onClick={() => setAsking(true)}>{t('Cancel this pass', 'إلغاء التصريح')}</Button></div></div>)}
        </>);
    }}</Loaded>
  );
}
