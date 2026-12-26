import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, fileUrl } from '../lib/api';
import { fromLocal, toLocal, useFormat } from '../lib/format';
import { postKindName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction } from '../lib/query';
import type { Post, PostKind } from '../lib/types';
import { Area, Button, Check, Chips, Dialog, Empty, Failure, Header, Input, Loaded, PhotoInput, Select, Tabs, Tag } from '../ui/kit';
import { Decide, type Answer } from './queue';

type Tab = 'published' | 'waiting' | 'scheduled' | 'draft' | 'hidden';
const TABS: Tab[] = ['published', 'waiting', 'scheduled', 'draft', 'hidden'];

export function News() {
  const { t } = useLook();
  const me = useMe(), manage = canManage(me, 'news');
  const [search, setSearch] = useSearchParams(), [first] = useState<Tab>(me.waiting.news ? 'waiting' : 'published'), [editing, setEditing] = useState<Post | 'new' | null>(null);
  const tab = TABS.find((x) => x === search.get('tab')) ?? first;
  const query = useInfiniteQuery({
    queryKey: ['posts', tab], initialPageParam: '', queryFn: ({ pageParam }) => api<{ posts: Post[] }>('GET', `/posts?tab=${tab}${pageParam}`),
    getNextPageParam: (last) => (last.posts.length === 30 ? `&before=${last.posts.at(-1)!.id}` : undefined),
  });
  return (
    <>
      <Header title={t('News and community', 'الأخبار والمجتمع')} about={t('What residents read in the app', 'ما يقرؤه السكان في التطبيق')}>{manage && <Button look="primary" icon="plus" onClick={() => setEditing('new')}>{t('New post', 'منشور جديد')}</Button>}</Header>
      <Tabs value={tab} onChange={(v) => setSearch({ tab: v })} options={[
        { value: 'published', label: t('Published', 'منشور') }, { value: 'waiting', label: t("Neighbours' posts to check", 'منشورات الجيران للمراجعة'), count: me.waiting.news }, { value: 'scheduled', label: t('Scheduled', 'مجدول') },
        { value: 'draft', label: t('Drafts', 'مسودات') }, { value: 'hidden', label: t('Hidden and rejected', 'مخفي ومرفوض') }]} />
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.posts) }}>{(posts) => posts.length ? (
        <div className="stack">{posts.map((p) => <PostCard key={p.id} p={p} manage={manage} onEdit={() => setEditing(p)} />)}
          {query.hasNextPage && <div><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}</div>)
        : <div className="card"><Empty icon="news">{tab === 'waiting' ? t('No posts to check', 'لا توجد منشورات للمراجعة') : t('Nothing here yet', 'لا يوجد شيء هنا بعد')}</Empty></div>}</Loaded>
      {editing && <Editor post={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PostCard({ p, manage, onEdit }: { p: Post; manage: boolean; onEdit: () => void }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe();
  const [hiding, setHiding] = useState(false);
  const act = useAction((v: object) => api('POST', `/posts/${p.id}/decide`, v), t('Saved', 'تم الحفظ'));
  const [title, body] = lang === 'ar' ? [p.title_ar ?? p.title_en, p.body_ar ?? p.body_en] : [p.title_en ?? p.title_ar, p.body_en ?? p.body_ar];
  const area = me.areas.find((a) => a.id === p.area_id);
  const live = p.status === 'published' || p.status === 'scheduled' || p.status === 'draft';
  return (
    <article className="card pad stack">
      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        {p.photo_file_id && <span className="photos"><a href={fileUrl(p.photo_file_id)} target="_blank" rel="noreferrer"><img src={fileUrl(p.photo_file_id)} alt="" /></a></span>}
        <div className="grow stack tight" style={{ minWidth: 240 }}>
          <div className="row wrap"><Tag tone={p.kind === 'neighbour' ? undefined : 'copper'}>{postKindName(p.kind, t)}</Tag>{area && <Tag>{area.name}</Tag>}{p.status === 'rejected' && <Tag tone="bad">{t('Rejected', 'مرفوض')}</Tag>}
            <span className="muted small">{p.resident ? `${p.resident}, ${p.unit}` : p.staff} · {p.status === 'scheduled' && p.publish_at ? t(`goes out ${f.when(p.publish_at)}`, `ينشر ${f.when(p.publish_at)}`) : f.when(p.published_at ?? p.created_at)}</span></div>
          <h2 dir="auto">{title}</h2>
          {p.event_at && <p className="strong small">{f.when(p.event_at)}</p>}
          <p className="text muted" dir="auto">{body}</p>
          {p.reason_en && <p className="bad-text">{lang === 'ar' ? p.reason_ar : p.reason_en}{p.note && `: ${p.note}`}</p>}
        </div>
      </div>
      {p.status === 'waiting' && <Decide flow="post" allowed={manage} approveLabel={t('Publish', 'نشر')} busy={act.isPending} error={act.error}
        onAnswer={(a: Answer) => act.mutate(a.approve ? { action: 'publish' } : { action: 'reject', reason: a.reason, note: a.note })} />}
      {manage && live && <div className="row wrap">
        {p.kind !== 'neighbour' && <Button icon="edit" onClick={onEdit}>{t('Edit', 'تعديل')}</Button>}
        {hiding ? <><Button look="danger" busy={act.isPending} onClick={() => act.mutate({ action: 'hide' })}>{t('Yes, residents stop seeing it', 'نعم، لن يراه السكان')}</Button><Button look="plain" onClick={() => setHiding(false)}>{t('Keep', 'إبقاء')}</Button></> : <Button look="plain" onClick={() => setHiding(true)}>{t('Hide', 'إخفاء')}</Button>}
        <Failure error={act.error} /></div>}
    </article>
  );
}

function Editor({ post, onClose }: { post: Post | null; onClose: () => void }) {
  const { t } = useLook();
  const { compound, areas } = useMe(), zone = compound.timezone;
  const [v, setV] = useState({
    kind: (post?.kind ?? 'announcement') as PostKind, title_en: post?.title_en ?? '', title_ar: post?.title_ar ?? '', body_en: post?.body_en ?? '', body_ar: post?.body_ar ?? '', photo_file_id: post?.photo_file_id ?? null, area_id: post?.area_id ?? null,
    event_at: post?.event_at ? toLocal(post.event_at, zone) : '', later: post?.status === 'scheduled', publish_at: post?.publish_at ? toLocal(post.publish_at, zone) : '', send_notification: post?.send_notification ?? true,
  });
  const set = (change: Partial<typeof v>) => setV({ ...v, ...change });
  const [tried, setTried] = useState(false), live = post?.status === 'published';
  const send = useAction((save: 'draft' | 'publish' | 'schedule') => {
    const { later: _, ...rest } = v, text = (s: string) => s.trim() || null;
    return api(post ? 'PUT' : 'POST', post ? `/posts/${post.id}` : '/posts', { ...rest, save, title_en: text(v.title_en), title_ar: text(v.title_ar), body_en: text(v.body_en), body_ar: text(v.body_ar),
      event_at: v.kind === 'event' && v.event_at ? fromLocal(v.event_at, zone) : null, publish_at: save === 'schedule' ? fromLocal(v.publish_at, zone) : null });
  }, t('Saved', 'تم الحفظ'), onClose);
  const late = v.later && !(v.publish_at && Date.parse(fromLocal(v.publish_at, zone)) > Date.now());
  const missing = !v.title_en.trim() || !v.title_ar.trim() || !v.body_en.trim() || !v.body_ar.trim() || (v.kind === 'event' && !v.event_at) || late;
  const publish = () => { setTried(true); if (!missing) send.mutate(v.later && !live ? 'schedule' : 'publish'); };
  return (
    <Dialog wide title={post ? t('Edit post', 'تعديل المنشور') : t('New post', 'منشور جديد')} onClose={onClose}>
      <Chips options={(['announcement', 'event', 'mall_news'] as const).map((k) => ({ value: k, label: postKindName(k, t) }))} picked={[v.kind]} onPick={(kind) => set({ kind })} />
      <div className="two">
        <div className="stack" dir="ltr"><Input label="Title in English" lang="en" maxLength={120} bad={tried && !v.title_en.trim()} value={v.title_en} onChange={(e) => set({ title_en: e.target.value })} /><Area label="Text in English" lang="en" rows={7} maxLength={5000} bad={tried && !v.body_en.trim()} value={v.body_en} onChange={(e) => set({ body_en: e.target.value })} /></div>
        <div className="stack" dir="rtl"><Input label="العنوان بالعربية" lang="ar" maxLength={120} bad={tried && !v.title_ar.trim()} value={v.title_ar} onChange={(e) => set({ title_ar: e.target.value })} /><Area label="النص بالعربية" lang="ar" rows={7} maxLength={5000} bad={tried && !v.body_ar.trim()} value={v.body_ar} onChange={(e) => set({ body_ar: e.target.value })} /></div>
      </div>
      <PhotoInput value={v.photo_file_id} onChange={(photo_file_id) => set({ photo_file_id })} />
      <div className="two">
        <Select label={t('Who sees it?', 'من يراه؟')} value={v.area_id ?? ''} onChange={(e) => set({ area_id: Number(e.target.value) || null })}><option value="">{t('Everybody', 'الجميع')}</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        {v.kind === 'event' && <Input label={t('When is the event?', 'موعد الفعالية')} type="datetime-local" bad={tried && !v.event_at} value={v.event_at} onChange={(e) => set({ event_at: e.target.value })} />}
      </div>
      {!live && <>
        <Check label={t('Send a notification to their phones', 'إرسال إشعار إلى هواتفهم')} checked={v.send_notification} onChange={(send_notification) => set({ send_notification })} />
        <Check label={t('Publish later', 'النشر لاحقًا')} checked={v.later} onChange={(later) => set({ later })} />
        {v.later && <Input label={t('Publish at', 'موعد النشر')} type="datetime-local" bad={tried && late} hint={tried && late ? t('Choose a time in the future', 'اختر وقتًا في المستقبل') : undefined} value={v.publish_at} onChange={(e) => set({ publish_at: e.target.value })} />}
      </>}
      {tried && missing && <p className="note bad" role="alert">{t('Fill in the marked fields. Residents read posts in both languages.', 'أكمل الحقول المحددة. يقرأ السكان المنشورات باللغتين.')}</p>}
      <Failure error={send.error} />
      <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button>
        {!live && <Button disabled={!v.title_en.trim() && !v.title_ar.trim()} busy={send.isPending} onClick={() => (v.kind === 'event' && !v.event_at ? setTried(true) : send.mutate('draft'))}>{t('Save as a draft', 'حفظ كمسودة')}</Button>}
        <Button look="primary" busy={send.isPending} onClick={publish}>{live ? t('Save', 'حفظ') : v.later ? t('Schedule', 'جدولة') : t('Publish', 'نشر')}</Button></div>
    </Dialog>
  );
}
