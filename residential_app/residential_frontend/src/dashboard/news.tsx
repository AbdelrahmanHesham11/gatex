import { useState } from 'react';
import { queryOf, useAddress } from '../lib/address';
import { api, fileUrl } from '../lib/api';
import { fromLocal, toLocal, useFormat } from '../lib/format';
import { postKindName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Post, PostKind } from '../lib/types';
import { Icon } from '../ui/icon';
import { Area, Avatar, Button, Card, Chips, Dialog, Fact, Failure, Find, Header, History, Input, Loaded, Open, PhotoInput, Radios, Switch, Tabs, Tag } from '../ui/kit';
import { Decide, Nothing, type Answer } from './queue';

const KINDS = ['announcement', 'event', 'mall_news', 'neighbour'] as const, ICON = { announcement: 'news', event: 'pool', mall_news: 'bag', neighbour: 'chat' } as const;
const STATES = ['all', 'waiting', 'published', 'scheduled', 'draft', 'hidden'] as const;

export function News() {
  const { t } = useLook();
  const me = useMe(), manage = canManage(me, 'news'), at = useAddress(), id = at.number('id'), [editing, setEditing] = useState<Post | 'new' | null>(null);
  const [first] = useState(me.waiting.news ? 'neighbour' as const : 'announcement' as const);
  // A notification links here with only tab=waiting
  const kind = KINDS.find((k) => k === at.text('kind')) ?? (at.text('tab') === 'waiting' ? 'neighbour' : first), mine = kind !== 'neighbour';
  const state = at.text('tab') ? at.pick('tab', STATES) : !mine && me.waiting.news ? 'waiting' : 'all';
  const query = usePages<{ posts: Post[] }, Post>('/posts' + queryOf({ kind, tab: state, q: at.late }), (p) => p.posts, (last) => `&before=${last.id}`, 30);
  const editor = editing && <Editor post={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />;
  if (id) return <><PostPage key={id} id={id} back={{ label: kindTab(kind, t), onClick: () => at.set({ id: null }) }} onEdit={setEditing} />{editor}</>;
  const states = mine ? (['all', 'published', 'scheduled', 'draft', 'hidden'] as const) : (['all', 'waiting', 'published', 'hidden'] as const);
  return (
    <>
      <Header title={t('News and community', 'الأخبار والمجتمع')} about={t('What residents see in the app', 'ما يراه السكان في التطبيق')}>{manage && <Button look="primary" icon="plus" onClick={() => setEditing('new')}>{t('New post', 'منشور جديد')}</Button>}</Header>
      <div className="tools">
        <Tabs value={kind} onChange={(v) => at.set({ kind: v, tab: null })} options={KINDS.map((k) => ({ value: k, label: kindTab(k, t), count: k === 'neighbour' ? me.waiting.news : undefined }))} />
        <Find label={t('Search posts', 'البحث في المنشورات')} value={at.q} onChange={(q) => at.set({ q })} />
      </div>
      <Chips label={t('Status', 'الحالة')} picked={[state]} onPick={(v) => at.set({ kind, tab: v })} options={states.map((s) => ({ value: s, label: { all: t('All', 'الكل'), waiting: t('Waiting for you', 'في انتظارك'), published: t('Published', 'منشور'), scheduled: t('Scheduled', 'مجدول'), draft: t('Drafts', 'مسودات'), hidden: t('Not shown', 'غير معروض') }[s] }))} />
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.posts) }}>{(posts) => posts.length ? (
        <div className="stack">{posts.map((p) => <PostCard key={p.id} p={p} manage={manage} onOpen={() => at.set({ kind, tab: state, id: p.id }, false)} onEdit={() => setEditing(p)} />)}
          {query.hasNextPage && <div className="row" style={{ justifyContent: 'center' }}><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show older', 'عرض الأقدم')}</Button></div>}</div>)
        : <div className="card"><Nothing searched={!!at.late} text={state === 'waiting' ? t('No posts to check', 'لا توجد منشورات للمراجعة') : t('Nothing here yet', 'لا يوجد شيء هنا بعد')} /></div>}</Loaded>
      {editor}
    </>
  );
}
type T = ReturnType<typeof useLook>['t'];
const kindTab = (k: PostKind, t: T) => ({ announcement: t('Announcements', 'الإعلانات'), event: t('Events', 'الفعاليات'), mall_news: t('Mall news', 'أخبار المول'), neighbour: t("Neighbours' posts", 'منشورات الجيران') })[k];
function PostTag({ p }: { p: Post }) {
  const { t } = useLook();
  const [tone, label] = ({ published: ['good', t('Published', 'منشور')], scheduled: ['copper', t('Scheduled', 'مجدول')], draft: [undefined, t('Draft', 'مسودة')], waiting: ['warn', t('Waiting for you', 'في انتظارك')], rejected: ['bad', t('Not published', 'لم يُنشر')], hidden: ['bad', t('Hidden', 'مخفي')] } as const)[p.status];
  return <Tag tone={tone}>{label}</Tag>;
}
const useWords = () => { const { lang } = useLook(); return (p: Post) => (lang === 'ar' ? [p.title_ar ?? p.title_en, p.body_ar ?? p.body_en] : [p.title_en ?? p.title_ar, p.body_en ?? p.body_ar]); };
/** Residents stop seeing it. The person who wrote a neighbour's post gets a reason. */
const useDecide = (id: number, after?: () => void) => { const { t } = useLook(); return useAction((v: object) => api('POST', `/posts/${id}/decide`, v), t('Saved', 'تم الحفظ'), after); };

function PostCard({ p, manage, onOpen, onEdit }: { p: Post; manage: boolean; onOpen: () => void; onEdit: () => void }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), [title, body] = useWords()(p), act = useDecide(p.id), area = me.areas.find((a) => a.id === p.area_id);
  const time = p.status === 'scheduled' && p.publish_at ? t(`Goes out ${f.when(p.publish_at)}`, `ينشر ${f.when(p.publish_at)}`) : f.when(p.published_at ?? p.created_at);
  return (
    <article className="card post">
      {p.photo_file_id ? <img className="post-icon" src={fileUrl(p.photo_file_id)} alt="" loading="lazy" /> : <span className="post-icon"><Icon name={ICON[p.kind]} size={24} /></span>}
      <div className="grow stack tight">
        <div className="row wrap" style={{ gap: '4px 10px' }}><h2 dir="auto" style={{ fontSize: 16, minWidth: 0 }}><Open onClick={onOpen}>{title ?? p.resident ?? '—'}</Open></h2><PostTag p={p} /></div>
        <p className="muted text clamp" dir="auto">{body}</p>
        <p className="muted small">{[p.event_at && t(`Event: ${f.when(p.event_at)}`, `الفعالية: ${f.when(p.event_at)}`), time, p.kind === 'neighbour' ? `${p.resident ?? '—'}, ${p.unit ?? ''}` : t(`For: ${area?.name ?? 'everybody'}`, `إلى: ${area?.name ?? 'الجميع'}`)].filter(Boolean).join(' · ')}</p>
        <Failure error={act.error} />
      </div>
      {manage && <div className="row wrap over">
        {p.status === 'waiting' ? <><Button onClick={onOpen}>{t("Don't publish", 'عدم النشر')}</Button><Button look="primary" busy={act.isPending} onClick={() => act.mutate({ action: 'publish' })}>{t('Publish', 'نشر')}</Button></>
          : p.kind !== 'neighbour' && canChange(p) && <Button icon="edit" onClick={onEdit}>{t('Edit', 'تعديل')}</Button>}</div>}
    </article>
  );
}
const canChange = (p: Post) => p.status === 'published' || p.status === 'scheduled' || p.status === 'draft';

function PostPage({ id, back, onEdit }: { id: number; back: { label: string; onClick: () => void }; onEdit: (p: Post) => void }) {
  const query = useGet<{ posts: Post[] }>(`/posts?id=${id}`), { t } = useLook();
  return <Loaded query={query}>{({ posts: [p] }) => p ? <PostBody p={p} back={back} onEdit={onEdit} /> : <><Header back={back} title={t('Post', 'المنشور')} /><div className="card"><Nothing text={t("This post isn't there any more", 'لم يعد هذا المنشور موجودًا')} /></div></>}</Loaded>;
}
function PostBody({ p, back, onEdit }: { p: Post; back: { label: string; onClick: () => void }; onEdit: (p: Post) => void }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'news'), [title, body] = useWords()(p), act = useDecide(p.id), [hiding, setHiding] = useState(false), theirs = p.kind === 'neighbour';
  const area = me.areas.find((a) => a.id === p.area_id), why = lang === 'ar' ? p.reason_ar : p.reason_en;
  return (
    <>
      <Header back={back} title={title ?? postKindName(p.kind, t)} tag={<PostTag p={p} />} about={postKindName(p.kind, t)} />
      <div className="cols">
        <div>
          <Card title={t('Post', 'المنشور')}>{p.photo_file_id && <a className="document" href={fileUrl(p.photo_file_id)} target="_blank" rel="noreferrer"><img src={fileUrl(p.photo_file_id)} alt={t('Photo of the post', 'صورة المنشور')} /></a>}<p className="text" dir="auto" style={{ fontSize: 16 }}>{body}</p></Card>
          <Card title={theirs ? t('Posted by', 'كتبه') : t('Details', 'التفاصيل')}>
            {theirs && p.resident ? <div className="row"><Avatar name={p.resident} /><span className="two-line"><span className="strong">{p.resident}</span><span>{p.unit}</span></span></div>
              : <dl className="facts"><Fact name={t('Written by', 'كتبه')}>{p.staff}</Fact><Fact name={t('Who sees it', 'من يراه')}>{area?.name ?? t('Everybody', 'الجميع')}</Fact><Fact name={t('Event', 'الفعالية')}>{p.event_at && f.when(p.event_at)}</Fact><Fact name={t('Goes out', 'موعد النشر')}>{p.status === 'scheduled' && p.publish_at ? f.when(p.publish_at) : null}</Fact><Fact name={t('Notification', 'الإشعار')}>{p.send_notification ? t('Yes', 'نعم') : t('No', 'لا')}</Fact></dl>}
          </Card>
        </div>
        <div>
          {p.status === 'waiting' && <Decide flow="post" allowed={manage} about={t('Residents see the post in Community after you publish it.', 'يرى السكان المنشور في المجتمع بعد نشره.')} approveLabel={t('Publish', 'نشر')} busy={act.isPending} error={act.error}
            onAnswer={(a: Answer) => act.mutate(a.approve ? { action: 'publish' } : { action: 'reject', reason: a.reason, note: a.note })} />}
          {manage && canChange(p) && <Card title={t('Actions', 'الإجراءات')}>{!theirs && <Button big icon="edit" onClick={() => onEdit(p)}>{t('Edit', 'تعديل')}</Button>}<Button big look="danger" onClick={() => setHiding(true)}>{t('Hide this post', 'إخفاء المنشور')}</Button></Card>}
          <Card title={t('History', 'السجل')}><History items={[{ title: theirs ? t('Sent', 'تم الإرسال') : t('Written', 'كُتب'), about: `${f.when(p.created_at)} · ${p.resident ?? p.staff ?? ''}` }, ...(p.published_at ? [{ title: t('Published', 'نُشر'), about: f.when(p.published_at) }] : []),
            ...(p.status === 'waiting' ? [{ title: t('Waiting for a decision', 'في انتظار القرار'), wait: true }] : []), ...(p.status === 'rejected' || p.status === 'hidden' ? [{ title: p.status === 'hidden' ? t('Hidden', 'أُخفي') : t('Not published', 'لم يُنشر'), about: [why, p.note].filter(Boolean).join('\n') }] : [])]} /></Card>
        </div>
      </div>
      {hiding && <Hide p={p} title={title ?? ''} onClose={() => setHiding(false)} />}
    </>
  );
}
function Hide({ p, title, onClose }: { p: Post; title: string; onClose: () => void }) {
  const { t, lang } = useLook();
  const { reasons } = useMe(), act = useDecide(p.id, onClose), theirs = p.kind === 'neighbour', [reason, setReason] = useState<string | null>(null);
  return (
    <Dialog title={t('Hide this post?', 'إخفاء هذا المنشور؟')} onClose={onClose}>
      <p className="muted">{p.status === 'published' ? t('Residents stop seeing it in the app right away.', 'لن يراه السكان في التطبيق من الآن.') : t("It won't be published.", 'لن يُنشر.')}</p>
      <p className="note strong" dir="auto">{title}</p>
      {theirs && <div><h3>{t('Why are you hiding it?', 'لماذا تخفيه؟')}</h3><Radios label={t('Why are you hiding it?', 'لماذا تخفيه؟')} value={reason} onChange={setReason} options={reasons.filter((r) => r.flow === 'post').map((r) => ({ value: r.code, label: lang === 'ar' ? r.label_ar : r.label_en }))} /></div>}
      <Failure error={act.error} />
      <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="sure" disabled={theirs && !reason} busy={act.isPending} onClick={() => act.mutate({ action: 'hide', ...(reason ? { reason } : {}) })}>{t('Hide post', 'إخفاء المنشور')}</Button></div>
    </Dialog>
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
    <Dialog look="drawer" title={post ? t('Edit post', 'تعديل المنشور') : t('New post', 'منشور جديد')} onClose={onClose}>
      <Chips options={(['announcement', 'event', 'mall_news'] as const).map((k) => ({ value: k, label: postKindName(k, t) }))} picked={[v.kind]} onPick={(kind) => set({ kind })} />
      <div className="stack">
        <div className="stack" dir="ltr"><Input label="Title in English" lang="en" maxLength={120} bad={tried && !v.title_en.trim()} value={v.title_en} onChange={(e) => set({ title_en: e.target.value })} /><Area label="Text in English" lang="en" rows={4} maxLength={5000} bad={tried && !v.body_en.trim()} value={v.body_en} onChange={(e) => set({ body_en: e.target.value })} /></div>
        <div className="stack" dir="rtl"><Input label="العنوان بالعربية" lang="ar" maxLength={120} bad={tried && !v.title_ar.trim()} value={v.title_ar} onChange={(e) => set({ title_ar: e.target.value })} /><Area label="النص بالعربية" lang="ar" rows={4} maxLength={5000} bad={tried && !v.body_ar.trim()} value={v.body_ar} onChange={(e) => set({ body_ar: e.target.value })} /></div>
      </div>
      <PhotoInput value={v.photo_file_id} onChange={(photo_file_id) => set({ photo_file_id })} />
      {v.kind === 'event' && <Input label={t('When is the event?', 'موعد الفعالية')} type="datetime-local" bad={tried && !v.event_at} value={v.event_at} onChange={(e) => set({ event_at: e.target.value })} />}
      <div className="field">{t('Who sees it?', 'من يراه؟')}<Chips label={t('Who sees it?', 'من يراه؟')} picked={[v.area_id ?? 0]} onPick={(a) => set({ area_id: a || null })} options={[{ value: 0, label: t('Everybody', 'الجميع') }, ...areas.map((a) => ({ value: a.id, label: a.name }))]} /></div>
      {!live && <>
        <Switch label={t('Send a notification to their phones', 'إرسال إشعار إلى هواتفهم')} checked={v.send_notification} onChange={(send_notification) => set({ send_notification })} />
        <Switch label={t('Publish later', 'النشر لاحقًا')} checked={v.later} onChange={(later) => set({ later })} />
        {v.later && <Input label={t('Publish at', 'موعد النشر')} type="datetime-local" bad={tried && late} hint={tried && late ? t('Choose a time in the future', 'اختر وقتًا في المستقبل') : undefined} value={v.publish_at} onChange={(e) => set({ publish_at: e.target.value })} />}
      </>}
      {tried && missing && <p className="note bad" role="alert">{t('Fill in the marked fields. Residents read posts in both languages.', 'أكمل الحقول المحددة. يقرأ السكان المنشورات باللغتين.')}</p>}
      <Failure error={send.error} />
      <div className="dialog-foot">{live && <Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button>}
        {!live && <Button disabled={!v.title_en.trim() && !v.title_ar.trim()} busy={send.isPending} onClick={() => (v.kind === 'event' && !v.event_at ? setTried(true) : send.mutate('draft'))}>{t('Save as a draft', 'حفظ كمسودة')}</Button>}
        <Button look="primary" busy={send.isPending} onClick={publish}>{live ? t('Save', 'حفظ') : v.later ? t('Schedule', 'جدولة') : t('Publish', 'نشر')}</Button></div>
    </Dialog>
  );
}
