import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { documentName, eventName, roleName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { AccessRequest, AccessRow, DocumentKind, Transfer, Unit } from '../lib/types';
import { Area, Avatar, Button, Chips, Dialog, Fact, Failure, FileLink, Header, Input, Loaded, Phone, Select, Tabs, Tag } from '../ui/kit';
import { Decide, Outcome, Queue, type Answer } from './queue';

export function Access() {
  const { t } = useLook();
  const [search, setSearch] = useSearchParams();
  const kind = search.get('kind') === 'transfers' ? 'transfers' : 'access';
  return (
    <>
      <Header title={t('Apartment requests', 'طلبات الشقق')} about={t('People who ask to join an apartment, and owners who are selling', 'من يطلبون الانضمام إلى شقة، والملاك الذين يبيعون')}>
        <Tabs value={kind} onChange={(v) => setSearch(v === 'access' ? {} : { kind: v })} options={[{ value: 'access', label: t('Join an apartment', 'الانضمام إلى شقة') }, { value: 'transfers', label: t('Sales', 'البيع') }]} />
      </Header>
      {kind === 'access'
        ? <Queue<AccessRow> key="a" path="access-requests" row={(r) => ({ title: r.full_name, about: `${r.unit_number} · ${roleName(r.role, t)}`, before: <Avatar name={r.full_name} /> })} detail={(r) => <Request id={r.id} />} />
        : <Queue<Transfer> key="t" path="transfers" row={(r) => ({ title: `${r.unit} → ${r.buyer_name}`, about: t('Sale', 'بيع') })} detail={(r) => <Sale r={r} />} />}
    </>
  );
}

function Request({ id }: { id: number }) {
  const query = useGet<AccessRequest>(`/access-requests/${id}`);
  return <Loaded query={query}>{(r) => <RequestBody r={r} />}</Loaded>;
}
function RequestBody({ r }: { r: AccessRequest }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'access_requests');
  const [unit, setUnit] = useState<Unit | null>(r.unit), [asking, setAsking] = useState(false);
  const decide = useAction((a: Answer) => api('POST', `/access-requests/${r.id}/decide`, a.approve ? { ...a, unit_id: unit!.id } : a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  const open = r.status === 'waiting' || r.status === 'document_needed';
  return (
    <>
      <div className="row"><Avatar name={r.full_name} /><div className="grow"><h2>{r.full_name}</h2><p className="muted small">{roleName(r.role, t)} · {f.when(r.created_at)}</p></div></div>
      <dl className="facts">
        <Fact name={t('Apartment they typed', 'الشقة كما كتبها')}>{r.unit_number}</Fact>
        <Fact name={t('Number', 'الرقم')}>{r.mobile && <span className="row wrap"><Phone number={r.mobile} />{!r.mobile_proven && <Tag tone="warn">{t('Not confirmed by code', 'لم يُؤكد برمز')}</Tag>}</span>}</Fact>
        <Fact name={t('Rental ends', 'نهاية الإيجار')}>{r.rental_ends_on && f.fullDay(r.rental_ends_on)}</Fact>
      </dl>
      {!r.mobile_proven && open && <p className="note warn">{t('This person never confirmed the number by code. Check it against the contract before you approve.', 'لم يؤكد هذا الشخص رقمه برمز. راجعه مع العقد قبل القبول.')}</p>}
      <div className="stack"><h2>{t('Documents', 'المستندات')}</h2>
        {r.documents.length ? <div className="row wrap">{r.documents.map((d) => <FileLink key={d.file_id} id={d.file_id}>{documentName(d.kind, t)}</FileLink>)}</div> : <p className="muted">{t('No documents sent', 'لم تُرسل مستندات')}</p>}
        {r.status === 'document_needed' && r.needed_document && <p className="note warn">{t(`Waiting for: ${documentName(r.needed_document, t)}`, `في انتظار: ${documentName(r.needed_document, t)}`)}</p>}
        {manage && r.status === 'waiting' && <div><Button icon="file" onClick={() => setAsking(true)}>{t('Ask for a document', 'طلب مستند')}</Button></div>}
      </div>
      {open ? (
        <Decide flow="access" allowed={manage} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} blocked={unit ? undefined : t('Choose the apartment first.', 'اختر الشقة أولًا.')}
          approveLabel={unit ? t(`Approve for ${unit.number}`, `قبول للشقة ${unit.number}`) : undefined}>
          <UnitPicker unit={unit} typed={r.unit_number} onPick={setUnit} />
          {unit?.id === r.unit?.id && !!r.people.length && <p className="note">{t('Already in this apartment', 'موجودون في هذه الشقة')}: {r.people.map((p) => `${p.full_name} (${roleName(p.role, t)})`).join(t(', ', '، '))}</p>}
        </Decide>) : <Outcome r={r} />}
      {!!r.history.length && <div className="stack"><h2>{t('History', 'السجل')}</h2><ul className="history">{r.history.map((h, i) => <li key={i}><span className="strong">{eventName(h.event, t)}</span> <span className="muted">{f.when(h.created_at)}{h.by && ` · ${h.by}`}</span>{h.note && <p className="text">{h.note}</p>}</li>)}</ul></div>}
      {asking && <AskDocument id={r.id} onClose={() => setAsking(false)} />}
    </>
  );
}

function UnitPicker({ unit, typed, onPick }: { unit: Unit | null; typed: string; onPick: (u: Unit | null) => void }) {
  const { t } = useLook();
  const me = useMe();
  const [q, setQ] = useState(typed), [adding, setAdding] = useState(false), late = useDeferredValue(q.trim());
  const found = useGet<{ units: Unit[] }>(`/units?q=${encodeURIComponent(late)}`, !unit && !!late);
  const live = { owner_lives: t('Owner lives there', 'يسكنها المالك'), rented: t('Rented', 'مؤجرة'), empty: t('Empty', 'خالية') };
  if (unit) return (
    <div className="stack"><h2>{t('Apartment', 'الشقة')}</h2>
      <div className="note row between"><span><strong>{unit.number}</strong> · {unit.area} · {unit.type} · {live[unit.status]}{unit.owner_name && <><br />{t('Owner', 'المالك')}: {unit.owner_name} {unit.owner_mobile && <Phone number={unit.owner_mobile} />}</>}</span>
        <Button look="plain" onClick={() => onPick(null)}>{t('Change', 'تغيير')}</Button></div></div>);
  return (
    <div className="stack">
      <Input label={t('Find the apartment', 'ابحث عن الشقة')} maxLength={40} value={q} onChange={(e) => setQ(e.target.value)} />
      <Chips options={(found.data?.units ?? []).map((u) => ({ value: u.id, label: `${u.number} · ${u.area}` }))} picked={[]} onPick={(id) => onPick(found.data!.units.find((u) => u.id === id)!)} />
      {found.data && !found.data.units.length && <p className="muted">{t('No apartment with this number.', 'لا توجد شقة بهذا الرقم.')}</p>}
      {canManage(me, 'units') && <div><Button icon="plus" onClick={() => setAdding(true)}>{t('Add an apartment', 'إضافة شقة')}</Button></div>}
      {adding && <AddUnit number={q.trim()} onClose={() => setAdding(false)} onAdded={(number) => { setAdding(false); setQ(number); }} />}
    </div>
  );
}
export function AddUnit({ number: start, onClose, onAdded }: { number: string; onClose: () => void; onAdded: (number: string) => void }) {
  const { t } = useLook();
  const me = useMe();
  const [number, setNumber] = useState(start), [area, setArea] = useState(me.areas[0]?.id), [type, setType] = useState(me.unit_types[0]?.id);
  const add = useAction(() => api('POST', '/units', { number: number.trim(), area_id: area, unit_type_id: type }), t('Apartment added', 'تمت إضافة الشقة'), () => onAdded(number.trim()));
  return (
    <Dialog title={t('Add an apartment', 'إضافة شقة')} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); add.mutate(); }}>
        <Input label={t('Apartment number', 'رقم الشقة')} required maxLength={30} value={number} onChange={(e) => setNumber(e.target.value)} />
        <div className="two">
          <Select label={t('Area', 'المنطقة')} value={area} onChange={(e) => setArea(Number(e.target.value))}>{me.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          <Select label={t('Type', 'النوع')} value={type} onChange={(e) => setType(Number(e.target.value))}>{me.unit_types.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </div>
        <Failure error={add.error} />
        <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" busy={add.isPending}>{t('Add', 'إضافة')}</Button></div>
      </form>
    </Dialog>
  );
}
function AskDocument({ id, onClose }: { id: number; onClose: () => void }) {
  const { t } = useLook();
  const [document, setDocument] = useState<DocumentKind | ''>(''), [note, setNote] = useState('');
  const ask = useAction(() => api('POST', `/access-requests/${id}/ask-document`, { document, note: note.trim() || undefined }), t('Asked. The resident was told.', 'تم الطلب وإبلاغ الساكن.'), onClose);
  return (
    <Dialog title={t('Ask for a document', 'طلب مستند')} onClose={onClose}>
      <Chips options={(['ownership_contract', 'rental_contract', 'id_card_front', 'id_card_back'] as const).map((d) => ({ value: d, label: documentName(d, t) }))} picked={[document]} onPick={(d) => setDocument(d as DocumentKind)} />
      <Area label={t("What's wrong or missing? (optional)", 'ما الخطأ أو الناقص؟ (اختياري)')} hint={t('The resident sees this in the app', 'يظهر هذا للساكن في التطبيق')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <Failure error={ask.error} />
      <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" disabled={!document} busy={ask.isPending} onClick={() => ask.mutate()}>{t('Send', 'إرسال')}</Button></div>
    </Dialog>
  );
}

function Sale({ r }: { r: Transfer }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe();
  const decide = useAction((a: Answer) => api('POST', `/transfers/${r.id}/decide`, a), t('Saved. The owners were told.', 'تم الحفظ وإبلاغ الملاك.'));
  const pending = r.owners?.filter((o) => !o.accepted) ?? [], unpaid = Number(r.unpaid) > 0;
  return (
    <>
      <div className="stack tight"><h2>{t(`Sale of ${r.unit}`, `بيع ${r.unit}`)}</h2><p className="muted small">{f.when(r.created_at)}</p></div>
      <dl className="facts">
        <Fact name={t('Buyer', 'المشتري')}>{r.buyer_name}</Fact><Fact name={t('Number', 'الرقم')}><Phone number={r.buyer_mobile} /></Fact><Fact name={t('Email', 'البريد')}>{r.buyer_email && <span className="ltr">{r.buyer_email}</span>}</Fact>
      </dl>
      <div className="row wrap">{r.contract_file_id && <FileLink id={r.contract_file_id}>{t('Contract', 'العقد')}</FileLink>}{r.buyer_id_file_id && <FileLink id={r.buyer_id_file_id}>{t("Buyer's ID card", 'بطاقة المشتري')}</FileLink>}</div>
      {!!r.owners?.length && <div className="stack"><h2>{t('Owners', 'الملاك')}</h2>{r.owners.map((o, i) => <div key={i} className="row between"><span>{o.name}</span><Tag tone={o.accepted ? 'good' : 'warn'}>{o.accepted ? t('Accepted', 'وافق') : t('No answer yet', 'لم يرد بعد')}</Tag></div>)}</div>}
      {r.status === 'waiting' ? <>
        <p className="note">{t('Approving moves everyone out of the apartment and lets the buyer in as the new owner.', 'عند القبول يخرج جميع السكان من الشقة ويدخل المشتري كمالك جديد.')}</p>
        <Decide flow="transfer" allowed={canManage(me, 'access_requests')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} approveLabel={t('Approve the sale', 'قبول البيع')}
          blocked={pending.length ? t('All owners must accept in the app first.', 'يجب أن يوافق جميع الملاك في التطبيق أولًا.') : unpaid ? t(`${f.money(r.unpaid)} in fees must be paid first.`, `يجب سداد رسوم ${f.money(r.unpaid)} أولًا.`) : undefined} />
      </> : <Outcome r={r} />}
    </>
  );
}
