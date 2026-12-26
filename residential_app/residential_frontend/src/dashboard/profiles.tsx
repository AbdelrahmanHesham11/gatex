import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { changeName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { LoginChange, ProfileChange } from '../lib/types';
import { Avatar, Button, Empty, Failure, FileLink, Header, Loaded, Tabs, Tag } from '../ui/kit';
import { Compare } from './changes';
import { Decide, Outcome, Queue, type Answer } from './queue';

export function Profiles() {
  const { t } = useLook();
  const [search, setSearch] = useSearchParams();
  const kind = search.get('kind') === 'numbers' ? 'numbers' : 'profile';
  const numbers = useGet<{ changes: LoginChange[] }>('/login-changes');
  return (
    <>
      <Header title={t('Profile changes', 'تعديلات الملفات')} about={t('Residents who changed their name, number, email or photo', 'سكان غيّروا الاسم أو الرقم أو البريد أو الصورة')}>
        <Tabs value={kind} onChange={(v) => setSearch(v === 'profile' ? {} : { kind: v })} options={[{ value: 'profile', label: t('Details', 'البيانات') }, { value: 'numbers', label: t('Lost sign-in numbers', 'أرقام دخول مفقودة'), count: numbers.data?.changes.filter((c) => !c.apply_after).length }]} />
      </Header>
      {kind === 'profile'
        ? <Queue<ProfileChange> path="profile-changes" row={(r) => ({ title: r.name ?? '—', about: `${r.unit} · ${changeName(r.field, t)}`, before: <Avatar name={r.name ?? '?'} photo={r.photo_file_id} /> })} detail={(r) => <Detail r={r} />} />
        : <div className="card"><Loaded query={numbers}>{({ changes }) => changes.length ? changes.map((c) => <LostNumber key={c.id} c={c} />) : <Empty>{t('Nobody lost their number', 'لا توجد أرقام مفقودة')}</Empty>}</Loaded></div>}
    </>
  );
}
function Detail({ r }: { r: ProfileChange }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe();
  const decide = useAction((a: Answer) => api('POST', `/profile-changes/${r.id}/decide`, a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  return (
    <>
      <div className="stack tight"><h2>{r.name}</h2><p className="muted small">{r.unit} · {changeName(r.field, t)} · {f.when(r.created_at)}</p></div>
      <Compare kind={r.field} before={r.old_value} after={r.new_value} oldPhoto={r.photo_file_id} newPhoto={r.new_file_id} />
      {r.status === 'waiting' ? <Decide flow="profile" allowed={canManage(me, 'profile_changes')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} /> : <Outcome r={r} />}
    </>
  );
}
function LostNumber({ c }: { c: LoginChange }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe();
  const decide = useAction((approve: boolean) => api('POST', `/login-changes/${c.id}/decide`, { approve }), t('Saved', 'تم الحفظ'));
  return (
    <div className="item wrap">
      <div className="grow"><span className="strong">{c.name}</span><span className="muted small"><span className="ltr">{c.old_mobile}</span> {t('→', '←')} <span className="ltr">{c.new_mobile}</span></span></div>
      {c.id_file_id && <FileLink id={c.id_file_id}>{t('ID card', 'البطاقة')}</FileLink>}
      {c.apply_after && <Tag tone="copper">{t(`Changes on ${f.when(c.apply_after)}`, `يتغير في ${f.when(c.apply_after)}`)}</Tag>}
      {canManage(me, 'profile_changes') && <>
        {!c.apply_after && <Button look="primary" busy={decide.isPending} onClick={() => decide.mutate(true)}>{t('Approve, wait 2 days', 'قبول، بعد يومين')}</Button>}
        <Button look="danger" busy={decide.isPending} onClick={() => decide.mutate(false)}>{t('Stop', 'إيقاف')}</Button></>}
      <Failure error={decide.error} />
    </div>
  );
}
