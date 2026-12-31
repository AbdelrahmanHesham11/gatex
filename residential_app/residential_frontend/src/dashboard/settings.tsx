import { useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { client, useAction, useGet } from '../lib/query';
import type { HelpQuestion, OfficeDay, Settings as Data } from '../lib/types';
import { Area, Button, Dialog, Failure, Header, Input, Loaded, SaveBar } from '../ui/kit';

type Kind = 'area' | 'gate' | 'type';
type Open = { kind: 'new'; what: Kind } | { kind: 'question'; q: HelpQuestion | null } | { kind: 'remove'; what: Kind; id: number; name: string };
const useSave = (onClose: () => void) => { const { t } = useLook(); return useAction((v: object) => api('PATCH', '/settings', v), t('Saved', 'تم الحفظ'), onClose); };

/** What can be changed right on the page. It is saved together, with the bar at the bottom. */
interface Draft { contact: { office_phone: string; security_phone: string; email: string; office_address: string }; hours: OfficeDay[]; names: Record<string, string>; limits: Record<number, number>; due_day: number }
const draftOf = (s: Data): Draft => ({
  contact: { office_phone: s.compound.office_phone ?? '', security_phone: s.compound.security_phone ?? '', email: s.compound.email ?? '', office_address: s.compound.office_address ?? '' },
  hours: Array.from({ length: 7 }, (_, i) => { const d = s.compound.office_hours?.[i]; return { open: !!d?.open, from: d?.from ?? '09:00', to: d?.to ?? '17:00' }; }),
  names: Object.fromEntries([...s.areas.map((x) => [`area ${x.id}`, x.name]), ...s.gates.map((x) => [`gate ${x.id}`, x.name]), ...s.types.map((x) => [`type ${x.id}`, x.name])]),
  limits: Object.fromEntries(s.types.map((x) => [x.id, x.daily_pass_limit])), due_day: s.compound.fee_due_day,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Only the parts that are different, one change for each. */
function changesOf(s: Data, was: Draft, v: Draft): object[] {
  const renamed = (what: 'area' | 'gate', list: { id: number }[]) => list.filter((x) => was.names[`${what} ${x.id}`] !== v.names[`${what} ${x.id}`]).map((x) => ({ change: what, id: x.id, name: v.names[`${what} ${x.id}`].trim() }));
  return [
    ...renamed('area', s.areas), ...renamed('gate', s.gates),
    ...s.types.filter((x) => was.names[`type ${x.id}`] !== v.names[`type ${x.id}`] || was.limits[x.id] !== v.limits[x.id]).map((x) => ({ change: 'type', id: x.id, name: v.names[`type ${x.id}`].trim(), daily_pass_limit: v.limits[x.id] })),
    ...(same(was.contact, v.contact) ? [] : [{ change: 'contact', ...Object.fromEntries(Object.entries(v.contact).map(([k, x]) => [k, x.trim() || null])) }]),
    ...(same(was.hours, v.hours) ? [] : [{ change: 'hours', office_hours: v.hours }]), ...(was.due_day === v.due_day ? [] : [{ change: 'due_day', fee_due_day: v.due_day }]),
  ];
}

export function Settings() {
  const { t } = useLook();
  const query = useGet<Data>('/settings');
  return (
    <>
      <Header title={t('Compound settings', 'إعدادات الكمبوند')} about={t('These settings change what residents see in the app', 'تغيّر هذه الإعدادات ما يراه السكان في التطبيق')} />
      <Loaded query={query}>{(s) => <Form s={s} />}</Loaded>
    </>
  );
}

function Form({ s }: { s: Data }) {
  const { t, lang } = useLook();
  const f = useFormat(), manage = canManage(useMe(), 'settings'), was = draftOf(s), [draft, setDraft] = useState<Draft | null>(null), v = draft ?? was, [open, setOpen] = useState<Open | null>(null), [sure, setSure] = useState(false);
  const set = (change: Partial<Draft>) => setDraft({ ...v, ...change }), changes = draft ? changesOf(s, was, draft) : [];
  const save = useAction(async () => {
    try { for (const change of changes) await api('PATCH', '/settings', change); }
    catch (e) { await client.invalidateQueries({ queryKey: ['/settings'] }); throw e; } // what went through is saved; the bar keeps the rest
  }, t('Saved. Residents see the changes now.', 'تم الحفظ. يرى السكان التغييرات الآن.'), () => { setDraft(null); setSure(false); });
  const order = useAction((questions: number[]) => api('PATCH', '/settings', { change: 'order', questions }));
  const units = (n: number) => (n ? t(`${n} apartments`, `${n} شقة`) : t('No apartments', 'لا توجد شقق'));
  const span = (d: OfficeDay) => (d.open ? t(`${f.hour(d.from)} to ${f.hour(d.to)}`, `${f.hour(d.from)} إلى ${f.hour(d.to)}`) : t('Closed', 'مغلق'));
  const days = v.hours.map((d, i) => ({ i, name: f.weekday(i, 'long'), before: s.compound.office_hours ? span(was.hours[i]) : t('Not set', 'غير محدد'), after: span(d), changed: !same(d, was.hours[i]) })).filter((d) => d.changed);
  const number = (x: string) => !x || /^\+?[0-9]{3,15}$/.test(x), mail = !v.contact.email.trim() || /^\S+@\S+\.\S+$/.test(v.contact.email.trim());
  const valid = Object.values(v.names).every((x) => x.trim()) && v.hours.every((d) => !d.open || d.from < d.to) && number(v.contact.office_phone) && number(v.contact.security_phone) && mail && v.contact.office_address.trim().length !== 1;

  const name = (what: Kind, x: { id: number; name: string }, about?: string, locked?: boolean) => (
    <div key={x.id} className="edit-row"><input className="input grow" aria-label={t(`Name of ${x.name}`, `اسم ${x.name}`)} maxLength={60} disabled={!manage} aria-invalid={!v.names[`${what} ${x.id}`]?.trim() || undefined} value={v.names[`${what} ${x.id}`] ?? x.name} onChange={(e) => set({ names: { ...v.names, [`${what} ${x.id}`]: e.target.value } })} />
      {about && <span className="muted">{about}</span>}{manage && <Button icon="trash" disabled={locked} title={locked ? t('It still has apartments', 'لا تزال به شقق') : undefined} aria-label={t(`Remove ${x.name}`, `إزالة ${x.name}`)} onClick={() => setOpen({ kind: 'remove', what, id: x.id, name: x.name })} />}</div>);
  const part = (title: string, about: string, children: ReactNode, add?: string, onAdd?: () => void) => <section className="card pad"><h2>{title}</h2><p className="muted small" style={{ marginBottom: 12 }}>{about}</p>{children}{add && manage && <div style={{ marginTop: 12 }}><Button icon="plus" onClick={onAdd}>{add}</Button></div>}</section>;
  const contact = (key: keyof Draft['contact'], label: string, bad: boolean, rest = {}) => <label className="edit-row"><span style={{ width: 130, flexShrink: 0 }}>{label}</span><input className="input grow" dir="ltr" maxLength={200} disabled={!manage} aria-invalid={bad || undefined} value={v.contact[key]} onChange={(e) => set({ contact: { ...v.contact, [key]: key.endsWith('phone') ? e.target.value.replace(/[\s-]/g, '') : e.target.value } })} {...rest} /></label>;
  return (
    <>
      <div className="halves even">
        <div className="stack" style={{ gap: 16 }}>
          {part(t('Areas', 'المناطق'), t('Used for apartments, news and analytics', 'تُستخدم للشقق والأخبار والتحليلات'), s.areas.map((x) => name('area', x, units(x.units), x.units > 0)), t('Add an area', 'إضافة منطقة'), () => setOpen({ kind: 'new', what: 'area' }))}
          {part(t('Gates', 'البوابات'), t('Used for gate entries and guest passes', 'تُستخدم لسجل البوابات والتصاريح'), s.gates.map((x) => name('gate', x)), t('Add a gate', 'إضافة بوابة'), () => setOpen({ kind: 'new', what: 'gate' }))}
          {part(t('Apartment types', 'أنواع الشقق'), t('Used for the guest pass limit and the monthly fee', 'تُستخدم لحد التصاريح والرسوم الشهرية'), s.types.map((x) => name('type', x, units(x.units), x.units > 0)), t('Add a type', 'إضافة نوع'), () => setOpen({ kind: 'new', what: 'type' }))}
          {part(t('Daily guest pass limit', 'الحد اليومي لتصاريح الزوار'), t('How many passes one home can create each day', 'عدد التصاريح التي يمكن للمنزل الواحد إنشاؤها يوميًا'), s.types.map((x) => { const n = v.limits[x.id] ?? x.daily_pass_limit, to = (k: number) => set({ limits: { ...v.limits, [x.id]: Math.min(500, Math.max(0, k)) } }); return (
            <div key={x.id} className="line"><span className="grow">{x.name}</span><span className="row" style={{ gap: 8 }}>{manage && <Button icon="minus" disabled={n <= 0} aria-label={t(`Fewer for ${x.name}`, `أقل لـ ${x.name}`)} onClick={() => to(n - 1)} />}<b className="num" aria-live="polite" style={{ width: 36, textAlign: 'center', fontSize: 16 }}>{n}</b>{manage && <Button icon="plus" disabled={n >= 500} aria-label={t(`More for ${x.name}`, `أكثر لـ ${x.name}`)} onClick={() => to(n + 1)} />}</span></div>); }))}
        </div>
        <div className="stack" style={{ gap: 16 }}>
          {part(t('Office hours', 'مواعيد المكتب'), s.compound.office_hours ? t('Shown under Call management', 'تظهر ضمن الاتصال بالإدارة') : t('Not set yet. Residents see no hours.', 'غير محددة بعد ولا تظهر للسكان.'), v.hours.map((d, i) => { const day = f.weekday(i, 'long'), change = (c: Partial<OfficeDay>) => set({ hours: v.hours.map((x, k) => (k === i ? { ...x, ...c } : x)) }); return (
            <div key={i} className="hours-row"><button type="button" role="switch" className="switch" aria-checked={d.open} disabled={!manage} onClick={() => change({ open: !d.open })}><i aria-hidden /><span>{day}</span></button>
              {d.open ? <span className="row" style={{ gap: 8 }}>
                <Time label={t(`${day}, from`, `${day}، من`)} value={d.from} disabled={!manage} options={HALVES.slice(0, -1)} onChange={(from) => change({ from, to: d.to > from ? d.to : HALVES[Math.min(HALVES.indexOf(from) + 2, HALVES.length - 1)] })} /><span className="muted">{t('to', 'إلى')}</span>
                <Time label={t(`${day}, to`, `${day}، إلى`)} value={d.to} disabled={!manage} options={HALVES.filter((h) => h > d.from)} onChange={(to) => change({ to })} /></span> : <span className="muted">{t('Closed', 'مغلق')}</span>}</div>); }))}
          {part(t('Contact numbers and email', 'أرقام التواصل والبريد'), t('Residents call these from Help and Maintenance', 'يتصل بها السكان من المساعدة والصيانة'), <>{contact('office_phone', t('Office phone', 'هاتف المكتب'), !number(v.contact.office_phone), { type: 'tel' })}{contact('security_phone', t('Security phone', 'هاتف الأمن'), !number(v.contact.security_phone), { type: 'tel' })}{contact('email', t('Email', 'البريد الإلكتروني'), !mail, { type: 'email' })}{contact('office_address', t('Office address', 'عنوان المكتب'), v.contact.office_address.trim().length === 1, { dir: 'auto' })}</>)}
          {part(t('Monthly fees', 'الرسوم الشهرية'), t('It counts from the next bills', 'يُطبق على الفواتير القادمة'), <label className="line"><span className="grow">{t('Last day to pay in the month', 'آخر يوم للسداد في الشهر')}</span><select className="input" style={{ width: 84 }} disabled={!manage} value={v.due_day} onChange={(e) => set({ due_day: Number(e.target.value) })}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>)}
          {part(t('Help questions', 'أسئلة المساعدة'), t('Shown on the Help page, in this order', 'تظهر في صفحة المساعدة بهذا الترتيب'), <>{s.questions.map((q, i) => { const text = lang === 'ar' ? q.question_ar : q.question_en; return <div key={q.id} className="line"><span className="grow two-line" style={{ whiteSpace: 'normal' }}><span className="strong">{text}</span><span className="text">{lang === 'ar' ? q.answer_ar : q.answer_en}</span></span>
            {manage && i > 0 && <Button icon="up" disabled={order.isPending} aria-label={t(`Move up: ${text}`, `لأعلى: ${text}`)} onClick={() => { const ids = s.questions.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; order.mutate(ids); }} />}{manage && <Button icon="edit" aria-label={t(`Edit: ${text}`, `تعديل: ${text}`)} onClick={() => setOpen({ kind: 'question', q })} />}</div>; })}{!s.questions.length && <p className="muted">{t('No questions yet', 'لا توجد أسئلة بعد')}</p>}</>, t('Add a question', 'إضافة سؤال'), () => setOpen({ kind: 'question', q: null }))}
        </div>
      </div>
      <SaveBar show={!!changes.length} busy={save.isPending} error={!valid ? null : save.error} onUndo={() => { setDraft(null); save.reset(); }} onSave={() => { if (valid) { if (days.length) setSure(true); else save.mutate(); } }} />
      {sure && <Dialog title={t('Change the office hours?', 'تغيير مواعيد المكتب؟')} onClose={() => setSure(false)}>
        <p className="muted">{t('Residents see these hours under Call management.', 'يرى السكان هذه المواعيد ضمن الاتصال بالإدارة.')}{changes.length > 1 && ` ${t('Your other changes are saved too.', 'ستُحفظ تغييراتك الأخرى أيضًا.')}`}</p>
        <div className="note" style={{ display: 'block', padding: '4px 16px' }}><div className="diff"><span>{t('Day', 'اليوم')}</span><span>{t('Now', 'الآن')}</span><span>{t('New', 'الجديد')}</span></div>{days.map((d) => <div key={d.i} className="diff"><span className="strong">{d.name}</span><span className="muted">{d.before}</span><span className="strong copper-text">{d.after}</span></div>)}</div>
        <Failure error={save.error} />
        <div className="dialog-foot"><Button onClick={() => setSure(false)}>{t('Keep editing', 'متابعة التعديل')}</Button><Button look="primary" busy={save.isPending} onClick={() => save.mutate()}>{t('Save changes', 'حفظ التغييرات')}</Button></div>
      </Dialog>}
      {open?.kind === 'question' && <Question q={open.q} onClose={() => setOpen(null)} />}
      {open?.kind === 'new' && <Name kind={open.what} onClose={() => setOpen(null)} />}
      {open?.kind === 'remove' && <Remove {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Every half hour of the day. */
const HALVES = [...Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`), '23:59'];
function Time({ label, value, options, disabled, onChange }: { label: string; value: string; options: string[]; disabled: boolean; onChange: (v: string) => void }) {
  const f = useFormat();
  return <select className="input" aria-label={label} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>{[...new Set([...options, value])].sort().map((h) => <option key={h} value={h}>{f.hour(h)}</option>)}</select>;
}

function Remove({ what, id, name, onClose }: { what: Kind; id: number; name: string; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose);
  return <Dialog title={t(`Remove ${name}?`, `إزالة ${name}؟`)} onClose={onClose}><p className="muted">{what === 'gate' ? t('Guards can no longer choose this gate. Old entries stay in the list.', 'لن يتمكن الحراس من اختيار هذه البوابة. تبقى عمليات الدخول السابقة في السجل.') : t('You can add it again later.', 'يمكنك إضافته مرة أخرى لاحقًا.')}</p><Failure error={save.error} />
    <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="sure" busy={save.isPending} onClick={() => save.mutate({ change: 'remove', what, id })}>{t('Yes, remove it', 'نعم، إزالة')}</Button></div></Dialog>;
}

function Foot({ busy, onClose, onRemove }: { busy: boolean; onClose: () => void; onRemove?: () => void }) {
  const { t } = useLook();
  const [sure, setSure] = useState(false);
  return <div className="dialog-foot">{onRemove && <Button look="danger" style={{ marginInlineEnd: 'auto' }} disabled={busy} onClick={() => (sure ? onRemove() : setSure(true))}>{sure ? t('Yes, remove it', 'نعم، إزالة') : t('Remove', 'إزالة')}</Button>}<Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" busy={busy}>{t('Save', 'حفظ')}</Button></div>;
}

function Name({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [name, setName] = useState(''), [limit, setLimit] = useState('10');
  return (
    <Dialog title={{ area: t('Add an area', 'إضافة منطقة'), gate: t('Add a gate', 'إضافة بوابة'), type: t('Add a type', 'إضافة نوع') }[kind]} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: kind, id: null, name: name.trim(), ...(kind === 'type' && { daily_pass_limit: Number(limit) }) }); }}>
      <Input label={t('Name', 'الاسم')} required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      {kind === 'type' && <Input label={t('Guest passes a day for one apartment', 'تصاريح الزوار يوميًا للشقة الواحدة')} type="number" required min={0} max={500} value={limit} onChange={(e) => setLimit(e.target.value)} hint={t('0 = none', '0 = لا يوجد')} />}
      <Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} />
    </form></Dialog>
  );
}

function Question({ q, onClose }: { q: HelpQuestion | null; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [v, setV] = useState({ question_en: q?.question_en ?? '', question_ar: q?.question_ar ?? '', answer_en: q?.answer_en ?? '', answer_ar: q?.answer_ar ?? '' });
  return (
    <Dialog look="drawer" title={q ? t('Edit the question', 'تعديل السؤال') : t('Add a question', 'إضافة سؤال')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: 'question', id: q?.id ?? null, ...v }); }}>
      <Input label={t('Question in English', 'السؤال بالإنجليزية')} dir="ltr" required minLength={3} maxLength={200} value={v.question_en} onChange={(e) => setV({ ...v, question_en: e.target.value })} /><Area label={t('Answer in English', 'الإجابة بالإنجليزية')} dir="ltr" required minLength={3} maxLength={1500} value={v.answer_en} onChange={(e) => setV({ ...v, answer_en: e.target.value })} />
      <Input label="السؤال بالعربية" dir="rtl" required minLength={3} maxLength={200} value={v.question_ar} onChange={(e) => setV({ ...v, question_ar: e.target.value })} /><Area label="الإجابة بالعربية" dir="rtl" required minLength={3} maxLength={1500} value={v.answer_ar} onChange={(e) => setV({ ...v, answer_ar: e.target.value })} />
      <Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} onRemove={q ? () => save.mutate({ change: 'remove', what: 'question', id: q.id }) : undefined} />
    </form></Dialog>
  );
}
