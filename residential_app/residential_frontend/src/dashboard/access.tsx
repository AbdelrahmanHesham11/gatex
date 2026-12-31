import { useDeferredValue, useState } from 'react';
import { useAddress } from '../lib/address';
import { api, fileUrl } from '../lib/api';
import { useFormat } from '../lib/format';
import { documentName, eventName, roleName, unitStatusTag } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { AccessRequest, AccessRow, DocumentKind, Transfer, Unit } from '../lib/types';
import { Icon } from '../ui/icon';
import { Avatar, Button, Card, Chips, Dialog, Fact, Failure, FileLink, Header, History, Input, Loaded, Phone, Select, Tag } from '../ui/kit';
import { Decide, Queue, StatusTag, Story, type Answer } from './queue';

export function Access() {
  const { t } = useLook();
  const at = useAddress(), kind = at.pick('kind', ['access', 'transfers']);
  const about = t('People who asked to be linked to an apartment, and owners who are selling', 'من طلبوا ربطهم بشقة، والملاك الذين يبيعون'), title = t('Apartment requests', 'طلبات الشقق');
  const tools = <Chips label={t('Kind of request', 'نوع الطلب')} picked={[kind]} onPick={(v) => at.set({ kind: v === 'access' ? null : v, tab: null, q: null })} options={[{ value: 'access', label: t('Join an apartment', 'الانضمام إلى شقة') }, { value: 'transfers', label: t('Sales', 'البيع') }]} />;
  return kind === 'access'
    ? <Queue<AccessRow> key="a" path="access-requests" title={title} about={about} tools={tools} documents search={t('Name, apartment or mobile', 'الاسم أو الشقة أو الموبايل')} cols="1.3fr .8fr .9fr 1.2fr" head={[t('Person', 'الشخص'), t('Apartment', 'الشقة'), t('Role', 'الصفة'), t('Document', 'المستند')]}
      row={(r) => ({ name: r.full_name, about: r.mobile && <bdi className="ltr">{r.mobile}</bdi>, cells: [r.unit_number, roleName(r.role, t),
        r.status === 'document_needed' && r.needed_document ? <span className="muted">{t('Waiting for: ', 'في انتظار: ')}{documentName(r.needed_document, t)}</span> : r.documents.length ? documentName(r.documents.find((d) => d.endsWith('contract')) ?? r.documents[0], t) + (r.documents.length > 1 ? ` +${r.documents.length - 1}` : '') : <span className="muted">{t('None', 'لا يوجد')}</span>] })}
      detail={(r, back) => <Request key={r.id} id={r.id} back={back} />} />
    : <Queue<Transfer> key="t" path="transfers" title={title} about={about} tools={tools} search={t('Buyer, apartment or mobile', 'المشتري أو الشقة أو الموبايل')} cols="1.3fr .8fr 1fr 1.2fr" head={[t('Buyer', 'المشتري'), t('Apartment', 'الشقة'), t('Owners', 'الملاك'), t('Unpaid fees', 'رسوم غير مسددة')]}
      row={(r) => ({ name: r.buyer_name, about: <bdi className="ltr">{r.buyer_mobile}</bdi>, cells: [r.unit, <Owners r={r} />, <Unpaid r={r} />] })} detail={(r, back) => <Sale key={r.id} r={r} back={back} />} />;
}
interface Back { label: string; onClick: () => void }
function Owners({ r }: { r: Transfer }) {
  const { t } = useLook();
  const yes = r.owners?.filter((o) => o.accepted).length ?? 0, all = r.owners?.length ?? 0;
  return <>{r.status !== 'waiting' ? '—' : yes === all ? t('All accepted', 'وافق الجميع') : t(`${yes} of ${all} accepted`, `وافق ${yes} من ${all}`)}</>;
}
function Unpaid({ r }: { r: Transfer }) {
  const { t } = useLook();
  const f = useFormat();
  return r.status !== 'waiting' ? '—' : Number(r.unpaid) > 0 ? <span className="bad-text">{f.money(r.unpaid)}</span> : t('Nothing', 'لا شيء');
}

function Request({ id, back }: { id: number; back: Back }) {
  const query = useGet<AccessRequest>(`/access-requests/${id}`);
  return <Loaded query={query}>{(r) => <RequestBody r={r} back={back} />}</Loaded>;
}
function RequestBody({ r, back }: { r: AccessRequest; back: Back }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'access_requests');
  const [unit, setUnit] = useState<Unit | null>(r.unit);
  const decide = useAction((a: Answer) => api('POST', `/access-requests/${r.id}/decide`, a.approve ? { ...a, unit_id: unit!.id } : a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  const ask = useAction((v: { document: DocumentKind; note?: string }) => api('POST', `/access-requests/${r.id}/ask-document`, v), t('Asked. The resident was told.', 'تم الطلب وإبلاغ الساكن.'));
  const open = r.status === 'waiting' || r.status === 'document_needed', same = unit?.id === r.unit?.id;
  return (
    <>
      <Header back={back} title={r.full_name} before={<Avatar name={r.full_name} size="big" />} tag={<StatusTag r={r} />} about={`${r.unit_number} · ${roleName(r.role, t)}`} />
      <div className="cols">
        <div>
          <Card title={t('Applicant', 'مقدم الطلب')}>
            <dl className="facts">
              <Fact name={t('Name', 'الاسم')}>{r.full_name}</Fact>
              <Fact name={t('Mobile', 'الموبايل')}>{r.mobile && <><Phone number={r.mobile} />{!r.mobile_proven && <> <Tag tone="warn">{t('Not confirmed by code', 'لم يُؤكد برمز')}</Tag></>}</>}</Fact>
              <Fact name={t('Apartment they typed', 'الشقة كما كتبها')}>{r.unit_number}</Fact><Fact name={t('Role', 'الصفة')}>{roleName(r.role, t)}</Fact>
              <Fact name={t('Rental ends', 'نهاية الإيجار')}>{r.rental_ends_on && f.fullDay(r.rental_ends_on)}</Fact>
            </dl>
            {!r.mobile_proven && open && <p className="note warn">{t('This person never confirmed the number by code. Check it against the contract before you approve.', 'لم يؤكد هذا الشخص رقمه برمز. راجعه مع العقد قبل القبول.')}</p>}
          </Card>
          <Card title={t('Documents', 'المستندات')}>
            {r.documents.length ? r.documents.map((d) => <Paper key={d.file_id} id={d.file_id} name={documentName(d.kind, t)} type={d.content_type} />) : <p className="muted">{t('No documents sent', 'لم تُرسل مستندات')}</p>}
            {r.status === 'document_needed' && r.needed_document && <p className="note warn">{t(`Waiting for: ${documentName(r.needed_document, t)}`, `في انتظار: ${documentName(r.needed_document, t)}`)}</p>}
          </Card>
          {open && <Card title={t('This apartment now', 'الشقة الآن')} action={unit && manage && <Button look="plain" onClick={() => setUnit(null)}>{t('Change', 'تغيير')}</Button>}>
            <UnitPicker unit={unit} typed={r.unit_number} onPick={setUnit} />
            {unit && same && <dl className="facts" style={{ borderTop: '1px solid var(--line)', marginTop: -10 }}><Fact name={t('Who has access now', 'من لديه صلاحية الآن')}>{r.people.length ? r.people.map((p) => `${p.full_name} (${roleName(p.role, t)})`).join(t(', ', '، ')) : t('Nobody', 'لا أحد')}</Fact></dl>}
          </Card>}
        </div>
        <div>
          {open && <Decide flow="access" allowed={manage} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} blocked={unit ? undefined : t('Choose the apartment first.', 'اختر الشقة أولًا.')} approveLabel={unit ? t(`Approve for ${unit.number}`, `قبول للشقة ${unit.number}`) : undefined}
            about={t('After you approve, this person can open the gate, invite guests and see this apartment in the app.', 'بعد القبول يستطيع هذا الشخص فتح البوابة ودعوة الزوار ورؤية الشقة في التطبيق.')}
            onAsk={r.status === 'waiting' ? { send: ask.mutate, busy: ask.isPending, error: ask.error } : undefined} />}
          <Card title={t('History', 'السجل')}><History items={[
            ...r.history.map((h) => ({ title: eventName(h.event, t), about: [`${f.when(h.created_at)}${h.by ? ` · ${h.by}` : ''}`, h.note].filter(Boolean).join('\n') })),
            ...(open ? [{ title: r.status === 'waiting' ? t('Waiting for a decision', 'في انتظار القرار') : t('Waiting for the resident', 'في انتظار الساكن'), wait: true }] : [])]} /></Card>
        </div>
      </div>
    </>
  );
}
/** Opening a paper is written in the activity log, so it isn't opened before somebody asks for it. */
function Paper({ id, name, type }: { id: number; name: string; type: string }) {
  const { t } = useLook();
  const [shown, setShown] = useState(false);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="document" style={shown ? undefined : { minHeight: 132 }}>{shown ? <img src={fileUrl(id)} alt={name} /> : <><Icon name="file" size={30} />{type.startsWith('image/') ? <Button onClick={() => setShown(true)}>{t('Show it here', 'عرض هنا')}</Button> : <span className="small">PDF</span>}</>}</div>
      <div><FileLink id={id}>{name}</FileLink></div>
    </div>
  );
}

/** The apartment this person gets. Found by the number they typed; somebody can choose another one. */
function UnitPicker({ unit, typed, onPick }: { unit: Unit | null; typed: string; onPick: (u: Unit | null) => void }) {
  const { t } = useLook();
  const me = useMe();
  const [q, setQ] = useState(typed), [adding, setAdding] = useState(false), late = useDeferredValue(q.trim());
  const found = useGet<{ units: Unit[] }>(`/units?q=${encodeURIComponent(late)}`, !unit && !!late);
  if (unit) return (
    <dl className="facts">
      <Fact name={t('Apartment', 'الشقة')}>{unit.number}</Fact><Fact name={t('Area', 'المنطقة')}>{unit.area} · {unit.type}</Fact><Fact name={t('Status', 'الحالة')}>{unitStatusTag(unit.status, t)[1]}</Fact>
      <Fact name={t('Owner in our records', 'المالك في سجلاتنا')}>{unit.owner_name && <>{unit.owner_name}{unit.owner_mobile && <> · <Phone number={unit.owner_mobile} /></>}</>}</Fact>
    </dl>);
  return (
    <>
      <Input label={t('Find the apartment', 'ابحث عن الشقة')} maxLength={40} value={q} onChange={(e) => setQ(e.target.value)} />
      <Chips options={(found.data?.units ?? []).map((u) => ({ value: u.id, label: `${u.number} · ${u.area}` }))} picked={[]} onPick={(id) => onPick(found.data!.units.find((u) => u.id === id)!)} />
      {found.data && !found.data.units.length && <p className="muted">{t('No apartment with this number.', 'لا توجد شقة بهذا الرقم.')}</p>}
      {canManage(me, 'units') && <div><Button icon="plus" onClick={() => setAdding(true)}>{t('Add an apartment', 'إضافة شقة')}</Button></div>}
      {adding && <AddUnit number={q.trim()} onClose={() => setAdding(false)} onAdded={(number) => { setAdding(false); setQ(number); }} />}
    </>
  );
}
export function AddUnit({ number: start, onClose, onAdded }: { number: string; onClose: () => void; onAdded: (number: string) => void }) {
  const { t } = useLook();
  const me = useMe();
  const [number, setNumber] = useState(start), [area, setArea] = useState(me.areas[0]?.id), [type, setType] = useState(me.unit_types[0]?.id);
  const add = useAction(() => api('POST', '/units', { number: number.trim(), area_id: area, unit_type_id: type }), t('Apartment added', 'تمت إضافة الشقة'), () => onAdded(number.trim()));
  return (
    <Dialog title={t('Add an apartment', 'إضافة شقة')} look="drawer" onClose={onClose}>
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
function Sale({ r, back }: { r: Transfer; back: Back }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe();
  const decide = useAction((a: Answer) => api('POST', `/transfers/${r.id}/decide`, a), t('Saved. The owners were told.', 'تم الحفظ وإبلاغ الملاك.'));
  const pending = r.owners?.filter((o) => !o.accepted) ?? [], unpaid = Number(r.unpaid) > 0;
  return (
    <>
      <Header back={back} title={t(`Sale of ${r.unit}`, `بيع ${r.unit}`)} tag={<StatusTag r={r} />} about={t(`To ${r.buyer_name}`, `إلى ${r.buyer_name}`)} />
      <div className="cols">
        <div>
          <Card title={t('Buyer', 'المشتري')}><dl className="facts"><Fact name={t('Name', 'الاسم')}>{r.buyer_name}</Fact><Fact name={t('Mobile', 'الموبايل')}><Phone number={r.buyer_mobile} /></Fact><Fact name={t('Email', 'البريد')}>{r.buyer_email && <span className="ltr">{r.buyer_email}</span>}</Fact></dl></Card>
          <Card title={t('Documents', 'المستندات')}><div className="row wrap">{r.contract_file_id && <FileLink id={r.contract_file_id}>{t('Contract', 'العقد')}</FileLink>}{r.buyer_id_file_id && <FileLink id={r.buyer_id_file_id}>{t("Buyer's ID card", 'بطاقة المشتري')}</FileLink>}{!r.contract_file_id && !r.buyer_id_file_id && <p className="muted">{t('No documents sent', 'لم تُرسل مستندات')}</p>}</div></Card>
          {!!r.owners?.length && <Card title={t('Owners', 'الملاك')}><dl className="facts">{r.owners.map((o, i) => <Fact key={i} name={o.name}><Tag tone={o.accepted ? 'good' : 'warn'}>{o.accepted ? t('Accepted', 'وافق') : t('No answer yet', 'لم يرد بعد')}</Tag></Fact>)}<Fact name={t('Unpaid fees', 'رسوم غير مسددة')}>{unpaid ? f.money(r.unpaid) : t('Nothing', 'لا شيء')}</Fact></dl></Card>}
        </div>
        <div>
          {r.status === 'waiting' && <Decide flow="transfer" allowed={canManage(me, 'access_requests')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} approveLabel={t('Approve the sale', 'قبول البيع')}
            about={t('Approving moves everyone out of the apartment and lets the buyer in as the new owner.', 'عند القبول يخرج جميع السكان من الشقة ويدخل المشتري كمالك جديد.')}
            blocked={pending.length ? t('All owners must accept in the app first.', 'يجب أن يوافق جميع الملاك في التطبيق أولًا.') : unpaid ? t(`${f.money(r.unpaid)} in fees must be paid first.`, `يجب سداد رسوم ${f.money(r.unpaid)} أولًا.`) : undefined} />}
          <Story r={r} />
        </div>
      </div>
    </>
  );
}
