import { useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { changeName, roleName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { LoginChange, ProfileChange } from '../lib/types';
import { Avatar, Button, Card, Chips, Empty, Fact, Failure, FileLink, Header, Loaded, Phone, Tag } from '../ui/kit';
import { Compare } from './changes';
import { Decide, Queue, StatusTag, Story, type Answer } from './queue';

export function Profiles() {
  const { t } = useLook();
  const at = useAddress(), kind = at.pick('kind', ['profile', 'numbers']);
  const numbers = useGet<{ changes: LoginChange[] }>('/login-changes');
  const open = numbers.data?.changes.filter((c) => !c.apply_after).length;
  const title = t('Profile changes', 'تعديلات الملفات'), about = t('Residents who changed their name, number, email or photo', 'سكان غيّروا الاسم أو الرقم أو البريد أو الصورة');
  const tools = <Chips label={t('Kind of change', 'نوع التعديل')} picked={[kind]} onPick={(v) => at.set({ kind: v === 'profile' ? null : v, tab: null, q: null })} options={[{ value: 'profile', label: t('Details', 'البيانات') }, { value: 'numbers', label: t('Lost sign-in numbers', 'أرقام دخول مفقودة') + (open ? ` ${open}` : '') }]} />;
  if (kind === 'numbers') return <><Header title={title} about={about} />{tools}<div className="card"><Loaded query={numbers}>{({ changes }) => changes.length ? changes.map((c) => <LostNumber key={c.id} c={c} />) : <Empty>{t('Nobody lost their number', 'لا توجد أرقام مفقودة')}</Empty>}</Loaded></div></>;
  return <Queue<ProfileChange> path="profile-changes" title={title} about={about} tools={tools} search={t('Name or apartment', 'الاسم أو الشقة')} cols="1.3fr .8fr 1fr 1.3fr" head={[t('Person', 'الشخص'), t('Apartment', 'الشقة'), t('What changes', 'ما الذي يتغير'), t('New', 'الجديد')]}
    row={(r) => ({ name: r.name ?? '—', about: r.role && roleName(r.role, t), photo: r.photo_file_id, cells: [r.unit, changeName(r.field, t), r.field === 'photo' ? <span className="muted">{t('New photo', 'صورة جديدة')}</span> : <bdi>{r.new_value}</bdi>] })}
    detail={(r, back) => <Detail key={r.id} r={r} back={back} />} />;
}
function Detail({ r, back }: { r: ProfileChange; back: { label: string; onClick: () => void } }) {
  const { t } = useLook();
  const me = useMe(), name = r.name ?? '—';
  const decide = useAction((a: Answer) => api('POST', `/profile-changes/${r.id}/decide`, a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  return (
    <>
      <Header back={back} title={name} before={<Avatar name={name} photo={r.photo_file_id} size="big" />} tag={<StatusTag r={r} />} about={`${r.unit} · ${changeName(r.field, t)}`} />
      <div className="cols">
        <div>
          <Compare kind={r.field} before={r.old_value} after={r.new_value} oldPhoto={r.photo_file_id} newPhoto={r.new_file_id} />
          <Card title={t('Resident', 'الساكن')}><dl className="facts"><Fact name={t('Name', 'الاسم')}>{r.name}</Fact><Fact name={t('Apartment', 'الشقة')}>{r.unit}</Fact><Fact name={t('Role', 'الصفة')}>{r.role && roleName(r.role, t)}</Fact><Fact name={t('Mobile', 'الموبايل')}>{r.mobile && <Phone number={r.mobile} />}</Fact></dl></Card>
        </div>
        <div>
          {r.status === 'waiting' && <Decide flow="profile" allowed={canManage(me, 'profile_changes')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate}
            about={r.field === 'photo' ? t('Guards compare this photo with the person at the gate. Check that the face is clear.', 'يقارن الحراس هذه الصورة بالشخص على البوابة. تأكد من وضوح الوجه.')
              : r.field === 'mobile' ? t('This is the number the office calls. The number they sign in with stays the same.', 'هذا هو الرقم الذي تتصل به الإدارة. رقم الدخول لا يتغير.') : t("The resident's profile changes as soon as you approve.", 'يتغير ملف الساكن فور قبولك.')} />}
          <Story r={r} sentBy={r.name} />
        </div>
      </div>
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
