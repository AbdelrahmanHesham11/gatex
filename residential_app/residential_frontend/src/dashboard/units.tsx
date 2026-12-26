import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { addDays, useFormat } from '../lib/format';
import { relationName, roleName, unitStatusTag } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, canView, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Apartment, ApartmentList, ApartmentRow, Resident } from '../lib/types';
import { Icon } from '../ui/icon';
import { Avatar, Button, Dialog, Empty, Fact, Failure, Header, Input, Loaded, Phone, Select, Tabs, Tag } from '../ui/kit';
import { AddUnit } from './access';

const STATUS = ['all', 'owner_lives', 'rented', 'empty'] as const;

export function Units() {
  const { t } = useLook();
  const me = useMe(), manage = canManage(me, 'units'), a = useAddress();
  const status = a.pick('status', STATUS), area = a.number('area_id'), id = a.number('id'), [adding, setAdding] = useState(false);
  const query = usePages<ApartmentList, ApartmentRow>('/apartments' + queryOf({ status, area_id: area, q: a.late }), (p) => p.apartments, (last) => `&after=${last.id}`);
  const counts = query.data?.pages[0].counts ?? [], total = (k: 'n' | 'people') => counts.reduce((n, c) => n + Number(c[k]), 0);
  return (
    <>
      <Header title={t('Units and residents', 'الوحدات والسكان')} about={query.data ? t(`${total('n')} apartments, ${total('people')} people`, `${total('n')} شقة، ${total('people')} شخص`) : t('Who can use each apartment', 'من يمكنه استخدام كل شقة')}>
        {manage && <><Link className="btn" to="/dashboard/units/import"><Icon name="up" size={16} />{t('Import from Excel', 'استيراد من Excel')}</Link><Button look="primary" icon="plus" onClick={() => setAdding(true)}>{t('Add an apartment', 'إضافة شقة')}</Button></>}
      </Header>
      <div className={`split ${id ? 'open' : ''}`}>
        <div className="card">
          <div className="filters">
            <Tabs value={status} onChange={(v) => a.set({ status: v === 'all' ? null : v, id: null })} options={STATUS.map((s) => ({ value: s, label: s === 'all' ? t('All', 'الكل') : unitStatusTag(s, t)[1], count: s === 'all' ? undefined : Number(counts.find((c) => c.status === s)?.n ?? 0) }))} />
            <AreaFilter value={area} onChange={(v) => a.set({ area_id: v, id: null })} />
            <Find label={t('Number, name or mobile', 'رقم الشقة أو الاسم أو الموبايل')} value={a.q} onChange={(q) => a.set({ q })} />
          </div>
          <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.apartments) }}>{(rows) => (
            <>
              {!rows.length && <Empty icon="building">{a.q || area || status !== 'all' ? t('No apartment matches', 'لا توجد شقة مطابقة') : t('No apartments yet. Add one, or import them all from Excel.', 'لا توجد شقق بعد. أضف شقة أو استوردها كلها من Excel.')}</Empty>}
              {rows.map((u) => { const [tone, label] = unitStatusTag(u.status, t); return (
                <button key={u.id} type="button" className="item" aria-pressed={u.id === id} onClick={() => a.set({ id: u.id }, false)}>
                  <span className="grow"><span className="strong cut">{u.number}</span><span className="muted small cut">{u.area} · {u.name ?? u.owner_name ?? t('Nobody lives here', 'لا يسكنها أحد')}</span></span>
                  {u.people_count > 0 && <span className="muted small row num" style={{ gap: 5 }}><Icon name="people" size={15} />{u.people_count}</span>}<Tag tone={tone}>{label}</Tag>
                </button>); })}
              {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show more', 'عرض المزيد')}</Button></div>}
            </>)}</Loaded>
        </div>
        <div className="card detail">{id ? <div className="pad stack" key={id}><div className="back"><Button icon="back" onClick={() => a.set({ id: null })}>{t('Back to the list', 'العودة إلى القائمة')}</Button></div><Detail id={id} onGone={() => a.set({ id: null })} /></div>
          : <Empty icon="next">{t('Choose an apartment', 'اختر شقة')}</Empty>}</div>
      </div>
      {adding && <AddUnit number="" onClose={() => setAdding(false)} onAdded={(number) => { setAdding(false); a.set({ q: number, status: null, area_id: null }); }} />}
    </>
  );
}

export function AreaFilter({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { t } = useLook();
  const { areas } = useMe();
  return <select className="input" aria-label={t('Area', 'المنطقة')} value={value ?? ''} onChange={(e) => onChange(Number(e.target.value) || null)}><option value="">{t('All areas', 'كل المناطق')}</option>{areas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>;
}
/** Keeps its own text while somebody types, because the address follows a moment later. */
export function Find({ label, value, onChange }: { label: string; value: string; onChange: (q: string) => void }) {
  const box = useRef<HTMLInputElement>(null), [text, setText] = useState(value);
  useEffect(() => { if (document.activeElement !== box.current) setText(value); }, [value]);
  return <input ref={box} className="input" type="search" aria-label={label} placeholder={label} maxLength={60} value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value); }} />;
}

type Change = 'details' | 'add_owner' | 'start_rental' | 'extend_rental' | 'end_rental' | 'remove' | Resident;

function Detail({ id, onGone }: { id: number; onGone: () => void }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'units'), query = useGet<Apartment>(`/apartments/${id}`);
  const [change, setChange] = useState<Change | null>(null);
  return (
    <Loaded query={query}>{(u) => {
      const [tone, label] = unitStatusTag(u.status, t), sides = (['tenant', 'owner'] as const).filter((s) => u.people.some((p) => p.side === s)), ends = u.rental?.contract_ends_on;
      const soon = ends && ends <= addDays(me.compound.today, 30);
      return (
        <>
          <div className="row between"><div><h2 style={{ fontSize: 20 }}>{u.number}</h2><p className="muted small">{u.area} · {u.type}</p></div><Tag tone={tone}>{label}</Tag></div>
          {ends && <p className={`note ${soon ? 'warn' : ''}`}>{ends < me.compound.today ? t(`The rental ended on ${f.fullDay(ends)}, but the tenant still has access.`, `انتهى الإيجار في ${f.fullDay(ends)} ولا يزال المستأجر لديه صلاحية.`) : t(`Rented until ${f.fullDay(ends)}. The owner keeps the app and pays the fees.`, `مؤجرة حتى ${f.fullDay(ends)}. يحتفظ المالك بالتطبيق ويدفع الرسوم.`)}</p>}
          {!sides.length && <p className="muted">{t('No number can sign in to this apartment.', 'لا يوجد رقم يمكنه الدخول إلى هذه الشقة.')}</p>}
          {sides.map((side) => (
            <div key={side}><h2>{side === 'tenant' ? t('Tenant and household', 'المستأجر وأسرته') : t('Owners and household', 'الملاك وأسرهم')}</h2>
              {u.people.filter((p) => p.side === side).map((p) => (
                <div key={p.id} className="line"><Avatar name={p.full_name} photo={p.photo_file_id} />
                  <div className="grow"><div className="strong cut">{p.full_name}</div><div className="muted small">{p.role === 'household' ? relationName(p.relationship, t) : roleName(p.role, t)} · <Phone number={p.contract_mobile} /></div>
                    {!p.joined && <div className="muted small">{t("Hasn't opened the app yet", 'لم يفتح التطبيق بعد')}</div>}</div>
                  {manage && <Button look="plain" icon="close" aria-label={t(`Remove ${p.full_name}`, `إزالة ${p.full_name}`)} onClick={() => setChange(p)} />}</div>))}</div>))}
          {(u.owner_name || u.owner_mobile) && <dl className="facts"><Fact name={t('Owner on paper', 'المالك في الأوراق')}>{u.owner_name}</Fact><Fact name={t('Number', 'الرقم')}>{u.owner_mobile && <Phone number={u.owner_mobile} />}</Fact></dl>}
          <div className="stack"><h2>{t('More about this apartment', 'المزيد عن هذه الشقة')}</h2><div className="row wrap">
            {canView(me, 'guest_passes') && <Link className="btn" to={`/dashboard/passes?q=${encodeURIComponent(u.number)}`}><Icon name="ticket" size={16} />{t('Guest passes', 'تصاريح الزوار')}</Link>}
            {canView(me, 'gate_entries') && <Link className="btn" to={`/dashboard/entries?q=${encodeURIComponent(u.number)}`}><Icon name="gate" size={16} />{t('Gate entries', 'سجل البوابات')}</Link>}
            {canView(me, 'fees') && <Link className="btn" to={`/dashboard/fees?q=${encodeURIComponent(u.number)}`}><Icon name="money" size={16} />{t('Fees', 'الرسوم')}</Link>}
          </div></div>
          {!!u.earlier.length && <div className="stack"><h2>{t('Lived here before', 'سكنوا هنا من قبل')}</h2><ul className="history">{u.earlier.map((x) => <li key={x.id}><span className="strong">{x.names ?? '—'}</span> <span className="muted">{roleName(x.kind, t)}, {f.fullDay(x.started_at)} – {f.fullDay(x.ended_at)}</span></li>)}</ul></div>}
          {manage && <div className="row wrap" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            <Button icon="edit" onClick={() => setChange('details')}>{t('Edit', 'تعديل')}</Button><Button icon="plus" onClick={() => setChange('add_owner')}>{t('Add an owner', 'إضافة مالك')}</Button>
            {u.rental ? <><Button onClick={() => setChange('extend_rental')}>{t('Change the end date', 'تغيير تاريخ الانتهاء')}</Button><Button onClick={() => setChange('end_rental')}>{t('End the rental', 'إنهاء الإيجار')}</Button></> : <Button onClick={() => setChange('start_rental')}>{t('Start a rental', 'بدء إيجار')}</Button>}
            <Button look="danger" onClick={() => setChange('remove')}>{t('Remove apartment', 'إزالة الشقة')}</Button></div>}
          {change && <ChangeDialog u={u} change={change} onClose={() => setChange(null)} onGone={onGone} />}
        </>);
    }}</Loaded>
  );
}

function ChangeDialog({ u, change, onClose, onGone }: { u: Apartment; change: Change; onClose: () => void; onGone: () => void }) {
  const { t } = useLook();
  const me = useMe();
  const [number, setNumber] = useState(u.number), [area, setArea] = useState(u.area_id), [type, setType] = useState(u.unit_type_id);
  const paper = change === 'details', [name, setName] = useState(paper ? u.owner_name ?? '' : ''), [mobile, setMobile] = useState(paper ? u.owner_mobile ?? '' : '+20'), [ends, setEnds] = useState(u.rental?.contract_ends_on ?? addDays(me.compound.today, 365));
  const what = typeof change === 'string' ? change : 'remove_person', person = typeof change === 'string' ? null : change;
  const run = useAction(() => {
    const send = { details: { number: number.trim(), area_id: area, unit_type_id: type, owner_name: name.trim() || null, owner_mobile: mobile || null }, add_owner: { name: name.trim(), mobile }, start_rental: { name: name.trim(), mobile, ends_on: ends }, extend_rental: { ends_on: ends }, end_rental: {}, remove: {}, remove_person: { member_id: person?.id } }[what];
    return api('PATCH', `/apartments/${u.id}`, { change: what, ...send });
  }, t('Saved', 'تم الحفظ'), () => { onClose(); if (what === 'remove') onGone(); });
  const owners = u.people.filter((p) => p.role === 'owner'), takesAll = person && (person.role === 'tenant' || (person.role === 'owner' && owners.length === 1)) && u.people.some((p) => p.side === person.side && p.id !== person.id);
  const words: Record<typeof what, [title: string, button: string, about?: ReactNode]> = {
    details: [t('Edit the apartment', 'تعديل الشقة'), t('Save', 'حفظ')],
    add_owner: [t('Add an owner', 'إضافة مالك'), t('Add', 'إضافة'), t('They can open this apartment in the app with this number. The other owners stay.', 'يمكنه فتح الشقة في التطبيق بهذا الرقم، ويبقى الملاك الآخرون.')],
    start_rental: [t('Start a rental', 'بدء إيجار'), t('Start', 'بدء'), t('The tenant gets their own access. The owner keeps the app and pays the fees.', 'يحصل المستأجر على صلاحية خاصة به، ويحتفظ المالك بالتطبيق ويدفع الرسوم.')],
    extend_rental: [t('When does the rental end?', 'متى ينتهي الإيجار؟'), t('Save', 'حفظ')],
    end_rental: [t('End the rental?', 'إنهاء الإيجار؟'), t('End the rental', 'إنهاء الإيجار'), t('The tenant and their household lose access now. Their guest passes and bookings are cancelled.', 'يفقد المستأجر وأسرته الصلاحية الآن، وتُلغى تصاريح زوارهم وحجوزاتهم.')],
    remove: [t(`Remove ${u.number}?`, `إزالة ${u.number}؟`), t('Remove', 'إزالة'), t('Everyone in it loses access now, and their passes and bookings are cancelled. Its history stays.', 'يفقد كل من فيها الصلاحية الآن، وتُلغى تصاريحهم وحجوزاتهم. يبقى سجلها محفوظًا.')],
    remove_person: [t(`Remove ${person?.full_name}?`, `إزالة ${person?.full_name}؟`), t('Remove', 'إزالة'), takesAll ? t('Everyone in this household loses access with them, and their passes and bookings are cancelled.', 'يفقد جميع أفراد الأسرة الصلاحية معه، وتُلغى تصاريحهم وحجوزاتهم.') : t('They lose access now, and the guest passes they made stop working.', 'يفقد الصلاحية الآن، وتتوقف تصاريح الزوار التي أنشأها.')],
  };
  const [title, button, about] = words[what], danger = what === 'end_rental' || what === 'remove' || what === 'remove_person', asksPerson = what === 'add_owner' || what === 'start_rental';
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        {about && <p className="muted">{about}</p>}
        {paper && <><Input label={t('Apartment number', 'رقم الشقة')} required maxLength={30} value={number} onChange={(e) => setNumber(e.target.value)} /><div className="two">
          <Select label={t('Area', 'المنطقة')} value={area} onChange={(e) => setArea(Number(e.target.value))}>{me.areas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select label={t('Type', 'النوع')} value={type} onChange={(e) => setType(Number(e.target.value))}>{me.unit_types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div></>}
        {(paper || asksPerson) && <>
          <Input label={paper ? t('Owner on paper (optional)', 'المالك في الأوراق (اختياري)') : t('Name, as on the contract', 'الاسم كما في العقد')} required={!paper} minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          <Input label={paper ? t('Their number (optional)', 'رقمه (اختياري)') : t('Mobile number', 'رقم الموبايل')} type="tel" dir="ltr" required={!paper} pattern="\+[1-9]\d{7,14}" title="+201001234567" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/[\s-]/g, ''))}
            hint={paper ? t('Only for your records. It gives nobody access.', 'لسجلاتك فقط ولا يمنح أحدًا صلاحية.') : t('With the country code. They sign in with this number.', 'مع كود الدولة. سيدخل بهذا الرقم.')} /></>}
        {(what === 'start_rental' || what === 'extend_rental') && <Input label={t('The rental ends on', 'ينتهي الإيجار في')} type="date" required min={addDays(me.compound.today, 1)} value={ends} onChange={(e) => setEnds(e.target.value)} />}
        <Failure error={run.error} />
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look={danger ? 'danger' : 'primary'} type="submit" busy={run.isPending}>{button}</Button></div>
      </form>
    </Dialog>
  );
}
