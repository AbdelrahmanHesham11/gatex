import { useState } from 'react';
import { useAddress } from '../lib/address';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { pageName, SKILLS, skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Can, Page, Person, RoleInfo, Skill } from '../lib/types';
import { useToast } from '../ui/toast';
import { Avatar, Button, Card, Chips, Dialog, Fact, Failure, Find, Header, Input, Loaded, Open, Phone, Rows, Tabs, Tag, TwoLines } from '../ui/kit';
import { Nothing } from './queue';

const KINDS = ['office', 'technician'] as const;
type Kind = (typeof KINDS)[number];
const PAGES: Page[] = ['access_requests', 'profile_changes', 'household', 'units', 'maintenance', 'facilities', 'add_facilities', 'news', 'fees', 'gate_entries', 'guest_passes', 'analytics', 'activity_log', 'settings', 'team', 'add_employees'];
const ACTIONS: Page[] = ['add_facilities', 'add_employees']; // allowed or not, nothing to only look at
const useKinds = () => { const { t } = useLook(); return { office: t('Office team', 'فريق المكتب'), technician: t('Technicians', 'الفنيون') }; };

const useRole = () => { const { t, lang } = useLook(); return (p: Person) => (p.kind === 'technician' ? t('Technician', 'فني') : (lang === 'ar' ? p.role_ar : p.role_en) ?? t('Own permissions', 'صلاحيات خاصة')); };
function PersonTag({ p }: { p: Person }) {
  const { t } = useLook();
  return p.status === 'active' ? <Tag tone="good">{t('Active', 'نشط')}</Tag> : p.status === 'stopped' ? <Tag tone="bad">{t('Access stopped', 'الدخول موقوف')}</Tag> : <Tag tone="warn">{t('Invited', 'تمت الدعوة')}</Tag>;
}

export function Team() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), kinds = useKinds(), role = useRole(), at = useAddress(), kind = at.pick('kind', KINDS), id = at.number('id');
  const query = useGet<{ people: Person[]; roles: RoleInfo[] }>('/team'), mayAdd = canManage(me, 'add_employees'), title = t('Team and permissions', 'الفريق والصلاحيات');
  const back = { label: title, onClick: () => at.set({ id: null, add: null }) };
  const opens = (p: Person) => { const pages = PAGES.filter((x) => p.can?.[x]).map((x) => pageName(x, t)); return pages.length === PAGES.length ? t('All pages', 'كل الصفحات') : !pages.length ? t('Overview only', 'النظرة العامة فقط') : pages.slice(0, 2).join(t(', ', '، ')) + (pages.length > 2 ? t(` and ${pages.length - 2} more`, ` و${pages.length - 2} أخرى`) : ''); };
  return <Loaded query={query}>{({ people, roles }) => {
    const person = people.find((p) => p.id === id), late = at.late.toLowerCase();
    if (person) return <PersonPage key={person.id} p={person} roles={roles} back={back} />;
    if (at.text('add') && mayAdd) return <AddPerson kind={kind} roles={roles} back={back} />;
    const shown = people.filter((p) => p.kind === kind && [p.full_name, p.email, p.mobile].some((x) => x?.toLowerCase().includes(late)));
    return (
      <>
        <Header title={title} about={t('Who works in the compound and what they can open', 'من يعمل في الكمبوند وما يمكنه فتحه')}>{mayAdd && <Button look="primary" icon="plus" onClick={() => at.set({ add: 1 }, false)}>{t('Add a person', 'إضافة شخص')}</Button>}</Header>
        <div className="tools">
          <Tabs value={kind} onChange={(v) => at.set({ kind: v })} options={KINDS.map((k) => ({ value: k, label: kinds[k], count: people.filter((p) => p.kind === k).length }))} />
          <Find label={t('Search name or number', 'البحث بالاسم أو الرقم')} value={at.q} onChange={(q) => at.set({ q })} />
        </div>
        {shown.length ? <Rows cols="2fr .9fr 1.5fr 140px 140px" head={[t('Person', 'الشخص'), t('Role', 'الدور'), kind === 'office' ? t('Can open', 'يمكنه فتح') : t('Type of work', 'نوع العمل'), t('Last sign-in', 'آخر دخول'), t('Status', 'الحالة')]}>{shown.map((p) => (
          <div key={p.id} className="tr link"><span className="row"><Avatar name={p.full_name} /><TwoLines about={<span className="ltr">{p.kind === 'office' ? p.email : p.mobile}</span>}><Open onClick={() => at.set({ id: p.id }, false)}>{p.full_name}{p.id === me.me.id && ` (${t('you', 'أنت')})`}</Open></TwoLines></span>
            <span className="cut">{role(p)}</span><span className="muted cut">{p.kind === 'office' ? opens(p) : p.skills.map((s) => skillName(s, t)).join(t(', ', '، ')) || '–'}</span><span className="muted small">{p.last_sign_in_at ? f.ago(p.last_sign_in_at) : t('Not yet', 'لم يدخل بعد')}</span><span><PersonTag p={p} /></span></div>))}</Rows>
          : <div className="card"><Nothing searched={!!late} text={t('Nobody here yet', 'لا يوجد أحد هنا بعد')} /></div>}
      </>);
  }}</Loaded>;
}
interface Back { label: string; onClick: () => void }

/** Each page with what they can do there. Without `onChange` it only shows. */
function Levels({ can, onChange }: { can: Can; onChange?: (can: Can) => void }) {
  const { t } = useLook();
  const me = useMe();
  return <div>{PAGES.map((page) => { const name = pageName(page, t), now = can[page] ?? 0;
    const levels = [{ value: 0, label: t('No access', 'لا يفتحها') }, ...(ACTIONS.includes(page) ? [] : [{ value: 1, label: t('View', 'اطلاع') }]), { value: 2, label: ACTIONS.includes(page) ? t('Allowed', 'مسموح') : t('Manage', 'إدارة') }].filter((o) => o.value <= (me.can[page] ?? 0) || o.value === now);
    return <div key={page} className="level-row"><span className="grow" style={{ minWidth: 150 }}>{name}</span>{onChange
      ? <div role="radiogroup" aria-label={name} className="row" style={{ gap: 4 }}>{levels.map((o) => <button key={o.value} type="button" role="radio" className="tab" aria-checked={o.value === now} onClick={() => { const next = { ...can }; if (o.value) next[page] = o.value as 1 | 2; else delete next[page]; onChange(next); }}>{o.label}</button>)}</div>
      : <span className={now ? 'strong' : 'muted'}>{levels.find((o) => o.value === now)?.label}</span>}</div>; })}</div>;
}

function AddPerson({ kind: start, roles, back }: { kind: Kind; roles: RoleInfo[]; back: Back }) {
  const { t, lang } = useLook();
  const me = useMe(), toast = useToast(), mine = roles.filter((r) => fits(r.can, me.can));
  const [kind, setKind] = useState(start), [name, setName] = useState(''), [email, setEmail] = useState(''), [mobile, setMobile] = useState('+20'), [role, setRole] = useState<number>(), [skills, setSkills] = useState<Skill[]>([]), office = kind === 'office';
  const add = useAction(() => {
    const full_name = name.trim();
    return api<{ emailed: boolean | null }>('POST', '/team', office ? { kind, full_name, email: email.trim(), role_id: role } : { kind, full_name, mobile, skills });
  }, undefined, (r) => {
    toast(r.emailed === false ? t("Added, but the email didn't go out. Open the person and send it again.", 'تمت الإضافة لكن لم يُرسل البريد. افتح الشخص وأعد الإرسال.') : r.emailed ? t('Invitation sent', 'تم إرسال الدعوة') : t('Added', 'تمت الإضافة'));
    back.onClick();
  });
  return (
    <>
      <Header back={back} title={t('Add a person', 'إضافة شخص')} before={<span className="avatar big me" aria-hidden>+</span>} tag={<Tag>{t('New', 'جديد')}</Tag>} about={office ? t('Office team', 'فريق المكتب') : t('Technicians', 'الفنيون')} />
      <form className="cols" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <div>
          <Card title={t('What will they do?', 'ما طبيعة عمله؟')}><Chips label={t('Type', 'النوع')} options={[{ value: 'office', label: t('Office work', 'عمل مكتبي') }, { value: 'technician', label: t('Technician', 'فني') }]} picked={[kind]} onPick={setKind} /></Card>
          <Card title={t('Details', 'البيانات')}>
            <Input label={t('Full name', 'الاسم بالكامل')} required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            {office ? <Input label={t('Work email', 'بريد العمل')} type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} />
              : <Input label={t('Mobile number', 'رقم الموبايل')} type="tel" dir="ltr" required pattern="\+[1-9]\d{7,14}" title="+201001234567" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/[\s-]/g, ''))} hint={t('With the country code, like +201001234567', 'مع كود الدولة، مثل 201001234567+')} />}
          </Card>
          {office ? <Card title={t('What they can open', 'ما يمكنه فتحه')}><p className="muted">{t('Choose a role now. After adding them you can change any single page.', 'اختر دورًا الآن. بعد الإضافة يمكنك تعديل أي صفحة.')}</p>
            <Chips label={t('Role', 'الدور')} options={mine.map((r) => ({ value: r.id, label: lang === 'ar' ? r.name_ar : r.name_en }))} picked={role ? [role] : []} onPick={setRole} /><Levels can={mine.find((r) => r.id === role)?.can ?? {}} /></Card>
            : <Card title={t('Type of work', 'نوع العمل')}><p className="muted">{t('Requests of these types are suggested to them first.', 'تُقترح عليه الطلبات من هذه الأنواع أولًا.')}</p><SkillPicker picked={skills} onChange={setSkills} /></Card>}
        </div>
        <div><Card title={t('Access', 'الدخول')}><p className="muted">{office ? t('They get an email to choose a password.', 'سيصله بريد لاختيار كلمة المرور.') : t('They show up in the list of technicians right away.', 'سيظهر في قائمة الفنيين فورًا.')}</p><Failure error={add.error} />
          <Button look="primary" big type="submit" busy={add.isPending} disabled={office && !role}>{office ? t('Send the invitation', 'إرسال الدعوة') : t('Add', 'إضافة')}</Button></Card></div>
      </form>
    </>
  );
}
function SkillPicker({ picked, onChange, disabled }: { picked: Skill[]; onChange: (s: Skill[]) => void; disabled?: boolean }) {
  const { t } = useLook();
  return <Chips label={t('Type of work', 'نوع العمل')} disabled={disabled} options={SKILLS.map((s) => ({ value: s, label: skillName(s, t) }))} picked={picked} onPick={(s) => onChange(picked.includes(s) ? picked.filter((x) => x !== s) : [...picked, s])} />;
}
/** Nobody can give more than they have. The API checks it too. */
const fits = (can: Can | null, mine: Can) => Object.entries(can ?? {}).every(([page, level]) => (mine[page as Page] ?? 0) >= level);


function PersonPage({ p, roles, back }: { p: Person; roles: RoleInfo[]; back: Back }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), toast = useToast(), roleName = useRole(), office = p.kind === 'office';
  const self = p.id === me.me.id, change = canManage(me, 'team') && !self && fits(p.can, me.can);
  const [role, setRole] = useState<number | null>(p.role_id), [can, setCan] = useState<Can>(p.can ?? {}), [skills, setSkills] = useState(p.skills), [asking, setAsking] = useState<'stop' | 'reset' | null>(null);
  const save = useAction((v: object) => api('PATCH', `/team/${p.id}`, v), t('Saved', 'تم الحفظ'), () => setAsking(null));
  const invite = useAction(() => api<{ emailed: boolean }>('POST', `/team/${p.id}/invite`), undefined, (r) => toast(r.emailed ? t('Invitation sent', 'تم إرسال الدعوة') : t("The email didn't go out. Try again later.", 'لم يُرسل البريد. حاول لاحقًا.')));
  const levels = (x: Can | null) => PAGES.map((page) => x?.[page] ?? 0).join(), changed = office ? role !== p.role_id || (!role && levels(can) !== levels(p.can)) : [...skills].sort().join() !== [...p.skills].sort().join();
  const answer = office ? (role ? { change: 'role', role_id: role } : { change: 'permissions', can }) : { change: 'skills', skills };
  const help = self ? t('This is your account. Only another manager can change what you can open.', 'هذا حسابك. يمكن لمدير آخر فقط تغيير ما يمكنك فتحه.')
    : !change && canManage(me, 'team') ? t('This person can do more than you, so you can only look.', 'صلاحيات هذا الشخص أعلى من صلاحياتك، فيمكنك الاطلاع فقط.')
      : p.status === 'invited' ? t("They haven't opened the invitation yet.", 'لم يفتح الدعوة بعد.') : p.status === 'stopped' ? t("They can't sign in now.", 'لا يمكنه الدخول الآن.') : t('Changes work the next time they open a page.', 'تسري التغييرات عند فتحه أي صفحة.');
  return (
    <>
      <Header back={back} title={p.full_name} before={<Avatar name={p.full_name} size="big" />} tag={<PersonTag p={p} />} about={p.job_title ?? roleName(p)} />
      <div className="cols">
        <div>
          <Card title={t('Details', 'البيانات')}><dl className="facts"><Fact name={t('Full name', 'الاسم بالكامل')}>{p.full_name}</Fact><Fact name={t('Work email', 'بريد العمل')}>{p.email && <span className="ltr">{p.email}</span>}</Fact><Fact name={t('Mobile number', 'رقم الموبايل')}>{p.mobile && <Phone number={p.mobile} />}</Fact></dl></Card>
          {office ? <Card title={t('What they can open', 'ما يمكنه فتحه')}>
            {change && <><p className="muted">{t('Start from a role, then change any page.', 'ابدأ من دور ثم عدّل أي صفحة.')}</p><Chips label={t('Role', 'الدور')} picked={[role ?? 0]} onPick={(id) => { setRole(id || null); if (id) setCan(roles.find((r) => r.id === id)?.can ?? {}); }} options={[...roles.filter((r) => r.id === p.role_id || fits(r.can, me.can)).map((r) => ({ value: r.id, label: lang === 'ar' ? r.name_ar : r.name_en })), { value: 0, label: t('Own permissions', 'صلاحيات خاصة') }]} /></>}
            <Levels can={can} onChange={change ? (next) => { setCan(next); setRole(null); } : undefined} /></Card>
            : <Card title={t('Type of work', 'نوع العمل')}><p className="muted">{t('Requests of these types are suggested to them first.', 'تُقترح عليه الطلبات من هذه الأنواع أولًا.')}</p><SkillPicker disabled={!change} picked={skills} onChange={setSkills} /></Card>}
        </div>
        <div>
          <Card title={t('Access', 'الدخول')}><p className="muted">{help}</p><Failure error={asking ? null : save.error ?? invite.error} />
            {change && <Button look="primary" big disabled={!changed} busy={save.isPending && !asking} onClick={() => save.mutate(answer)}>{t('Save changes', 'حفظ التغييرات')}</Button>}
            {office && p.status === 'invited' && canManage(me, 'add_employees') && <Button big busy={invite.isPending} onClick={() => invite.mutate()}>{t('Send the invitation again', 'إعادة إرسال الدعوة')}</Button>}
            {change && p.second_step && p.status === 'active' && <Button big onClick={() => setAsking('reset')}>{t('Lost their phone?', 'فقد هاتفه؟')}</Button>}
            {change && (p.status === 'stopped' ? <Button big busy={save.isPending} onClick={() => save.mutate({ change: 'access', on: true })}>{t('Give access again', 'السماح بالدخول مجددًا')}</Button> : <Button big look="danger" onClick={() => setAsking('stop')}>{t('Stop access', 'إيقاف الدخول')}</Button>)}
          </Card>
          <Card title={t('Sign-in', 'تسجيل الدخول')}><dl className="facts"><Fact name={t('Last sign-in', 'آخر دخول')}>{p.last_sign_in_at ? f.when(p.last_sign_in_at) : t('Not yet', 'لم يدخل بعد')}</Fact><Fact name={t('Signs in with', 'يدخل باستخدام')}>{office ? t('Email, password and a code', 'البريد وكلمة المرور ورمز') : t('Mobile number', 'رقم الموبايل')}</Fact></dl></Card>
        </div>
      </div>
      {asking && <Dialog title={asking === 'stop' ? t(`Stop access for ${p.full_name}?`, `إيقاف دخول ${p.full_name}؟`) : t('Reset their sign-in codes?', 'إعادة ضبط رموز الدخول؟')} onClose={() => setAsking(null)}>
        <p className="muted">{asking === 'stop' ? t("They're signed out right away and can't open anything. You can give access again later.", 'سيتم تسجيل خروجه فورًا ولن يتمكن من فتح أي شيء. يمكنك السماح له مجددًا لاحقًا.')
          : t('Only do this if they lost their phone, and make sure it is really them. They are signed out, and set up their authenticator app again with their password.', 'افعل ذلك فقط إذا فقد هاتفه، وتأكد أنه هو فعلًا. سيتم تسجيل خروجه ويعيد إعداد تطبيق المصادقة باستخدام كلمة المرور.')}</p>
        <Failure error={save.error} />
        <div className="dialog-foot"><Button onClick={() => setAsking(null)}>{t('Cancel', 'إلغاء')}</Button><Button look="sure" busy={save.isPending} onClick={() => save.mutate(asking === 'stop' ? { change: 'access', on: false } : { change: 'second_step' })}>{asking === 'stop' ? t('Yes, stop access', 'نعم، إيقاف الدخول') : t('Yes, reset the codes', 'نعم، إعادة ضبط الرموز')}</Button></div></Dialog>}
    </>
  );
}
