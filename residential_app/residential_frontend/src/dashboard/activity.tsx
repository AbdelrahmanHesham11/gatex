import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { addDays, useFormat } from '../lib/format';
import { actionName, sectionName } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { usePages } from '../lib/query';
import type { LogLine, LogSection } from '../lib/types';
import { Button, Empty, Header, Loaded, Tag } from '../ui/kit';
import { Export } from './export';
import { Find } from './units';

const SECTIONS = ['approvals', 'units', 'maintenance', 'news', 'facilities', 'gate', 'settings_team', 'platform'] as const satisfies readonly LogSection[];

export function Activity() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), a = useAddress(), section = a.pick('section', ['all', ...SECTIONS]), person = a.number('staff_id'), [exporting, setExporting] = useState(false);
  const query = usePages<{ people: { id: number; full_name: string }[]; lines: LogLine[] }, LogLine>('/activity' + queryOf({ section, staff_id: person, q: a.late }), (p) => p.lines, (last) => `&before=${last.cursor}`);
  return (
    <>
      <Header title={t('Activity log', 'سجل النشاط')} about={t('Who did what, and when. Nobody can change this list.', 'من فعل ماذا ومتى. لا يمكن لأحد تغيير هذه القائمة.')}><Button icon="down" onClick={() => setExporting(true)}>{t('Export', 'تصدير')}</Button></Header>
      <div className="card">
        <div className="filters">
          <select className="input" aria-label={t('Section', 'القسم')} value={section} onChange={(e) => a.set({ section: e.target.value === 'all' ? null : e.target.value })}><option value="all">{t('All sections', 'كل الأقسام')}</option>{SECTIONS.map((s) => <option key={s} value={s}>{sectionName(s, t)}</option>)}</select>
          <select className="input" aria-label={t('Person', 'الشخص')} value={person ?? ''} onChange={(e) => a.set({ staff_id: e.target.value })}><option value="">{t('Everyone', 'الجميع')}</option>{query.data?.pages[0].people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
          <Find label={t('Name or apartment', 'الاسم أو الشقة')} value={a.q} onChange={(q) => a.set({ q })} />
        </div>
        <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.lines) }}>{(rows) => !rows.length ? <Empty icon="list">{t('Nothing here', 'لا يوجد شيء هنا')}</Empty>
          : <><div className="scroll"><table>
            <thead><tr><th>{t('Time', 'الوقت')}</th><th>{t('Person', 'الشخص')}</th><th>{t('What they did', 'الإجراء')}</th><th>{t('Section', 'القسم')}</th></tr></thead>
            <tbody>{rows.map((l) => <tr key={l.id}><td className="num" style={{ whiteSpace: 'nowrap' }}>{f.when(l.created_at)}</td><td>{l.name ?? (l.by_gatex ? t('GateX team', 'فريق GateX') : t('Automatic', 'تلقائي'))}</td><td><div className="strong">{actionName(l.action, t)}</div><div className="muted small text"><bdi>{l.about}</bdi></div></td><td><Tag>{sectionName(l.section, t)}</Tag></td></tr>)}</tbody></table></div>
            {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show earlier', 'عرض الأقدم')}</Button></div>}</>}</Loaded>
      </div>
      {exporting && <Export path="/activity/export" name="activity" start={addDays(me.compound.today, -30)} most={366} onClose={() => setExporting(false)} />}
    </>
  );
}
