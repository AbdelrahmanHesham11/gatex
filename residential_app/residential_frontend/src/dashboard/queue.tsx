import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { documentName, statusTag } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import { useGet } from '../lib/query';
import type { Decided, DocumentKind, Reason, Status } from '../lib/types';
import { Icon } from '../ui/icon';
import { Area, Avatar, Button, Card, Empty, Failure, Find, Header, History, Loaded, Open, Radios, Rows, Tabs, Tag } from '../ui/kit';

interface Row { id: number; status: Status; created_at: string; decided_at: string | null }
interface List<T> { counts: { waiting: number; document_needed?: number }; requests: T[] }
type Tab = 'waiting' | 'document_needed' | 'approved' | 'rejected';
const isLate = (r: Row) => r.status === 'waiting' && Date.now() - Date.parse(r.created_at) > 864e5;

export function StatusTag({ r }: { r: Row }) {
  const { t } = useLook();
  const [tone, label] = statusTag(r.status, t);
  return isLate(r) ? <Tag tone="bad">{t('Late', 'متأخر')}</Tag> : <Tag tone={tone}>{label}</Tag>;
}

/**
 * A list of requests, and the page of the one that is open. The address remembers the tab, the search and the open one,
 * so a link from a notification opens it and going back works. An open one stays open after the decision.
 */
export function Queue<T extends Row>({ path, title, about, extra, tools, search, documents, cols, head, row, detail }: {
  path: string; title: string; about: string; extra?: ReactNode; tools?: ReactNode; search: string; documents?: boolean; cols: string; head: string[];
  row: (r: T) => { name: string; about?: ReactNode; photo?: number | null; cells: ReactNode[] }; detail: (r: T, back: { label: string; onClick: () => void }) => ReactNode;
}) {
  const { t } = useLook();
  const f = useFormat(), go = useNavigate(), at = useAddress(), id = at.number('id');
  const tab = at.pick<Tab>('tab', documents ? ['waiting', 'document_needed', 'approved', 'rejected'] : ['waiting', 'approved', 'rejected']), decided = tab === 'approved' || tab === 'rejected';
  const one = useGet<List<T>>(`/${path}?id=${id}`, !!id);
  const list = useInfiniteQuery({
    queryKey: [path, tab, at.late], enabled: !id, initialPageParam: 0, placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => api<List<T>>('GET', `/${path}${queryOf({ tab, q: at.late, before: pageParam })}`),
    getNextPageParam: (last) => (decided && last.requests.length === 30 ? last.requests.at(-1)!.id : undefined),
  });
  if (id) {
    const home = at.text('from') === 'overview';
    const back = { label: home ? t('Overview', 'نظرة عامة') : title, onClick: () => (home ? go('/dashboard') : at.set({ id: null })) };
    return <Loaded query={one}>{({ requests: [r] }) => r ? detail(r, back) : <><Header title={title} back={back} /><div className="card"><Empty>{t('This request is not here any more.', 'لم يعد هذا الطلب موجودًا.')}</Empty></div></>}</Loaded>;
  }
  const rows = list.data?.pages.flatMap((p) => p.requests), counts = list.data?.pages[0].counts, late = tab === 'waiting' ? rows?.filter(isLate).length : 0;
  return (
    <>
      <Header title={title} about={about}>{extra}</Header>
      {tools}
      {!!late && <p className="banner"><Icon name="clock" />{late === 1 ? t('1 request has waited more than 24 hours. Management got a reminder.', 'طلب واحد ينتظر منذ أكثر من 24 ساعة. وصل تذكير للإدارة.') : t(`${late} requests have waited more than 24 hours. Management got a reminder.`, `${late} طلبات تنتظر منذ أكثر من 24 ساعة. وصل تذكير للإدارة.`)}</p>}
      <div className="tools">
        <Tabs value={tab} onChange={(v) => at.set({ tab: v })} options={[
          { value: 'waiting' as Tab, label: t('Waiting', 'قيد الانتظار'), count: counts?.waiting }, ...(documents ? [{ value: 'document_needed' as Tab, label: t('Needs a document', 'مطلوب مستند'), count: counts?.document_needed }] : []),
          { value: 'approved', label: t('Approved', 'مقبولة') }, { value: 'rejected', label: t('Rejected', 'مرفوضة') }]} />
        <Find label={search} value={at.q} onChange={(q) => at.set({ q })} />
      </div>
      <Loaded query={{ ...list, data: rows }}>{(rows) => rows.length ? (
        <>
          <Rows cols={`${cols} 104px 150px`} head={[...head, t('Time', 'الوقت'), t('Status', 'الحالة')]}>{rows.map((r) => {
            const { name, about, photo, cells } = row(r);
            return (
              <div key={r.id} className="tr link">
                <span className="row"><Avatar name={name} photo={photo} /><span className="grow two-line"><Open onClick={() => at.set({ id: r.id }, false)}>{name}</Open>{about && <span className="cut">{about}</span>}</span></span>
                {cells.map((c, i) => <span key={i} className="cut">{c}</span>)}
                <span className="muted">{f.ago(r.decided_at ?? r.created_at)}</span><span><StatusTag r={r} /></span>
              </div>);
          })}</Rows>
          {list.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}
        </>) : <div className="card"><Nothing searched={!!at.late} text={tab === 'waiting' ? t('Nothing is waiting', 'لا يوجد شيء في الانتظار') : t('Nothing here yet', 'لا يوجد شيء هنا بعد')} /></div>}</Loaded>
    </>
  );
}
export function Nothing({ searched, text }: { searched?: boolean; text: string }) {
  const { t } = useLook();
  return <Empty icon={searched ? 'search' : undefined}><h2>{searched ? t('Nothing found', 'لا توجد نتائج') : text}</h2>{searched && <p>{t('Try another tab or search.', 'جرّب تبويبًا أو بحثًا آخر.')}</p>}</Empty>;
}

/** Sent, and then what was decided, by whom and why. */
export function Story({ r, sentBy }: { r: Decided; sentBy?: string | null }) {
  const { t, lang } = useLook();
  const f = useFormat(), why = lang === 'ar' ? r.reason_ar : r.reason_en;
  const by = (name: string | null | undefined, time: string) => [f.when(time), name].filter(Boolean).join(' · ');
  return <Card title={t('History', 'السجل')}><History items={[
    { title: t('Sent', 'تم الإرسال'), about: by(sentBy, r.created_at) },
    r.decided_at ? { title: statusTag(r.status, t)[1], about: [by(r.decided_by, r.decided_at), why, r.note].filter(Boolean).join('\n') } : { title: t('Waiting for a decision', 'في انتظار القرار'), wait: true },
  ]} /></Card>;
}

export type Answer = { approve: true; note?: string } | { approve: false; reason: string; note?: string };
interface DecideProps {
  flow: Reason['flow']; allowed: boolean; /** What happens when somebody approves. */ about: ReactNode; approveLabel?: string; blocked?: string; busy: boolean; error: unknown; onAnswer: (a: Answer) => void;
  onAsk?: { send: (v: { document: DocumentKind; note?: string }) => void; busy: boolean; error: unknown };
}
/** Approve, reject with a reason, or ask for a document. The resident reads the reason. */
export function Decide({ flow, allowed, about, approveLabel, blocked, busy, error, onAnswer, onAsk }: DecideProps) {
  const { t } = useLook();
  const [step, setStep] = useState<'' | 'reject' | 'ask'>('');
  return (
    <Card title={t('Decision', 'القرار')}>
      {!allowed ? <p className="muted">{t('You can look, but not decide.', 'يمكنك الاطلاع دون اتخاذ القرار.')}</p>
        : step === 'reject' ? <Why flow={flow} question={t('Why are you rejecting it?', 'لماذا ترفض الطلب؟')} busy={busy} error={error} onBack={() => setStep('')} onSend={(reason, note) => onAnswer({ approve: false, reason, note })} />
          : step === 'ask' && onAsk ? <Ask question={t('Which document do you need?', 'ما المستند المطلوب؟')} options={(['ownership_contract', 'rental_contract', 'id_card_front', 'id_card_back'] as const).map((d) => ({ value: d, label: documentName(d, t) }))}
            busy={onAsk.busy} error={onAsk.error} onBack={() => setStep('')} onSend={(document, note) => onAsk.send({ document, note })} />
            : <>
              <p className="muted">{about}</p>
              {blocked && <p className="note warn">{blocked}</p>}
              <Failure error={error} />
              <Button look="primary" big disabled={!!blocked} busy={busy} onClick={() => onAnswer({ approve: true })}>{approveLabel ?? t('Approve', 'قبول')}</Button>
              <Button look="danger" big disabled={busy} onClick={() => setStep('reject')}>{t('Reject', 'رفض')}</Button>
              {onAsk && <Button big disabled={busy} onClick={() => setStep('ask')}>{t('Ask for a document', 'طلب مستند')}</Button>}
            </>}
    </Card>
  );
}
/** One reason from the list of this flow, and a few words of their own. */
export function Why({ flow, ...rest }: { flow: Reason['flow']; question: string; sendLabel?: string; busy: boolean; error: unknown; onBack: () => void; onSend: (reason: string, note?: string) => void }) {
  const { lang } = useLook();
  return <Ask {...rest} options={useMe().reasons.filter((r) => r.flow === flow).map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} />;
}
function Ask<T extends string>({ question, options, sendLabel, busy, error, onBack, onSend }: { question: string; options: { value: T; label: string }[]; sendLabel?: string; busy: boolean; error: unknown; onBack: () => void; onSend: (value: T, note?: string) => void }) {
  const { t } = useLook();
  const [value, setValue] = useState<T | null>(null), [note, setNote] = useState('');
  return (
    <>
      <div><h3>{question}</h3><p className="muted small">{t('The resident sees this in the app.', 'يظهر هذا للساكن في التطبيق.')}</p></div>
      <Radios label={question} options={options} value={value} onChange={setValue} />
      <Area label={t('Anything to add? (optional)', 'هل تريد إضافة شيء؟ (اختياري)')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <Failure error={error} />
      <div className="dialog-foot"><Button onClick={onBack}>{t('Back', 'رجوع')}</Button><Button look="primary" disabled={!value} busy={busy} onClick={() => onSend(value!, note.trim() || undefined)}>{sendLabel ?? t('Send', 'إرسال')}</Button></div>
    </>
  );
}
