import { useState } from 'react';
import { useAddress, queryOf } from '../lib/address';
import { api, fileUrl } from '../lib/api';
import { useFormat } from '../lib/format';
import { eventName, skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Job, JobList, JobRow } from '../lib/types';
import { Avatar, Button, Card, Chips, Fact, Failure, Find, Header, History, Loaded, Open, Phone, Radios, Rows, Stars, Tabs, Tag, TwoLines } from '../ui/kit';
import { Nothing } from './queue';

const TABS = ['open', 'received', 'in_progress', 'closed'] as const;

export function Maintenance() {
  const { t } = useLook();
  const f = useFormat(), at = useAddress(), tab = at.pick('tab', TABS), id = at.number('id');
  const query = usePages<JobList, JobRow>('/maintenance' + queryOf({ tab, q: at.late }), (p) => p.jobs, (last) => `&before=${last.id}`, tab === 'closed' ? 30 : Infinity);
  if (id) return <Detail key={id} id={id} onBack={() => at.set({ id: null })} />;
  const counts = query.data?.pages[0].counts;
  return (
    <>
      <Header title={t('Maintenance', 'الصيانة')} about={t('Requests without a technician come first', 'الطلبات التي بلا فني تظهر أولًا')} />
      <div className="tools">
        <Tabs value={tab} onChange={(v) => at.set({ tab: v })} options={[{ value: 'open', label: t('All open', 'كل المفتوحة'), count: counts && counts.received + counts.in_progress }, { value: 'received', label: t('Received', 'مستلمة'), count: counts?.received }, { value: 'in_progress', label: t('In progress', 'قيد التنفيذ'), count: counts?.in_progress }, { value: 'closed', label: t('Closed', 'مغلقة') }]} />
        <Find label={t('Number, name or technician', 'الرقم أو الاسم أو الفني')} value={at.q} onChange={(q) => at.set({ q })} />
      </div>
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.jobs) }}>{(jobs) => jobs.length ? (
        <>
          <Rows cols="84px 1.6fr 1.1fr 1fr 104px 132px" head={[t('Number', 'الرقم'), t('Problem', 'المشكلة'), t('Resident', 'الساكن'), t('Technician', 'الفني'), t('Time', 'الوقت'), tab === 'closed' ? t('Rating', 'التقييم') : t('Status', 'الحالة')]}>{jobs.map((j) => (
            <div key={j.id} className="tr link">
              <span className="muted num hide ltr">R-{j.request_no}</span>
              <span className="two-line"><Open onClick={() => at.set({ id: j.id }, false)}><bdi>{j.title ?? j.description}</bdi></Open><span className="cut">{skillName(j.category, t)}</span></span>
              <TwoLines about={j.unit}>{j.resident ?? '—'}</TwoLines>
              <span className="cut">{j.technician ?? <span className="bad-text strong">{t('No technician', 'بدون فني')}</span>}</span>
              <span className="muted">{f.ago(j.closed_at ?? j.created_at)}</span>
              <span>{j.status === 'closed' && j.rating ? <Stars n={j.rating} /> : j.status === 'closed' ? <span className="muted">{t('Not rated', 'بدون تقييم')}</span> : <JobTag j={j} />}</span>
            </div>))}</Rows>
          {query.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}
        </>) : <div className="card"><Nothing searched={!!at.late} text={tab === 'closed' ? t('Nothing here yet', 'لا يوجد شيء هنا بعد') : t('Nothing to fix', 'لا يوجد ما يحتاج إصلاحًا')} /></div>}</Loaded>
    </>
  );
}
const statusName = (s: JobRow['status'], t: ReturnType<typeof useLook>['t']) => ({ received: t('Received', 'مستلم'), in_progress: t('In progress', 'قيد التنفيذ'), closed: t('Closed', 'مغلق') })[s];
export function JobTag({ j }: { j: { status: JobRow['status'] } }) {
  const { t } = useLook();
  return <Tag tone={({ received: 'warn', in_progress: 'copper', closed: 'good' } as const)[j.status]}>{statusName(j.status, t)}</Tag>;
}

function Detail({ id, onBack }: { id: number; onBack: () => void }) {
  const { t } = useLook();
  const f = useFormat(), manage = canManage(useMe(), 'maintenance'), query = useGet<Job>(`/maintenance/${id}`);
  const back = { label: t('Maintenance', 'الصيانة'), onClick: onBack };
  return <Loaded query={query}>{(j) => (
    <>
      <Header back={back} title={j.title ?? skillName(j.category, t)} tag={<JobTag j={j} />} about={`R-${j.request_no} · ${j.unit} · ${f.when(j.created_at)}`} />
      <div className="cols">
        <div>
          <Card title={t('Problem', 'المشكلة')}><p className="muted">{skillName(j.category, t)}</p><p className="text" dir="auto">{j.description}</p>
            {!!j.photos.length && <div className="photos">{j.photos.map((p) => <a key={p} href={fileUrl(p)} target="_blank" rel="noreferrer"><img src={fileUrl(p)} alt={t('Photo of the problem', 'صورة المشكلة')} style={{ width: 168, height: 126 }} /></a>)}</div>}</Card>
          <Card title={t('Resident', 'الساكن')}><dl className="facts"><Fact name={t('Name', 'الاسم')}>{j.resident}</Fact><Fact name={t('Apartment', 'الشقة')}>{j.unit} · {j.area}</Fact><Fact name={t('Mobile', 'الموبايل')}>{j.mobile && <Phone number={j.mobile} />}</Fact></dl></Card>
        </div>
        <div>
          {j.status === 'closed'
            ? <Card title={t('Result', 'النتيجة')}><dl className="facts"><Fact name={t('Technician', 'الفني')}>{j.technician}</Fact><Fact name={t('Closed', 'أُغلق')}>{j.closed_at && f.when(j.closed_at)}</Fact><Fact name={t('Rating', 'التقييم')}>{j.rating ? <Stars n={j.rating} /> : t('Not rated yet', 'لم يُقيّم بعد')}</Fact></dl><p className="muted small">{t("A closed request can't be opened again.", 'لا يمكن إعادة فتح طلب مغلق.')}</p></Card>
            : manage ? <Work key={`${j.status}${j.technician_id}`} j={j} /> : <Card title={t('Technician', 'الفني')}><p>{j.technician ?? t('No technician', 'بدون فني')}</p></Card>}
          <Card title={t('History', 'السجل')}><History items={j.history.map((h) => ({ title: eventName(h.event, t), about: `${f.when(h.created_at)}${h.by ? ` · ${h.by}` : ''}` }))} /></Card>
        </div>
      </div>
    </>)}</Loaded>;
}
/** Who fixes it and how far it is, saved together. */
function Work({ j }: { j: Job }) {
  const { t } = useLook();
  const [technician, setTechnician] = useState(j.technician_id), [status, setStatus] = useState(j.status);
  const save = useAction(() => api('PATCH', `/maintenance/${j.id}`, { action: 'save', technician_id: technician, status }), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  const steps = (['received', 'in_progress', 'closed'] as const).filter((s) => j.status !== 'in_progress' || s !== 'received');
  const hint = !technician && status !== 'received' ? t('Choose a technician first.', 'اختر فنيًا أولًا.') : status === 'closed' ? t("A closed request can't be opened again. The resident is asked to rate it.", 'لا يمكن إعادة فتح طلب مغلق. سيُطلب من الساكن تقييمه.') : status === 'received' && technician ? t('Set it to In progress when the work starts.', 'غيّرها إلى قيد التنفيذ عند بدء العمل.') : null;
  return (
    <Card title={t('Decision', 'القرار')}>
      <h3>{t('Technician', 'الفني')}</h3>
      {!j.technicians.length && <p className="note">{t('No technicians yet. Add them in Team and permissions.', 'لا يوجد فنيون بعد. أضفهم من الفريق والصلاحيات.')}</p>}
      <Radios label={t('Technician', 'الفني')} value={technician} onChange={setTechnician} options={j.technicians.map((p) => ({ value: p.id, label: <span className="row between"><span className="row" style={{ minWidth: 0 }}><Avatar name={p.full_name} /><TwoLines about={p.skilled ? skillName(j.category, t) : t('Other work', 'تخصص آخر')}>{p.full_name}</TwoLines></span><span className="muted small num">{t(`${p.open} open`, `${p.open} مفتوح`)}</span></span> }))} />
      <h3>{t('Status', 'الحالة')}</h3>
      <Chips label={t('Status', 'الحالة')} picked={[status]} onPick={setStatus} options={steps.map((s) => ({ value: s, label: statusName(s, t) }))} />
      {hint && <p className="muted small">{hint}</p>}
      <Failure error={save.error} />
      <Button look="primary" big busy={save.isPending} disabled={(technician === j.technician_id && status === j.status) || (!technician && status !== 'received')} onClick={() => save.mutate()}>{t('Save', 'حفظ')}</Button>
    </Card>
  );
}
