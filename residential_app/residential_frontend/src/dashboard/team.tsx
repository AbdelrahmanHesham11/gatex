import { useState } from 'react';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { pageName, SKILLS, skillName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { Can, Page, Person, RoleInfo, Skill } from '../lib/types';
import { useToast } from '../ui/toast';
import { Avatar, Button, Chips, Dialog, Empty, Fact, Failure, Header, Input, Loaded, Phone, Select, Tabs, Tag } from '../ui/kit';

type Kind = Person['kind'];
const PAGES: Page[] = ['access_requests', 'profile_changes', 'household', 'units', 'maintenance', 'facilities', 'add_facilities', 'news', 'fees', 'gate_entries', 'guest_passes', 'analytics', 'activity_log', 'settings', 'team', 'add_employees'];
const ACTIONS: Page[] = ['add_facilities', 'add_employees']; // allowed or not, nothing to only look at
const useKinds = () => { const { t } = useLook(); return { office: t('Office', 'المكتب'), technician: t('Technicians', 'الفنيون'), guard: t('Guards', 'الحراس') }; };

export function Team() {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), kinds = useKinds();
  const query = useGet<{ people: Person[]; roles: RoleInfo[] }>('/team');
  const [kind, setKind] = useState<Kind>('office'), [open, setOpen] = useState<number | null>(null), [adding, setAdding] = useState(false);
  return (
    <>
      <Header title={t('Team and permissions', 'الفريق والصلاحيات')} about={t('Who works here and what they can open', 'من يعمل هنا وما يمكنه فتحه')}>{canManage(me, 'add_employees') && query.data && <Button look="primary" icon="plus" onClick={() => setAdding(true)}>{t('Add someone', 'إضافة شخص')}</Button>}</Header>
      <Tabs value={kind} onChange={setKind} options={(['office', 'technician', 'guard'] as const).map((k) => ({ value: k, label: kinds[k] }))} />
      <Loaded query={query}>{({ people, roles }) => {
        const shown = people.filter((p) => p.kind === kind), person = people.find((p) => p.id === open);
        return (
          <>
            <div className="card">{shown.length ? shown.map((p) => (
              <button key={p.id} type="button" className="item" onClick={() => setOpen(p.id)}><Avatar name={p.full_name} />
                <span className="grow"><span className="strong cut">{p.full_name}{p.id === me.me.id && ` (${t('you', 'أنت')})`}</span><span className="muted small cut">{p.kind === 'office' ? p.email : p.kind === 'guard' ? p.gate : p.skills.map((s) => skillName(s, t)).join(t(', ', '، '))}</span></span>
                {p.status !== 'active' && <Tag tone={p.status === 'stopped' ? 'bad' : 'warn'}>{p.status === 'stopped' ? t('Stopped', 'موقوف') : t('Invited', 'تمت الدعوة')}</Tag>}
                {p.kind === 'office' && <Tag>{(lang === 'ar' ? p.role_ar : p.role_en) ?? t('Own permissions', 'صلاحيات خاصة')}</Tag>}
                {p.last_sign_in_at && <span className="muted small">{f.ago(p.last_sign_in_at)}</span>}</button>))
              : <Empty icon="people">{t('Nobody here yet', 'لا يوجد أحد هنا بعد')}</Empty>}</div>
            {person && <PersonDialog key={person.id} p={person} roles={roles} onClose={() => setOpen(null)} />}
            {adding && <AddPerson kind={kind} roles={roles} onClose={() => setAdding(false)} />}
          </>);
      }}</Loaded>
    </>
  );
}

function AddPerson({ kind: start, roles, onClose }: { kind: Kind; roles: RoleInfo[]; onClose: () => void }) {
  const { t, lang } = useLook();
  const me = useMe(), kinds = useKinds(), toast = useToast();
  const mine = roles.filter((r) => fits(r.can, me.can));
  const [kind, setKind] = useState(start), [name, setName] = useState(''), [email, setEmail] = useState(''), [mobile, setMobile] = useState('+20'), [role, setRole] = useState(mine[0]?.id), [gate, setGate] = useState(me.gates[0]?.id), [skills, setSkills] = useState<Skill[]>([]);
  const add = useAction(() => {
    const full_name = name.trim();
    return api<{ emailed: boolean | null }>('POST', '/team', kind === 'office' ? { kind, full_name, email: email.trim(), role_id: role } : kind === 'guard' ? { kind, full_name, mobile, gate_id: gate } : { kind, full_name, mobile, skills });
  }, undefined, (r) => {
    toast(r.emailed === false ? t("Added, but the email didn't go out. Open the person and send it again.", 'تمت الإضافة لكن لم يُرسل البريد. افتح الشخص وأعد الإرسال.') : r.emailed ? t('Added. They got an email to choose a password.', 'تمت الإضافة وأُرسل بريد لاختيار كلمة المرور.') : t('Added', 'تمت الإضافة'));
    onClose();
  });
  return (
    <Dialog title={t('Add someone', 'إضافة شخص')} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Chips options={(['office', 'technician', 'guard'] as const).map((k) => ({ value: k, label: kinds[k] }))} picked={[kind]} onPick={setKind} />
        <Input label={t('Name', 'الاسم')} required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        {kind === 'office' ? <>
          <Input label={t('Work email', 'بريد العمل')} type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} hint={t('They get a link to choose their password', 'سيصله رابط لاختيار كلمة المرور')} />
          <Select label={t('Role', 'الدور')} required value={role} onChange={(e) => setRole(Number(e.target.value))}>{mine.map((r) => <option key={r.id} value={r.id}>{lang === 'ar' ? r.name_ar : r.name_en}</option>)}</Select>
        </> : <Input label={t('Mobile number', 'رقم الموبايل')} type="tel" dir="ltr" required pattern="\+[1-9]\d{7,14}" title="+201001234567" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/[\s-]/g, ''))} hint={t('With the country code, like +201001234567', 'مع كود الدولة، مثل 201001234567+')} />}
        {kind === 'guard' && <Select label={t('Gate', 'البوابة')} required value={gate} onChange={(e) => setGate(Number(e.target.value))}>{me.gates.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>}
        {kind === 'technician' && <SkillPicker picked={skills} onChange={setSkills} />}
        <Failure error={add.error} />
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" busy={add.isPending}>{t('Add', 'إضافة')}</Button></div>
      </form>
    </Dialog>
  );
}
function SkillPicker({ picked, onChange, disabled }: { picked: Skill[]; onChange: (s: Skill[]) => void; disabled?: boolean }) {
  const { t } = useLook();
  return <div className="field">{t('What do they fix?', 'ماذا يصلح؟')}<Chips disabled={disabled} options={SKILLS.map((s) => ({ value: s, label: skillName(s, t) }))} picked={picked} onPick={(s) => onChange(picked.includes(s) ? picked.filter((x) => x !== s) : [...picked, s])} /></div>;
}
/** Nobody can give more than they have. The API checks it too. */
const fits = (can: Can | null, mine: Can) => Object.entries(can ?? {}).every(([page, level]) => (mine[page as Page] ?? 0) >= level);

function PersonDialog({ p, roles, onClose }: { p: Person; roles: RoleInfo[]; onClose: () => void }) {
  const { t, lang } = useLook();
  const f = useFormat(), me = useMe(), toast = useToast();
  const self = p.id === me.me.id, change = canManage(me, 'team') && !self && fits(p.can, me.can);
  const [role, setRole] = useState<number | null>(p.role_id), [can, setCan] = useState<Can>(p.can ?? {}), [skills, setSkills] = useState(p.skills), [gate, setGate] = useState(p.gate_id), [stopping, setStopping] = useState(false);
  const save = useAction((v: object) => api('PATCH', `/team/${p.id}`, v), t('Saved', 'تم الحفظ'), onClose);
  const invite = useAction(() => api<{ emailed: boolean }>('POST', `/team/${p.id}/invite`), undefined, (r) => toast(r.emailed ? t('Invitation sent', 'تم إرسال الدعوة') : t("The email didn't go out. Try again later.", 'لم يُرسل البريد. حاول لاحقًا.')));
  const answer = p.kind === 'office' ? (role ? { change: 'role', role_id: role } : { change: 'permissions', can }) : p.kind === 'technician' ? { change: 'skills', skills } : { change: 'gate', gate_id: gate };
  return (
    <Dialog wide={p.kind === 'office'} title={p.full_name} onClose={onClose}>
      <dl className="facts"><Fact name={t('Email', 'البريد')}>{p.email && <span className="ltr">{p.email}</span>}</Fact><Fact name={t('Number', 'الرقم')}>{p.mobile && <Phone number={p.mobile} />}</Fact><Fact name={t('Last signed in', 'آخر دخول')}>{p.last_sign_in_at && f.when(p.last_sign_in_at)}</Fact></dl>
      {self && <p className="note">{t("You can't change your own access. Another manager can.", 'لا يمكنك تغيير صلاحياتك. يمكن لمدير آخر ذلك.')}</p>}
      {!self && !change && canManage(me, 'team') && <p className="note">{t('This person can do more than you, so you can only look.', 'صلاحيات هذا الشخص أعلى من صلاحياتك، فيمكنك الاطلاع فقط.')}</p>}
      {p.kind === 'office' && <>
        <Select label={t('Role', 'الدور')} disabled={!change} value={role ?? ''} onChange={(e) => { const id = Number(e.target.value) || null; setRole(id); if (id) setCan(roles.find((r) => r.id === id)?.can ?? {}); }}>
          {roles.filter((r) => r.id === p.role_id || fits(r.can, me.can)).map((r) => <option key={r.id} value={r.id}>{lang === 'ar' ? r.name_ar : r.name_en}</option>)}<option value="">{t('Own permissions', 'صلاحيات خاصة')}</option></Select>
        <div className="scroll"><table><thead><tr><th>{t('Page', 'الصفحة')}</th><th>{t('Can', 'يمكنه')}</th></tr></thead><tbody>{PAGES.map((page) => (
          <tr key={page}><td>{pageName(page, t)}</td><td><Chips disabled={!change || role !== null} picked={[can[page] ?? 0]} onPick={(level) => setCan((old) => { const next = { ...old }; if (level) next[page] = level as 1 | 2; else delete next[page]; return next; })}
            options={[{ value: 0, label: t('Nothing', 'لا شيء') }, ...(ACTIONS.includes(page) ? [] : [{ value: 1, label: t('Look', 'اطلاع') }]), { value: 2, label: ACTIONS.includes(page) ? t('Yes', 'نعم') : t('Change', 'تعديل') }].filter((o) => o.value <= (me.can[page] ?? 0) || o.value === can[page])} /></td></tr>))}</tbody></table></div>
      </>}
      {p.kind === 'technician' && <SkillPicker disabled={!change} picked={skills} onChange={setSkills} />}
      {p.kind === 'guard' && <Select label={t('Gate', 'البوابة')} disabled={!change} value={gate ?? ''} onChange={(e) => setGate(Number(e.target.value))}>{me.gates.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>}
      <Failure error={save.error ?? invite.error} />
      {stopping && <p className="note warn">{t('They are signed out at once and can\'t sign in until you allow it again.', 'سيتم تسجيل خروجه فورًا ولن يتمكن من الدخول حتى تسمح له مجددًا.')}</p>}
      <div className="dialog-foot">
        {p.kind === 'office' && p.status === 'invited' && canManage(me, 'add_employees') && <Button busy={invite.isPending} onClick={() => invite.mutate()}>{t('Send the invitation again', 'إعادة إرسال الدعوة')}</Button>}
        {change && (p.status === 'stopped' ? <Button busy={save.isPending} onClick={() => save.mutate({ change: 'access', on: true })}>{t('Allow again', 'السماح مجددًا')}</Button>
          : <Button look="danger" busy={save.isPending} onClick={() => (stopping ? save.mutate({ change: 'access', on: false }) : setStopping(true))}>{stopping ? t('Yes, stop access', 'نعم، إيقاف الدخول') : t('Stop access', 'إيقاف الدخول')}</Button>)}
        {change && <Button look="primary" busy={save.isPending} onClick={() => save.mutate(answer)}>{t('Save', 'حفظ')}</Button>}
      </div>
    </Dialog>
  );
}
