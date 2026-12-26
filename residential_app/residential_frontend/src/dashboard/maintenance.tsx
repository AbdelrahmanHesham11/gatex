import { useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, fileUrl } from '../lib/api';
import { useFormat } from '../lib/format';
import { eventName, skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Job, JobRow } from '../lib/types';
import { Button, Empty, Fact, Failure, Header, Loaded, Phone, Tabs, Tag } from '../ui/kit';

export function Maintenance() {
  const { t } = useLook();
  const f = useFormat();
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') === 'closed' ? 'closed' : 'open', id = Number(search.get('id'));
  const query = useInfiniteQuery({
    queryKey: ['maintenance', tab], initialPageParam: '', queryFn: ({ pageParam }) => api<{ jobs: JobRow[] }>('GET', `/maintenance?tab=${tab}${pageParam}`),
    getNextPageParam: (last) => (tab === 'closed' && last.jobs.length === 30 ? `&before=${last.jobs.at(-1)!.id}` : undefined),
  });
  return (
    <>
      <Header title={t('Maintenance', 'الصيانة')} about={t('Requests without a technician come first', 'الطلبات التي بلا فني تظهر أولًا')} />
      <Tabs value={tab} onChange={(v) => setSearch({ tab: v })} options={[{ value: 'open', label: t('Open', 'مفتوحة') }, { value: 'closed', label: t('Closed', 'مغلقة') }]} />
      <div className={`split ${id ? 'open' : ''}`}>
        <div className="card"><Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.jobs) }}>{(jobs) => (
          <>
            {!jobs.length && <Empty icon="tool">{tab === 'open' ? t('Nothing to fix', 'لا يوجد ما يحتاج إصلاحًا') : t('Nothing here yet', 'لا يوجد شيء هنا بعد')}</Empty>}
            {jobs.map((j) => (
              <button key={j.id} type="button" className="item" aria-pressed={j.id === id} onClick={() => setSearch({ tab, id: String(j.id) })}>
                <span className="grow"><span className="strong cut"><bdi>{j.title ?? j.description}</bdi></span><span className="muted small cut">{j.unit} · {skillName(j.category, t)}{j.technician && ` · ${j.technician}`}</span></span>
                <JobTag j={j} /><span className="muted small">{f.ago(j.closed_at ?? j.created_at)}</span>
              </button>))}
            {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}
          </>)}</Loaded></div>
        <div className="card detail">{id
          ? <div className="pad stack" key={id}><div className="back"><Button icon="back" onClick={() => setSearch({ tab })}>{t('Back to the list', 'العودة إلى القائمة')}</Button></div><Detail id={id} /></div>
          : <Empty icon="next">{t('Choose one from the list', 'اختر من القائمة')}</Empty>}</div>
      </div>
    </>
  );
}
function JobTag({ j }: { j: JobRow }) {
  const { t } = useLook();
  if (j.status === 'closed') return j.rating ? <Tag tone="good">{t(`${j.rating} of 5`, `${j.rating} من 5`)}</Tag> : <Tag tone="good">{t('Closed', 'مغلق')}</Tag>;
  if (!j.technician_id) return <Tag tone="bad">{t('No technician', 'بدون فني')}</Tag>;
  return j.status === 'in_progress' ? <Tag tone="copper">{t('In progress', 'قيد التنفيذ')}</Tag> : <Tag tone="warn">{t('Not started', 'لم يبدأ')}</Tag>;
}

function Detail({ id }: { id: number }) {
  const { t } = useLook();
  const f = useFormat(), manage = canManage(useMe(), 'maintenance');
  const query = useGet<Job>(`/maintenance/${id}`);
  const act = useAction((v: object) => api('PATCH', `/maintenance/${id}`, v), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  return <Loaded query={query}>{(j) => (
    <>
      <div className="row between"><h2><bdi>{j.title ?? skillName(j.category, t)}</bdi></h2><JobTag j={j} /></div>
      <p className="text" dir="auto">{j.description}</p>
      {!!j.photos.length && <div className="photos">{j.photos.map((p) => <a key={p} href={fileUrl(p)} target="_blank" rel="noreferrer"><img src={fileUrl(p)} alt={t('Photo of the problem', 'صورة المشكلة')} /></a>)}</div>}
      <dl className="facts">
        <Fact name={t('Request', 'الطلب')}>R-{j.request_no} · {skillName(j.category, t)}</Fact><Fact name={t('Apartment', 'الشقة')}>{j.unit} · {j.area}</Fact><Fact name={t('Resident', 'الساكن')}>{j.resident}</Fact>
        <Fact name={t('Number', 'الرقم')}>{j.mobile && <Phone number={j.mobile} />}</Fact><Fact name={t('Technician', 'الفني')}>{j.technician}</Fact>
      </dl>
      {manage && j.status !== 'closed' && <div className="stack">
        <h2>{j.technician_id ? t('Give it to somebody else', 'تحويله إلى فني آخر') : t('Who will fix it?', 'من سيصلحه؟')}</h2>
        {!j.technicians.length && <p className="note">{t('No technicians yet. Add them in Team and permissions.', 'لا يوجد فنيون بعد. أضفهم من الفريق والصلاحيات.')}</p>}
        {j.technicians.filter((p) => p.id !== j.technician_id).map((p) => (
          <div key={p.id} className="row between"><span className="grow cut"><bdi>{p.full_name}</bdi> <span className="muted small">{t(`${p.open} open`, `${p.open} مفتوح`)}</span></span>{p.skilled && <Tag tone="good">{skillName(j.category, t)}</Tag>}
            <Button disabled={act.isPending} onClick={() => act.mutate({ action: 'assign', technician_id: p.id })}>{t('Assign', 'تعيين')}</Button></div>))}
        <Failure error={act.error} />
        {j.technician_id && <div className="row wrap">{j.status === 'received' && <Button busy={act.isPending} onClick={() => act.mutate({ action: 'start' })}>{t('Work started', 'بدأ العمل')}</Button>}<Button look="primary" icon="check" busy={act.isPending} onClick={() => act.mutate({ action: 'close' })}>{t("It's fixed, close it", 'تم الإصلاح، إغلاق')}</Button></div>}
      </div>}
      {!!j.history.length && <div className="stack"><h2>{t('History', 'السجل')}</h2><ul className="history">{j.history.map((h, i) => <li key={i}><span className="strong">{eventName(h.event, t)}</span> <span className="muted">{f.when(h.created_at)}{h.by && ` · ${h.by}`}</span></li>)}</ul></div>}
    </>)}</Loaded>;
}
