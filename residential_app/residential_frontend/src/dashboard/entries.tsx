import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { addDays, useFormat } from '../lib/format';
import { refusedWhy } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { usePages } from '../lib/query';
import type { Entry, EntryList } from '../lib/types';
import { Avatar, Button, Chips, Find, Header, Loaded, Rows, Tabs, Tag, TwoLines } from '../ui/kit';
import { Export } from './export';
import { Nothing } from './queue';

export function Entries() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), { today } = me.compound, asked = a.text('day'), day = asked && /^\d{4}-\d\d-\d\d$/.test(asked) && asked <= today ? asked : today;
  // Notifications link here with result=refused
  const gate = a.number('gate_id'), show = a.text('result') === 'refused' ? 'refused' : a.pick('kind', ['all', 'resident', 'guest']), [exporting, setExporting] = useState(false);
  const query = usePages<EntryList, Entry>('/entries' + queryOf({ day, gate_id: gate, q: a.late, ...(show === 'refused' ? { result: 'refused' } : show !== 'all' ? { kind: show, result: 'entered' } : {}) }), (p) => p.entries, (last) => `&before=${last.cursor}`);
  const go = (to: string) => a.set({ day: to === today ? null : to }), counts = query.data?.pages[0].counts;
  return (
    <>
      <Header title={t('Gate entries', 'سجل البوابات')} about={day === today ? t(`Every scan at the gates today, ${f.day(day)}`, `كل مسح على البوابات اليوم، ${f.day(day)}`) : t(`Every scan at the gates on ${f.fullDay(day)}`, `كل مسح على البوابات في ${f.fullDay(day)}`)}>
        <div className="row" style={{ gap: 6 }}><Button icon="back" aria-label={t('Day before', 'اليوم السابق')} onClick={() => go(addDays(day, -1))} />
          <input className="input" style={{ width: 'auto', minHeight: 36, fontSize: 13 }} type="date" aria-label={t('Day', 'اليوم')} max={today} value={day} onChange={(e) => e.target.value && go(e.target.value)} />
          <Button icon="next" aria-label={t('Next day', 'اليوم التالي')} disabled={day >= today} onClick={() => go(addDays(day, 1))} /></div>
        <Button icon="down" onClick={() => setExporting(true)}>{t('Export', 'تصدير')}</Button></Header>
      <div className="tools">
        <Tabs value={show} onChange={(v) => a.set({ kind: v === 'all' || v === 'refused' ? null : v, result: v === 'refused' ? v : null })} options={[{ value: 'all', label: t('All', 'الكل'), count: counts && counts.residents + counts.guests + counts.refused }, { value: 'resident', label: t('Residents', 'السكان'), count: counts?.residents }, { value: 'guest', label: t('Guests', 'الزوار'), count: counts?.guests }, { value: 'refused', label: t('Not accepted', 'مرفوض'), count: counts?.refused }]} />
        <Find label={t('Name or apartment', 'الاسم أو الشقة')} value={a.q} onChange={(q) => a.set({ q })} />
      </div>
      {me.gates.length > 1 && <Chips label={t('Gate', 'البوابة')} picked={[gate ?? 0]} onPick={(v) => a.set({ gate_id: v })} options={[{ value: 0, label: t('All gates', 'كل البوابات') }, ...me.gates.map((g) => ({ value: g.id, label: g.name }))]} />}
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.entries) }}>{(rows) => rows.length ? (
        <>
          <Rows cols="96px 1.4fr 110px .8fr .9fr 1.5fr" head={[t('Time', 'الوقت'), t('Name', 'الاسم'), t('Type', 'النوع'), t('Apartment', 'الشقة'), t('Gate', 'البوابة'), t('Result', 'النتيجة')]}>{rows.map((e) => (
            <div key={e.id} className="tr"><span className="strong num">{f.clock(e.occurred_at)}</span>
              <span className="row"><Avatar name={e.person_name} /><TwoLines about={e.kind === 'guest' ? t('Guest pass', 'تصريح زيارة') : t('Digital ID', 'هوية رقمية')}><bdi className="strong">{e.person_name}</bdi></TwoLines></span>
              <span>{e.kind === 'guest' ? t('Guest', 'زائر') : t('Resident', 'ساكن')}</span><span className="cut">{e.unit ?? '—'}</span><span className="muted cut">{e.gate}</span>
              <span className="row wrap" style={{ gap: '4px 10px' }}><Tag tone={e.accepted ? 'good' : 'bad'}>{e.accepted ? t('Entered', 'دخل') : t('Not accepted', 'مرفوض')}</Tag>{e.reject_reason && <span className="muted small">{refusedWhy(e.reject_reason, t)}</span>}</span></div>))}</Rows>
          <div className="row between"><span className="muted small">{t(`Showing the latest ${rows.length} entries`, `آخر ${rows.length} عملية دخول`)}</span>{query.hasNextPage && <Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button>}</div>
        </>) : <div className="card"><Nothing searched={!!a.q || !!gate || show !== 'all'} text={t('No scans on this day', 'لا توجد عمليات مسح في هذا اليوم')} /></div>}</Loaded>
      {exporting && <Export path="/entries/export" name="gate-entries" start={day} most={31} onClose={() => setExporting(false)} />}
    </>
  );
}
