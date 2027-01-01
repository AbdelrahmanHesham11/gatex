import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { passStatusTag, refusedWhy } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Pass, PassList, PassRow } from '../lib/types';
import { Icon } from '../ui/icon';
import { Avatar, Button, Card, Chips, Fact, Find, Header, History, Loaded, Open, Phone, Rows, Tabs, Tag, TwoLines } from '../ui/kit';
import { Nothing, Why } from './queue';
import { AreaFilter } from './units';

const TABS = ['today', 'coming', 'past', 'cancelled'] as const;

export function Passes() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), tab = a.pick('tab', TABS), status = a.pick('status', ['all', 'active', 'entered']), area = a.number('area_id'), id = a.number('id');
  const query = usePages<PassList, PassRow>('/passes' + queryOf({ tab, status, area_id: area, q: a.late }), (p) => p.passes, (last) => `&after=${last.id}`);
  const today = query.data?.pages[0].today;
  if (id) return <PassPage key={id} id={id} back={{ label: t('Guest passes', 'تصاريح الزوار'), onClick: () => a.set({ id: null }) }} />;
  return (
    <>
      <Header title={t('Guest passes', 'تصاريح الزوار')} about={t('Passes that residents made for their guests', 'تصاريح أنشأها السكان لزوارهم')} />
      <div className="tools">
        <Tabs value={tab} onChange={(v) => a.set({ tab: v, status: null })} options={[{ value: 'today', label: t('Today', 'اليوم'), count: today?.passes }, { value: 'coming', label: t('Upcoming', 'القادمة') }, { value: 'past', label: t('Past', 'السابقة') }, { value: 'cancelled', label: t('Cancelled', 'الملغاة') }]} />
        <Find label={t('Guest, resident or apartment', 'الزائر أو الساكن أو الشقة')} value={a.q} onChange={(q) => a.set({ q })} />
      </div>
      <div className="row wrap">{tab === 'today' && <Chips label={t('Status', 'الحالة')} picked={[status]} onPick={(v) => a.set({ status: v === 'all' ? null : v })} options={[{ value: 'all', label: t('All', 'الكل') }, { value: 'active', label: `${t('Not here yet', 'لم يصل بعد')} ${today?.expected ?? ''}` }, { value: 'entered', label: `${t('Entered', 'دخل')} ${today?.entered ?? ''}` }]} />}<AreaFilter value={area} onChange={(v) => a.set({ area_id: v })} /></div>
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.passes) }}>{(rows) => rows.length ? (
        <>
          <Rows cols="1.3fr 1.1fr 150px 1.2fr 130px" head={[t('Guest', 'الزائر'), t('Resident', 'الساكن'), t('Day', 'اليوم'), t('Entry', 'الدخول'), t('Status', 'الحالة')]}>{rows.map((p) => { const [tone, label] = passStatusTag(p.status, t, p.visit_date > me.compound.today); return (
            <div key={p.id} className="tr link"><span className="row"><Avatar name={p.guest_name} /><TwoLines about={`G-${p.pass_no}`}><Open onClick={() => a.set({ id: p.id }, false)}><bdi>{p.guest_name}</bdi></Open></TwoLines></span>
              <TwoLines about={p.unit}><bdi>{p.resident ?? '—'}</bdi></TwoLines><span>{p.visit_date === me.compound.today ? t('Today', 'اليوم') : f.day(p.visit_date)}</span>
              <span className="muted">{p.entered_at ? [f.clock(p.entered_at), p.gate].filter(Boolean).join(t(', ', '، ')) : p.status === 'active' ? t('Not yet', 'لم يدخل بعد') : '–'}</span><span><Tag tone={tone}>{label}</Tag></span></div>); })}</Rows>
          {query.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show more', 'عرض المزيد')}</Button></div>}
        </>) : <div className="card"><Nothing searched={!!a.late || !!area || status !== 'all'} text={t('No passes here', 'لا توجد تصاريح هنا')} /></div>}</Loaded>
    </>
  );
}

function PassPage({ id, back }: { id: number; back: { label: string; onClick: () => void } }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), query = useGet<Pass>(`/passes/${id}`), [asking, setAsking] = useState(false);
  const cancel = useAction((v: { reason: string; note?: string }) => api('POST', `/passes/${id}/cancel`, v), t('Pass cancelled. The resident is notified.', 'أُلغي التصريح وأُبلغ الساكن.'), () => setAsking(false));
  return <Loaded query={query}>{(p) => {
    const [tone, label] = passStatusTag(p.status, t, p.visit_date > me.compound.today), day = p.visit_date === me.compound.today ? t('Today', 'اليوم') : f.fullDay(p.visit_date), refused = p.scans.filter((s) => !s.accepted).at(-1);
    const why = [lang === 'ar' ? p.reason_ar : p.reason_en, p.note].filter(Boolean).join('\n');
    return (
      <>
        <Header back={back} title={p.guest_name} before={<Avatar name={p.guest_name} size="big" />} tag={<Tag tone={tone}>{label}</Tag>} about={`G-${p.pass_no}, ${day}`} />
        <div className="cols">
          <div>
            {refused && <p className="banner"><Icon name="alert" /><span>{t(`Tried to enter ${f.when(refused.occurred_at)}, ${refused.gate}`, `حاول الدخول ${f.when(refused.occurred_at)}، ${refused.gate}`)}{refused.reject_reason && `. ${refusedWhy(refused.reject_reason, t)}`}</span></p>}
            <Card title={t('Pass', 'التصريح')}><dl className="facts"><Fact name={t('Pass number', 'رقم التصريح')}>G-{p.pass_no}</Fact><Fact name={t('Day', 'اليوم')}>{day}</Fact><Fact name={t('Entry', 'الدخول')}>{p.entered_at ? [f.when(p.entered_at), p.gate].filter(Boolean).join(t(', ', '، ')) : t('Not yet', 'لم يدخل بعد')}</Fact><Fact name={t('Can be used', 'يُستخدم')}>{t('Once', 'مرة واحدة')}</Fact><Fact name={t("Guest's number", 'رقم الزائر')}>{p.guest_mobile && <Phone number={p.guest_mobile} />}</Fact></dl></Card>
            <Card title={t('Resident', 'الساكن')}><dl className="facts"><Fact name={t('Name', 'الاسم')}>{p.resident}</Fact><Fact name={t('Apartment', 'الشقة')}>{p.unit}</Fact><Fact name={t('Area', 'المنطقة')}>{p.area}</Fact><Fact name={t('Mobile', 'الموبايل')}>{p.resident_mobile && <Phone number={p.resident_mobile} />}</Fact></dl></Card>
          </div>
          <div>
            {(!p.can_cancel || canManage(me, 'guest_passes')) && <Card title={t('Decision', 'القرار')}>{!p.can_cancel ? <p>{p.status === 'entered' ? t('The guest has already entered.', 'دخل الزائر بالفعل.') : p.status === 'cancelled' ? why || t('This pass was cancelled.', 'أُلغي هذا التصريح.') : t("This pass can't be used anymore.", 'لم يعد هذا التصريح صالحًا.')}</p>
              : asking ? <Why flow="pass" question={t('Why are you cancelling it?', 'لماذا تلغي التصريح؟')} sendLabel={t('Cancel pass', 'إلغاء التصريح')} busy={cancel.isPending} error={cancel.error} onBack={() => setAsking(false)} onSend={(reason, note) => cancel.mutate({ reason, note })} />
                : <><p className="muted">{t('The QR code stops working right away, and the resident gets a notification.', 'يتوقف رمز QR فورًا ويصل إشعار للساكن.')}</p><Button look="danger" big onClick={() => setAsking(true)}>{t('Cancel this pass', 'إلغاء التصريح')}</Button></>}</Card>}
            <Card title={t('History', 'السجل')}><History items={[{ title: t('Pass made by the resident', 'أنشأ الساكن التصريح'), about: f.when(p.created_at) },
              ...p.scans.map((s) => ({ title: s.accepted ? t('Entered', 'دخل') : t('Not accepted', 'مرفوض'), about: `${f.when(s.occurred_at)}, ${s.gate}${s.reject_reason ? `\n${refusedWhy(s.reject_reason, t)}` : ''}` })),
              ...(p.cancelled_at ? [{ title: t('Cancelled', 'أُلغي'), about: [`${f.when(p.cancelled_at)} · ${p.cancelled_by ?? (p.cancelled_by_system ? 'GateX' : t('by the resident', 'بواسطة الساكن'))}`, why].filter(Boolean).join('\n') }] : []),
              ...(p.status === 'missed' ? [{ title: t('Not used on its day', 'لم يُستخدم في يومه'), about: day }] : []), ...(p.status === 'active' ? [{ title: t('Waiting for the guest', 'في انتظار الزائر'), wait: true }] : [])]} /></Card>
          </div>
        </div>
      </>);
  }}</Loaded>;
}
