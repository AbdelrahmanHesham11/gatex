import { useState } from 'react';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { HelpQuestion, OfficeDay, Settings as Data } from '../lib/types';
import { Area, Button, Check, Dialog, Fact, Failure, Header, Input, Loaded, Phone } from '../ui/kit';

type Kind = 'area' | 'gate' | 'type';
type Open = { kind: Kind; id: number | null; name: string; limit?: number } | { kind: 'question'; q: HelpQuestion | null } | { kind: 'contact' | 'hours' | 'due_day' };
const useSave = (onClose: () => void) => { const { t } = useLook(); return useAction((v: object) => api('PATCH', '/settings', v), t('Saved', 'تم الحفظ'), onClose); };

export function Settings() {
  const { t, lang } = useLook();
  const f = useFormat(), manage = canManage(useMe(), 'settings'), query = useGet<Data>('/settings'), [open, setOpen] = useState<Open | null>(null), order = useAction((questions: number[]) => api('PATCH', '/settings', { change: 'order', questions }));
  const add = (label: string, o: Open) => manage && <Button icon="plus" onClick={() => setOpen(o)}>{label}</Button>, edit = (label: string, o: Open) => manage && <Button look="plain" icon="edit" aria-label={label} onClick={() => setOpen(o)} />;
  const change = t('Change', 'تعديل');
  return (
    <>
      <Header title={t('Compound settings', 'إعدادات الكمبوند')} about={t('These change what residents see in the app', 'تغيّر هذه الإعدادات ما يراه السكان في التطبيق')} />
      <Loaded query={query}>{(s) => {
        const c = s.compound, units = (n: number) => t(`Apartments: ${n}`, `الشقق: ${n}`);
        return (
          <div className="halves">
            <section className="card pad stack"><div className="row between"><h2>{t('Contact', 'التواصل')}</h2>{edit(t('Change the contact details', 'تعديل بيانات التواصل'), { kind: 'contact' })}</div>
              <p className="muted small">{t('Residents call these from Help and Maintenance', 'يتصل بها السكان من المساعدة والصيانة')}</p>
              <dl className="facts">{([[t('Office', 'المكتب'), c.office_phone && <Phone number={c.office_phone} />], [t('Security', 'الأمن'), c.security_phone && <Phone number={c.security_phone} />], [t('Email', 'البريد'), c.email && <span className="ltr">{c.email}</span>], [t('Office address', 'عنوان المكتب'), c.office_address]] as const).map(([name, v]) => <Fact key={name} name={name}>{v || <span className="muted">{t('Not set', 'غير محدد')}</span>}</Fact>)}</dl></section>
            <section className="card pad stack"><div className="row between"><h2>{t('Office hours', 'مواعيد المكتب')}</h2>{edit(t('Change the office hours', 'تعديل مواعيد المكتب'), { kind: 'hours' })}</div>
              {c.office_hours ? <dl className="facts">{c.office_hours.map((d, i) => <Fact key={i} name={f.weekday(i, 'long')}>{d.open && d.from && d.to ? `${f.hour(d.from)} – ${f.hour(d.to)}` : <span className="muted">{t('Closed', 'مغلق')}</span>}</Fact>)}</dl> : <p className="muted">{t('Not set. Residents see no hours.', 'غير محددة ولا تظهر للسكان.')}</p>}</section>
            {([['area', t('Areas', 'المناطق'), t('Used for apartments, news and analytics', 'تُستخدم للشقق والأخبار والتحليلات'), t('Add an area', 'إضافة منطقة'), s.areas.map((x) => ({ ...x, about: units(x.units) }))],
              ['gate', t('Gates', 'البوابات'), t('Used for guards, gate entries and guest passes', 'تُستخدم للحراس وسجل البوابات والتصاريح'), t('Add a gate', 'إضافة بوابة'), s.gates.map((x) => ({ ...x, about: t(`Guards: ${x.guards}`, `الحراس: ${x.guards}`) }))],
              ['type', t('Apartment types and guest passes', 'أنواع الشقق وتصاريح الزوار'), t('How many passes one apartment can make for a day', 'عدد التصاريح التي يمكن للشقة إنشاؤها لليوم الواحد'), t('Add a type', 'إضافة نوع'), s.types.map((x) => ({ ...x, about: `${t(`Passes a day: ${x.daily_pass_limit}`, `التصاريح يوميًا: ${x.daily_pass_limit}`)} · ${units(x.units)}` }))]] as const).map(([kind, title, about, label, rows]) => (
              <section key={kind} className="card pad stack"><div><h2>{title}</h2><p className="muted small">{about}</p></div>
                <div>{rows.map((x) => <div key={x.id} className="line"><span className="grow cut strong">{x.name}</span><span className="muted small">{x.about}</span>{edit(`${change} ${x.name}`, { kind, id: x.id, name: x.name, limit: 'daily_pass_limit' in x ? x.daily_pass_limit : undefined })}</div>)}</div>
                <div>{add(label, { kind, id: null, name: '', limit: 10 })}</div></section>))}
            <section className="card pad stack"><div className="row between"><h2>{t('Monthly fees', 'الرسوم الشهرية')}</h2>{edit(t('Change the day', 'تغيير اليوم'), { kind: 'due_day' })}</div><p>{t(`Must be paid by day ${c.fee_due_day} of the month`, `يجب سدادها حتى يوم ${c.fee_due_day} من الشهر`)}</p></section>
            <section className="card pad stack" style={{ gridColumn: '1 / -1' }}><div><h2>{t('Help questions', 'أسئلة المساعدة')}</h2><p className="muted small">{t('Shown on the Help page of the app, in this order', 'تظهر في صفحة المساعدة بالتطبيق بهذا الترتيب')}</p></div>
              <div>{s.questions.map((q, i) => <div key={q.id} className="line"><div className="grow"><div className="strong">{lang === 'ar' ? q.question_ar : q.question_en}</div><div className="muted small text">{lang === 'ar' ? q.answer_ar : q.answer_en}</div></div>
                {manage && i > 0 && <Button look="plain" disabled={order.isPending} onClick={() => { const ids = s.questions.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; order.mutate(ids); }}>{t('Move up', 'لأعلى')}</Button>}{edit(`${change} ${q.question_en}`, { kind: 'question', q })}</div>)}
                {!s.questions.length && <p className="muted">{t('No questions yet', 'لا توجد أسئلة بعد')}</p>}</div>
              <div>{add(t('Add a question', 'إضافة سؤال'), { kind: 'question', q: null })}</div></section>
            {open && (open.kind === 'contact' ? <Contact c={c} onClose={() => setOpen(null)} /> : open.kind === 'hours' ? <Hours now={c.office_hours} onClose={() => setOpen(null)} /> : open.kind === 'due_day' ? <DueDay now={c.fee_due_day} onClose={() => setOpen(null)} />
              : 'q' in open ? <Question q={open.q} onClose={() => setOpen(null)} /> : 'name' in open && <Name {...open} onClose={() => setOpen(null)} />)}
          </div>);
      }}</Loaded>
    </>
  );
}

function Foot({ busy, onClose, onRemove }: { busy: boolean; onClose: () => void; onRemove?: () => void }) {
  const { t } = useLook();
  const [sure, setSure] = useState(false);
  return <div className="dialog-foot">{onRemove && <Button look="danger" style={{ marginInlineEnd: 'auto' }} disabled={busy} onClick={() => (sure ? onRemove() : setSure(true))}>{sure ? t('Yes, remove it', 'نعم، إزالة') : t('Remove', 'إزالة')}</Button>}<Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" busy={busy}>{t('Save', 'حفظ')}</Button></div>;
}

function Name({ kind, id, name: start, limit: before, onClose }: { kind: Kind; id: number | null; name: string; limit?: number; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [name, setName] = useState(start), [limit, setLimit] = useState(String(before ?? 10));
  const title = { area: id ? t('Edit the area', 'تعديل المنطقة') : t('Add an area', 'إضافة منطقة'), gate: id ? t('Edit the gate', 'تعديل البوابة') : t('Add a gate', 'إضافة بوابة'), type: id ? t('Edit the type', 'تعديل النوع') : t('Add a type', 'إضافة نوع') }[kind];
  return (
    <Dialog title={title} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: kind, id, name: name.trim(), ...(kind === 'type' && { daily_pass_limit: Number(limit) }) }); }}>
      <Input label={t('Name', 'الاسم')} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      {kind === 'type' && <Input label={t('Guest passes a day for one apartment', 'تصاريح الزوار يوميًا للشقة الواحدة')} type="number" required min={0} max={500} value={limit} onChange={(e) => setLimit(e.target.value)} hint={t('0 = none. Passes already made stay valid.', '0 = لا يوجد. تبقى التصاريح السابقة صالحة.')} />}
      <Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} onRemove={id ? () => save.mutate({ change: 'remove', what: kind, id }) : undefined} />
    </form></Dialog>
  );
}

function Contact({ c, onClose }: { c: Data['compound']; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [v, setV] = useState({ office_phone: c.office_phone ?? '', security_phone: c.security_phone ?? '', email: c.email ?? '', office_address: c.office_address ?? '' });
  const phone = { type: 'tel', dir: 'ltr', pattern: '\\+?[0-9]{3,15}', title: '+20220000000' } as const;
  return (
    <Dialog title={t('Contact', 'التواصل')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: 'contact', ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || null])) }); }}>
      <Input label={t('Office number', 'رقم المكتب')} {...phone} value={v.office_phone} onChange={(e) => setV({ ...v, office_phone: e.target.value.replace(/[\s-]/g, '') })} /><Input label={t('Security number', 'رقم الأمن')} {...phone} value={v.security_phone} onChange={(e) => setV({ ...v, security_phone: e.target.value.replace(/[\s-]/g, '') })} />
      <Input label={t('Email', 'البريد الإلكتروني')} type="email" dir="ltr" maxLength={200} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /><Input label={t('Office address', 'عنوان المكتب')} minLength={2} maxLength={200} placeholder={t('Building A, ground floor', 'مبنى A، الدور الأرضي')} value={v.office_address} onChange={(e) => setV({ ...v, office_address: e.target.value })} />
      <Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} />
    </form></Dialog>
  );
}

function Hours({ now, onClose }: { now: Partial<OfficeDay>[] | null; onClose: () => void }) {
  const { t } = useLook();
  const f = useFormat(), save = useSave(onClose), [days, setDays] = useState<OfficeDay[]>(() => Array.from({ length: 7 }, (_, i) => ({ open: now ? !!now[i]?.open : i < 5, from: now?.[i]?.from ?? '09:00', to: now?.[i]?.to ?? '17:00' })));
  const set = (i: number, change: Partial<OfficeDay>) => setDays(days.map((d, k) => (k === i ? { ...d, ...change } : d))), wrong = days.some((d) => d.open && !(d.from && d.to && d.from < d.to));
  return (
    <Dialog title={t('Office hours', 'مواعيد المكتب')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (!wrong) save.mutate({ change: 'hours', office_hours: days }); }}>
      {days.map((d, i) => { const name = f.weekday(i, 'long'); return (
        <div key={i} className="row between wrap" style={{ minHeight: 40 }}><Check label={name} checked={d.open} onChange={(open) => set(i, { open })} />
          {d.open ? <span className="row"><input className="input" style={{ width: 'auto' }} type="time" required aria-label={`${name}: ${t('from', 'من')}`} value={d.from} onChange={(e) => set(i, { from: e.target.value })} /><span className="muted">{t('to', 'إلى')}</span><input className="input" style={{ width: 'auto' }} type="time" required aria-invalid={d.from >= d.to || undefined} aria-label={`${name}: ${t('to', 'إلى')}`} value={d.to} onChange={(e) => set(i, { to: e.target.value })} /></span> : <span className="muted">{t('Closed', 'مغلق')}</span>}</div>); })}
      {wrong && <p className="note warn">{t('The end must be after the start.', 'يجب أن تكون النهاية بعد البداية.')}</p>}<Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} />
    </form></Dialog>
  );
}

function DueDay({ now, onClose }: { now: number; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [day, setDay] = useState(String(now));
  return <Dialog title={t('Monthly fees', 'الرسوم الشهرية')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: 'due_day', fee_due_day: Number(day) }); }}>
    <Input label={t('Last day to pay, from 1 to 28', 'آخر يوم للسداد، من 1 إلى 28')} type="number" required min={1} max={28} value={day} onChange={(e) => setDay(e.target.value)} hint={t('It counts from the next bills.', 'يُطبق على الفواتير القادمة.')} /><Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} /></form></Dialog>;
}

function Question({ q, onClose }: { q: HelpQuestion | null; onClose: () => void }) {
  const { t } = useLook();
  const save = useSave(onClose), [v, setV] = useState({ question_en: q?.question_en ?? '', question_ar: q?.question_ar ?? '', answer_en: q?.answer_en ?? '', answer_ar: q?.answer_ar ?? '' });
  return (
    <Dialog title={q ? t('Edit the question', 'تعديل السؤال') : t('Add a question', 'إضافة سؤال')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ change: 'question', id: q?.id ?? null, ...v }); }}>
      <Input label={t('Question in English', 'السؤال بالإنجليزية')} dir="ltr" required minLength={3} maxLength={200} value={v.question_en} onChange={(e) => setV({ ...v, question_en: e.target.value })} /><Area label={t('Answer in English', 'الإجابة بالإنجليزية')} dir="ltr" required minLength={3} maxLength={1500} value={v.answer_en} onChange={(e) => setV({ ...v, answer_en: e.target.value })} />
      <Input label="السؤال بالعربية" dir="rtl" required minLength={3} maxLength={200} value={v.question_ar} onChange={(e) => setV({ ...v, question_ar: e.target.value })} /><Area label="الإجابة بالعربية" dir="rtl" required minLength={3} maxLength={1500} value={v.answer_ar} onChange={(e) => setV({ ...v, answer_ar: e.target.value })} />
      <Failure error={save.error} /><Foot busy={save.isPending} onClose={onClose} onRemove={q ? () => save.mutate({ change: 'remove', what: 'question', id: q.id }) : undefined} />
    </form></Dialog>
  );
}
