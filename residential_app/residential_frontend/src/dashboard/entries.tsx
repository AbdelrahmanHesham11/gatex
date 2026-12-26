import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { addDays, useFormat } from '../lib/format';
import { refusedWhy } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { usePages } from '../lib/query';
import type { Entry, EntryList } from '../lib/types';
import { Button, Empty, Header, Loaded, Tabs, Tag } from '../ui/kit';
import { Export } from './export';
import { Find } from './units';

const RESULT = ['all', 'entered', 'refused'] as const, KIND = ['all', 'resident', 'guest'] as const;

export function Entries() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), { today } = me.compound, asked = a.text('day'), day = asked && /^\d{4}-\d\d-\d\d$/.test(asked) && asked <= today ? asked : today;
  const result = a.pick('result', RESULT), kind = a.pick('kind', KIND), gate = a.number('gate_id'), [exporting, setExporting] = useState(false);
  const query = usePages<EntryList, Entry>('/entries' + queryOf({ day, result, kind, gate_id: gate, q: a.late }), (p) => p.entries, (last) => `&before=${last.cursor}`);
  const go = (to: string) => a.set({ day: to === today ? null : to }), counts = query.data?.pages[0].counts;
  return (
    <>
      <Header title={t('Gate entries', 'سجل البوابات')} about={t('Every scan at the gates', 'كل مسح على البوابات')}><Button icon="down" onClick={() => setExporting(true)}>{t('Export', 'تصدير')}</Button></Header>
      <div className="row wrap"><Button icon="back" aria-label={t('Day before', 'اليوم السابق')} onClick={() => go(addDays(day, -1))} />
        <input className="input" style={{ width: 'auto', minHeight: 36 }} type="date" aria-label={t('Day', 'اليوم')} max={today} value={day} onChange={(e) => e.target.value && go(e.target.value)} />
        <Button icon="next" aria-label={t('Next day', 'اليوم التالي')} disabled={day >= today} onClick={() => go(addDays(day, 1))} /><strong>{day === today ? t('Today', 'اليوم') : f.fullDay(day)}</strong></div>
      {counts && <section className="tiles">
        <div className="card tile"><span className="muted">{t('Residents', 'السكان')}</span><b>{counts.residents}</b></div><div className="card tile"><span className="muted">{t('Guests', 'الزوار')}</span><b>{counts.guests}</b></div><div className="card tile"><span className="muted">{t('Refused', 'مرفوض')}</span><b>{counts.refused}</b></div>
      </section>}
      <div className="card">
        <div className="filters">
          <Tabs value={result} onChange={(v) => a.set({ result: v === 'all' ? null : v })} options={[{ value: 'all', label: t('All', 'الكل') }, { value: 'entered', label: t('Entered', 'دخل') }, { value: 'refused', label: t('Refused', 'مرفوض') }]} />
          <select className="input" aria-label={t('Type', 'النوع')} value={kind} onChange={(e) => a.set({ kind: e.target.value === 'all' ? null : e.target.value })}><option value="all">{t('Residents and guests', 'السكان والزوار')}</option><option value="resident">{t('Residents', 'السكان')}</option><option value="guest">{t('Guests', 'الزوار')}</option></select>
          <select className="input" aria-label={t('Gate', 'البوابة')} value={gate ?? ''} onChange={(e) => a.set({ gate_id: e.target.value })}><option value="">{t('All gates', 'كل البوابات')}</option>{me.gates.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <Find label={t('Name or apartment', 'الاسم أو الشقة')} value={a.q} onChange={(q) => a.set({ q })} />
        </div>
        <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.entries) }}>{(rows) => !rows.length
          ? <Empty icon="gate">{a.q || gate || result !== 'all' || kind !== 'all' ? t('No entry matches', 'لا يوجد دخول مطابق') : t('No scans on this day', 'لا توجد عمليات مسح في هذا اليوم')}</Empty>
          : <><div className="scroll"><table>
            <thead><tr><th>{t('Time', 'الوقت')}</th><th>{t('Name', 'الاسم')}</th><th>{t('Type', 'النوع')}</th><th>{t('Apartment', 'الشقة')}</th><th>{t('Gate', 'البوابة')}</th><th>{t('Result', 'النتيجة')}</th></tr></thead>
            <tbody>{rows.map((e) => (
              <tr key={e.id}><td className="num" style={{ whiteSpace: 'nowrap' }}>{f.clock(e.occurred_at)}</td><td className="strong"><bdi>{e.person_name}</bdi></td><td>{e.kind === 'guest' ? t('Guest', 'زائر') : t('Resident', 'ساكن')}</td><td>{e.unit ?? '—'}</td><td>{e.gate}{e.guard && <div className="muted small">{e.guard}</div>}</td>
                <td><Tag tone={e.accepted ? 'good' : 'bad'}>{e.accepted ? t('Entered', 'دخل') : t('Refused', 'مرفوض')}</Tag>{e.reject_reason && <div className="muted small">{refusedWhy(e.reject_reason, t)}</div>}</td></tr>))}</tbody></table></div>
            {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button></div>}</>}</Loaded>
      </div>
      {exporting && <Export path="/entries/export" name="gate-entries" start={day} most={31} onClose={() => setExporting(false)} />}
    </>
  );
}
