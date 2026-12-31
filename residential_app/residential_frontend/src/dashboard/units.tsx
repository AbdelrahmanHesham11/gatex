import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { queryOf, useAddress } from '../lib/address';
import { api } from '../lib/api';
import { addDays, useFormat } from '../lib/format';
import { changeName, passStatusTag, relationName, roleName, statusTag, unitStatusTag } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, canView, useMe } from '../lib/me';
import { useAction, useGet, usePages } from '../lib/query';
import type { Apartment, ApartmentActivity, ApartmentList, ApartmentRow, Change as Field, Resident, Role } from '../lib/types';
import { Icon } from '../ui/icon';
import { Avatar, Button, Card, Chips, Dialog, Empty, Fact, Failure, Find, Header, History, Input, Loaded, Open, Phone, Rows, Select, Tabs, Tag, TwoLines } from '../ui/kit';
import { AddUnit } from './access';
import { JobTag } from './maintenance';
import { Nothing } from './queue';

const STATUS = ['all', 'owner_lives', 'rented', 'empty'] as const;

export function Units() {
  const { t } = useLook();
  const me = useMe(), manage = canManage(me, 'units'), a = useAddress();
  const status = a.pick('status', STATUS), area = a.number('area_id'), id = a.number('id'), [adding, setAdding] = useState(false);
  const query = usePages<ApartmentList, ApartmentRow>('/apartments' + queryOf({ status, area_id: area, q: a.late }), (p) => p.apartments, (last) => `&after=${last.id}`);
  if (id) return <Detail key={id} id={id} onBack={() => a.set({ id: null })} />;
  const counts = query.data?.pages[0].counts ?? [], total = (k: 'n' | 'people') => counts.reduce((n, c) => n + Number(c[k]), 0), soon = addDays(me.compound.today, 30);
  return (
    <>
      <Header title={t('Units and residents', 'الوحدات والسكان')} about={query.data ? t(`${total('n')} apartments, ${total('people')} people`, `${total('n')} شقة، ${total('people')} شخص`) : t('Who can use each apartment', 'من يمكنه استخدام كل شقة')}>
        {manage && <><Link className="btn" to="/dashboard/units/import"><Icon name="up" size={16} />{t('Import from Excel', 'استيراد من Excel')}</Link><Button look="primary" icon="plus" onClick={() => setAdding(true)}>{t('Add an apartment', 'إضافة شقة')}</Button></>}
      </Header>
      <div className="tools">
        <Tabs value={status} onChange={(v) => a.set({ status: v === 'all' ? null : v })} options={STATUS.map((s) => ({ value: s, label: s === 'all' ? t('All', 'الكل') : unitStatusTag(s, t)[1], count: s === 'all' ? total('n') : Number(counts.find((c) => c.status === s)?.n ?? 0) }))} />
        <Find label={t('Number, name or mobile', 'رقم الشقة أو الاسم أو الموبايل')} value={a.q} onChange={(q) => a.set({ q })} />
      </div>
      <AreaFilter value={area} onChange={(v) => a.set({ area_id: v })} />
      <Loaded query={{ ...query, data: query.data?.pages.flatMap((p) => p.apartments) }}>{(rows) => rows.length ? (
        <>
          <Rows cols="110px .8fr 1.5fr 1.1fr 72px 168px" head={[t('Apartment', 'الشقة'), t('Area', 'المنطقة'), t('Who uses it', 'من يستخدمها'), t('Mobile', 'الموبايل'), t('People', 'الأفراد'), t('Status', 'الحالة')]}>{rows.map((u) => {
            const [tone, label] = unitStatusTag(u.status, t), ending = u.rental_ends_on && u.rental_ends_on <= soon, name = u.name ?? u.owner_name;
            return (
              <div key={u.id} className="tr link">
                <span><Open onClick={() => a.set({ id: u.id }, false)}>{u.number}</Open></span><span className="cut">{u.area}</span>
                <span className="row">{name && <Avatar name={name} />}<TwoLines about={u.name ? u.role && roleName(u.role, t) : u.owner_name ? t('Owner on paper', 'المالك في الأوراق') : undefined}>{name ?? <span className="muted">{t('Nobody', 'لا أحد')}</span>}</TwoLines></span>
                <span className="muted">{u.mobile ? <span className="ltr">{u.mobile}</span> : <span className="hide">—</span>}</span><span className="num row hide" style={{ gap: 6 }}><Icon name="people" size={15} />{u.people_count}</span>
                <span>{ending ? <Tag tone="warn">{u.rental_ends_on! < me.compound.today ? t('Rental ended', 'انتهى الإيجار') : t('Rental ends soon', 'ينتهي الإيجار قريبًا')}</Tag> : <Tag tone={tone}>{label}</Tag>}</span>
              </div>);
          })}</Rows>
          <div className="row between"><span className="muted small">{t(`Showing ${rows.length}`, `معروض ${rows.length}`)}</span>{query.hasNextPage && <Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show more', 'عرض المزيد')}</Button>}</div>
        </>) : <div className="card"><Nothing searched={!!a.q || !!area || status !== 'all'} text={t('No apartments yet. Add one, or import them all from Excel.', 'لا توجد شقق بعد. أضف شقة أو استوردها كلها من Excel.')} /></div>}</Loaded>
      {adding && <AddUnit number="" onClose={() => setAdding(false)} onAdded={(number) => { setAdding(false); a.set({ q: number, status: null, area_id: null }); }} />}
    </>
  );
}

export function AreaFilter({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { t } = useLook();
  const { areas } = useMe();
  return areas.length > 1 ? <Chips label={t('Area', 'المنطقة')} picked={[value ?? 0]} onPick={(v) => onChange(v || null)} options={[{ value: 0, label: t('All areas', 'كل المناطق') }, ...areas.map((x) => ({ value: x.id, label: x.name }))]} /> : null;
}

type Change = 'details' | 'add_owner' | 'start_rental' | 'extend_rental' | 'end_rental' | 'remove' | Resident;

function Detail({ id, onBack }: { id: number; onBack: () => void }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'units'), query = useGet<Apartment>(`/apartments/${id}`);
  const [change, setChange] = useState<Change | null>(null);
  return (
    <Loaded query={query}>{(u) => {
      const [tone, label] = unitStatusTag(u.status, t), sides = (['tenant', 'owner'] as const).filter((s) => u.people.some((p) => p.side === s)), ends = u.rental?.contract_ends_on;
      const soon = ends && ends <= addDays(me.compound.today, 30);
      return (
        <>
          <Header back={{ label: t('Units and residents', 'الوحدات والسكان'), onClick: onBack }} title={u.number} before={<span className="avatar big" aria-hidden><Icon name="building" size={22} /></span>} tag={<Tag tone={tone}>{label}</Tag>} about={`${u.area} · ${u.type}`} />
          <div className="cols">
            <div>
              <Card title={t('Who lives here', 'من يسكن هنا')}>
                {!sides.length && <p className="muted">{t('No number can sign in to this apartment.', 'لا يوجد رقم يمكنه الدخول إلى هذه الشقة.')}</p>}
                {sides.map((side) => (
                  <div key={side}>{sides.length > 1 && <p className="muted small">{side === 'tenant' ? t('Tenant and household', 'المستأجر وأسرته') : t('Owners and household', 'الملاك وأسرهم')}</p>}
                    {u.people.filter((p) => p.side === side).map((p) => (
                      <div key={p.id} className="line"><Avatar name={p.full_name} photo={p.photo_file_id} />
                        <div className="grow"><div className="strong cut">{p.full_name}</div><div className="muted small">{p.role === 'household' ? relationName(p.relationship, t) : roleName(p.role, t)} · <Phone number={p.contract_mobile} /></div></div>
                        {!p.joined && <Tag>{t("Hasn't opened the app yet", 'لم يفتح التطبيق بعد')}</Tag>}
                        {manage && <Button look="plain" icon="close" aria-label={t(`Remove ${p.full_name}`, `إزالة ${p.full_name}`)} onClick={() => setChange(p)} />}</div>))}</div>))}
              </Card>
              <Everything id={id} number={u.number} />
              {!!u.earlier.length && <Card title={t('Lived here before', 'سكنوا هنا من قبل')}><History items={u.earlier.map((x) => ({ title: x.names ?? '—', about: `${roleName(x.kind, t)}, ${f.fullDay(x.started_at)} – ${f.fullDay(x.ended_at)}` }))} /></Card>}
            </div>
            <div>
              {manage && <Card title={t('Actions', 'الإجراءات')}>
                {u.rental ? <><Button look="primary" big onClick={() => setChange('end_rental')}>{t('End the rental', 'إنهاء الإيجار')}</Button><Button big onClick={() => setChange('extend_rental')}>{t('Change the end date', 'تغيير تاريخ الانتهاء')}</Button></> : <Button look="primary" big onClick={() => setChange('start_rental')}>{t('Start a rental', 'بدء إيجار')}</Button>}
                <Button big onClick={() => setChange('add_owner')}>{t('Add an owner', 'إضافة مالك')}</Button><Button look="danger" big onClick={() => setChange('remove')}>{t('Remove apartment', 'إزالة الشقة')}</Button>
              </Card>}
              <Card title={t('Details', 'التفاصيل')} action={manage && <Button look="plain" icon="edit" onClick={() => setChange('details')}>{t('Edit', 'تعديل')}</Button>}>
                <dl className="facts">
                  <Fact name={t('Area', 'المنطقة')}>{u.area}</Fact><Fact name={t('Type', 'النوع')}>{u.type}</Fact><Fact name={t('People', 'الأفراد')}>{u.people_count}</Fact><Fact name={t('Guest passes a day', 'تصاريح الزوار في اليوم')}>{u.daily_pass_limit}</Fact>
                  <Fact name={t('Owner on paper', 'المالك في الأوراق')}>{u.owner_name}</Fact><Fact name={t("Owner's number", 'رقم المالك')}>{u.owner_mobile && <Phone number={u.owner_mobile} />}</Fact>
                  <Fact name={t('Rental started', 'بداية الإيجار')}>{u.rental && f.fullDay(u.rental.started_at)}</Fact><Fact name={t('Rental ends', 'نهاية الإيجار')}>{ends && f.fullDay(ends)}</Fact>
                </dl>
                {ends && <p className={`note ${soon ? 'warn' : ''}`}>{ends < me.compound.today ? t(`The rental ended on ${f.fullDay(ends)}, but the tenant still has access.`, `انتهى الإيجار في ${f.fullDay(ends)} ولا يزال المستأجر لديه صلاحية.`) : t('While it is rented, the owner keeps the app and pays the fees.', 'أثناء الإيجار يحتفظ المالك بالتطبيق ويدفع الرسوم.')}</p>}
                {canView(me, 'fees') && <Link className="btn" to={`/dashboard/fees?q=${encodeURIComponent(u.number)}`}><Icon name="money" size={16} />{t('Fees', 'الرسوم')}</Link>}
              </Card>
            </div>
          </div>
          {change && <ChangeDialog u={u} change={change} onClose={() => setChange(null)} onGone={onBack} />}
        </>);
    }}</Loaded>
  );
}

/** The latest of every kind in one place, and the way to the rest of it. */
function Everything({ id, number }: { id: number; number: string }) {
  const { t, lang } = useLook();
  const f = useFormat(), query = useGet<ApartmentActivity>(`/apartments/${id}/activity`), [tab, setTab] = useState('');
  const d = query.data, q = `?q=${encodeURIComponent(number)}`;
  if (d && !Object.keys(d).length) return null;
  const page = { access: 'apartments?', transfer: 'apartments?kind=transfers&', profile: 'profiles?', household: 'household?' };
  const asked = [d?.requests, d?.changes, d?.household].filter((x) => !!x), asks = asked.flatMap((x) => x.rows).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  interface Line { id: string; title: ReactNode; about: string; tag: ReactNode; to: string }
  const all: { key: string; label: string; n: number; lines: Line[]; more: string; moreLabel: string }[] = [];
  if (asked.length) all.push({ key: 'requests', label: t('Requests', 'الطلبات'), n: asked.reduce((n, x) => n + x.n, 0), more: '', moreLabel: '', lines: asks.map((r) => {
    const [tone, label] = statusTag(r.status, t), what = r.kind === 'access' ? `${t('Apartment request', 'طلب شقة')}, ${roleName(r.what as Role, t)}` : r.kind === 'transfer' ? t('Sale', 'بيع') : changeName(r.what as Field, t);
    return { id: r.kind + r.id, title: r.name ?? '—', about: `${what} · ${f.when(r.created_at)}`, tag: <Tag tone={tone}>{label}</Tag>, to: `${page[r.kind]}id=${r.id}` }; }) });
  if (d?.maintenance) all.push({ key: 'maintenance', label: t('Maintenance', 'الصيانة'), n: d.maintenance.n, more: `maintenance${q}`, moreLabel: t('Open maintenance', 'فتح الصيانة'), lines: d.maintenance.rows.map((r) => ({ id: String(r.id), title: r.name, about: f.when(r.created_at), tag: <JobTag j={r} />, to: `maintenance?id=${r.id}` })) });
  if (d?.bookings) all.push({ key: 'bookings', label: t('Bookings', 'الحجوزات'), n: d.bookings.n, more: 'facilities', moreLabel: t('Open facilities', 'فتح المرافق'), lines: d.bookings.rows.map((r) => ({ id: String(r.id), title: lang === 'ar' ? r.name_ar : r.name_en, about: `${f.day(r.day)}, ${f.hour(r.start_time)}`, tag: r.status === 'cancelled' ? <Tag>{t('Cancelled', 'ملغى')}</Tag> : <Tag tone="copper">{t('Booked', 'محجوز')}</Tag>, to: `facilities?booking=${r.id}` })) });
  if (d?.passes) all.push({ key: 'passes', label: t('Guest passes', 'تصاريح الزوار'), n: d.passes.n, more: `passes${q}`, moreLabel: t('Open guest passes', 'فتح تصاريح الزوار'), lines: d.passes.rows.map((r) => { const [tone, label] = passStatusTag(r.status, t); return { id: String(r.id), title: r.name, about: f.day(r.day), tag: <Tag tone={tone}>{label}</Tag>, to: `passes?id=${r.id}` }; }) });
  if (d?.entries) all.push({ key: 'entries', label: t('Gate entries', 'سجل البوابات'), n: d.entries.n, more: `entries${q}`, moreLabel: t('Open gate entries', 'فتح سجل البوابات'), lines: d.entries.rows.map((r) => ({ id: String(r.id), title: r.name, about: `${r.gate} · ${f.when(r.created_at)}`, tag: r.accepted ? <Tag tone="good">{t('Entered', 'دخل')}</Tag> : <Tag tone="bad">{t('Refused', 'مرفوض')}</Tag>, to: `entries${q}` })) });
  const open = all.find((x) => x.key === tab) ?? all[0];
  return (
    <section className="card card-list">
      <div className="head stack"><h2>{t('Everything about this apartment', 'كل ما يخص هذه الشقة')}</h2>{open && <Tabs value={open.key} onChange={setTab} options={all.map((x) => ({ value: x.key, label: x.label, count: x.n }))} />}</div>
      <Loaded query={query}>{() => <>
        {open.lines.map((l) => <Link key={l.id} className="item" to={`/dashboard/${l.to}`}><TwoLines about={l.about}><bdi className="strong">{l.title}</bdi></TwoLines><span className="grow" />{l.tag}</Link>)}
        {!open.lines.length && <Empty>{t('Nothing here yet', 'لا يوجد شيء هنا بعد')}</Empty>}
        {open.more && <div className="foot"><Link className="btn plain" to={`/dashboard/${open.more}`}>{open.moreLabel}<Icon name="next" size={15} turn /></Link></div>}
      </>}</Loaded>
    </section>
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
    <Dialog title={title} look={danger ? '' : 'drawer'} onClose={onClose}>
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
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look={danger ? 'sure' : 'primary'} type="submit" busy={run.isPending}>{button}</Button></div>
      </form>
    </Dialog>
  );
}
