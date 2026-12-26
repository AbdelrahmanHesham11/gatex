import { useInfiniteQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { statusTag } from '../lib/labels';
import { useLook } from '../lib/language';
import { useMe } from '../lib/me';
import type { Reason, Status } from '../lib/types';
import { Area, Button, Chips, Empty, Failure, Loaded, Tabs, Tag } from '../ui/kit';

interface Row { id: number; status: Status; created_at: string; decided_at: string | null }
const DAY = 864e5;

/** The waiting ones or the decided ones, with the open one beside the list. The address remembers which, so going back works. */
export function Queue<T extends Row>({ path, row, detail }: { path: string; row: (r: T) => { title: string; about: string; before?: ReactNode }; detail: (r: T) => ReactNode }) {
  const { t } = useLook();
  const f = useFormat();
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') === 'done' ? 'done' : 'waiting', picked = Number(search.get('id'));
  const set = (change: Record<string, string | null>) => setSearch((old) => { for (const [k, v] of Object.entries(change)) if (v) old.set(k, v); else old.delete(k); return old; });
  const query = useInfiniteQuery({
    queryKey: [path, tab], initialPageParam: '', queryFn: ({ pageParam }) => api<{ requests: T[] }>('GET', `/${path}?tab=${tab}${pageParam}`),
    getNextPageParam: (last) => (tab === 'done' && last.requests.length === 30 ? `&before=${last.requests.at(-1)!.id}` : undefined),
  });
  const rows = query.data?.pages.flatMap((p) => p.requests), open = rows?.find((r) => r.id === picked);
  return (
    <>
      <Tabs value={tab} onChange={(v) => set({ tab: v, id: null })} options={[{ value: 'waiting', label: t('Waiting', 'قيد الانتظار') }, { value: 'done', label: t('Decided', 'تم البت فيها') }]} />
      <div className={`split ${open ? 'open' : ''}`}>
        <div className="card"><Loaded query={{ ...query, data: rows }}>{(list) => (
          <>
            {!list.length && <Empty>{tab === 'waiting' ? t('Nothing is waiting', 'لا يوجد شيء في الانتظار') : t('Nothing here yet', 'لا يوجد شيء هنا بعد')}</Empty>}
            {list.map((r) => {
              const { title, about, before } = row(r), [tone, label] = statusTag(r.status, t);
              const late = r.status === 'waiting' && Date.now() - Date.parse(r.created_at) > DAY;
              return (
                <button key={r.id} type="button" className="item" aria-pressed={r.id === picked} onClick={() => set({ id: String(r.id) })}>
                  {before}<span className="grow"><span className="strong cut">{title}</span><span className="muted small cut">{about}</span></span>
                  {late ? <Tag tone="bad">{t('Late', 'متأخر')}</Tag> : r.status !== 'waiting' && <Tag tone={tone}>{label}</Tag>}
                  <span className="muted small">{f.ago(r.decided_at ?? r.created_at)}</span>
                </button>);
            })}
            {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}
          </>)}</Loaded></div>
        <div className="card detail">{open
          ? <div className="pad stack" key={open.id}><div className="back"><Button icon="back" onClick={() => set({ id: null })}>{t('Back to the list', 'العودة إلى القائمة')}</Button></div>{detail(open)}</div>
          : <Empty icon="next">{t('Choose one from the list', 'اختر من القائمة')}</Empty>}</div>
      </div>
    </>
  );
}

/** What was decided and why. */
export function Outcome({ r }: { r: Row & { reason_en: string | null; reason_ar: string | null; note: string | null } }) {
  const { t, lang } = useLook();
  const f = useFormat(), [tone, label] = statusTag(r.status, t);
  return <div className="stack tight"><div className="row"><Tag tone={tone}>{label}</Tag>{r.decided_at && <span className="muted small">{f.when(r.decided_at)}</span>}</div>
    {r.reason_en && <p>{lang === 'ar' ? r.reason_ar : r.reason_en}</p>}{r.note && <p className="muted text">{r.note}</p>}</div>;
}

export type Answer = { approve: true; note?: string } | { approve: false; reason: string; note?: string };
/** Approve, or reject with a reason that the resident will read. */
export function Decide({ flow, allowed, approveLabel, blocked, busy, error, onAnswer, children }:
  { flow: Reason['flow']; allowed: boolean; approveLabel?: string; blocked?: string; busy: boolean; error: unknown; onAnswer: (a: Answer) => void; children?: ReactNode }) {
  const { t, lang } = useLook();
  const { reasons } = useMe();
  const [rejecting, setRejecting] = useState(false), [reason, setReason] = useState(''), [note, setNote] = useState('');
  if (!allowed) return <p className="note">{t('You can look, but not decide.', 'يمكنك الاطلاع دون اتخاذ القرار.')}</p>;
  if (rejecting) return (
    <div className="stack">
      <h2>{t('Why?', 'لماذا؟')}</h2>
      <Chips options={reasons.filter((r) => r.flow === flow).map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} picked={[reason]} onPick={setReason} />
      <Area label={t('Anything to add? (optional)', 'هل تريد إضافة شيء؟ (اختياري)')} hint={t('The resident sees this in the app', 'يظهر هذا للساكن في التطبيق')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <Failure error={error} />
      <div className="row"><Button look="danger" disabled={!reason} busy={busy} onClick={() => onAnswer({ approve: false, reason, note: note.trim() || undefined })}>{t('Reject', 'رفض')}</Button><Button look="plain" onClick={() => setRejecting(false)}>{t('Back', 'رجوع')}</Button></div>
    </div>);
  return (
    <div className="stack">
      {children}
      {blocked && <p className="note warn">{blocked}</p>}
      <Failure error={error} />
      <div className="row"><Button look="primary" icon="check" disabled={!!blocked} busy={busy} onClick={() => onAnswer({ approve: true })}>{approveLabel ?? t('Approve', 'قبول')}</Button><Button look="danger" disabled={busy} onClick={() => setRejecting(true)}>{t('Reject', 'رفض')}</Button></div>
    </div>
  );
}
