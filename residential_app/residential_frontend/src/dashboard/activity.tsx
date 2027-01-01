import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { addDays, useFormat } from '../lib/format';
import { actionName, sectionName } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { usePages } from '../lib/query';
import type { LogLine, LogSection } from '../lib/types';
import { Avatar, Button, Chips, Find, Header, Loaded, Rows, Tabs, Tag, TwoLines } from '../ui/kit';
import { Export } from './export';
import { Nothing } from './queue';

const SECTIONS = ['approvals', 'units', 'maintenance', 'news', 'facilities', 'gate', 'settings_team', 'platform'] as const satisfies readonly LogSection[];

export function Activity() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), section = a.pick('section', ['all', ...SECTIONS]), person = a.number('staff_id'), [exporting, setExporting] = useState(false);
  const query = usePages<{ people: { id: number; full_name: string }[]; lines: LogLine[] }, LogLine>('/activity' + queryOf({ section, staff_id: person, q: a.late }), (p) => p.lines, (last) => `&before=${last.cursor}`);
  const people = query.data?.pages[0].people;
  return (
    <>
      <Header title={t('Activity log', 'سجل النشاط')} about={t('Who did what, and when. Nobody can change this list.', 'من فعل ماذا ومتى. لا يمكن لأحد تغيير هذه القائمة.')}><Button icon="down" onClick={() => setExporting(true)}>{t('Export', 'تصدير')}</Button></Header>
      <div className="tools">
        <Tabs value={section} onChange={(v) => a.set({ section: v === 'all' ? null : v })} options={[{ value: 'all', label: t('All', 'الكل') }, ...SECTIONS.map((s) => ({ value: s, label: sectionName(s, t) }))]} />
        <Find label={t('Name, apartment or action', 'الاسم أو الشقة أو الإجراء')} value={a.q} onChange={(q) => a.set({ q })} />
      </div>
      {!!people?.length && <Chips label={t('Person', 'الشخص')} picked={[person ?? 0]} onPick={(v) => a.set({ staff_id: v })} options={[{ value: 0, label: t('Everyone', 'الجميع') }, ...people.map((p) => ({ value: p.id, label: p.full_name }))]} />}
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.lines) }}>{(rows) => !rows.length ? <div className="card"><Nothing searched={section !== 'all' || !!person || !!a.late} text={t('Nothing here', 'لا يوجد شيء هنا')} /></div>
        : <><Rows cols="120px .9fr 2fr 180px" head={[t('Time', 'الوقت'), t('Person', 'الشخص'), t('What they did', 'الإجراء'), t('Section', 'القسم')]}>{rows.map((l) => { const name = l.name ?? (l.by_gatex ? t('GateX team', 'فريق GateX') : t('Automatic', 'تلقائي')); return (
            <div key={l.id} className="tr"><TwoLines about={f.date(l.created_at)}><span className="strong num">{f.clock(l.created_at)}</span></TwoLines><span className="row"><Avatar name={name} /><span className="cut">{name}</span></span>
              <TwoLines about={<bdi>{l.about}</bdi>}><span className="strong">{actionName(l.action, t)}</span></TwoLines><span><Tag>{sectionName(l.section, t)}</Tag></span></div>); })}</Rows>
          {query.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button></div>}</>}</Loaded>
      {exporting && <Export path="/activity/export" name="activity" start={addDays(me.compound.today, -30)} most={366} onClose={() => setExporting(false)} />}
    </>
  );
}
