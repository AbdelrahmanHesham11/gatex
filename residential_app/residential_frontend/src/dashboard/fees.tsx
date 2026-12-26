import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { addMonths, useFormat } from '../lib/format';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { FeeDetail, FeeMonth, FeeState } from '../lib/types';
import { Button, Dialog, Empty, Failure, Header, Input, Loaded, Tabs, Tag } from '../ui/kit';

const useStateTag = () => { const { t } = useLook(); return (s: FeeState) => ({ unpaid: ['bad', t('Unpaid', 'غير مدفوع')], part_paid: ['warn', t('Part paid', 'مدفوع جزئيًا')], paid: ['good', t('Paid', 'مدفوع')] } as const)[s]; };
const isMoney = (v: string) => /^\d{1,9}(\.\d{1,2})?$/.test(v) && Number(v) > 0;

export function Fees() {
  const { t } = useLook();
  const f = useFormat(), me = useMe(), manage = canManage(me, 'fees'), state = useStateTag();
  const now = me.compound.today.slice(0, 7);
  const [month, setMonth] = useState(now), [filter, setFilter] = useState<'all' | FeeState>('all'), [q, setQ] = useState(useSearchParams()[0].get('q') ?? ''), late = useDeferredValue(q.trim());
  const [open, setOpen] = useState<number | null>(null), [prices, setPrices] = useState(false);
  const query = useInfiniteQuery({
    queryKey: ['fees', month, filter, late], initialPageParam: '', placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => api<FeeMonth>('GET', `/fees?month=${month}&state=${filter}&q=${encodeURIComponent(late)}${pageParam}`),
    getNextPageParam: (last) => (last.fees.length === 50 ? `&after=${last.fees.at(-1)!.id}` : undefined),
  });
  return (
    <>
      <Header title={t('Fees and payments', 'الرسوم والمدفوعات')} about={t('Bills are made on the first day of every month', 'تصدر الفواتير في أول يوم من كل شهر')}>
        {query.data && <Button icon="edit" onClick={() => setPrices(true)}>{t('Monthly fees', 'الرسوم الشهرية')}</Button>}
      </Header>
      <div className="row"><Button icon="back" aria-label={t('Month before', 'الشهر السابق')} onClick={() => setMonth(addMonths(month, -1))} /><strong style={{ minWidth: 140, textAlign: 'center' }}>{f.month(`${month}-01`)}</strong><Button icon="next" aria-label={t('Next month', 'الشهر التالي')} disabled={month >= now} onClick={() => setMonth(addMonths(month, 1))} /></div>
      <Loaded query={query}>{({ pages }) => {
        const { totals, types } = pages[0], fees = pages.flatMap((p) => p.fees);
        return (
          <>
            <section className="tiles">
              <div className="card tile"><span className="muted">{t('Billed', 'إجمالي الفواتير')}</span><b className="num">{f.money(totals.billed)}</b><span className="muted small">{t(`${totals.bills} apartments`, `${totals.bills} شقة`)}</span></div>
              <div className="card tile"><span className="muted">{t('Paid', 'المدفوع')}</span><b className="num">{f.money(totals.paid)}</b><span className="muted small">{t(`${totals.paid_bills} apartments paid all`, `${totals.paid_bills} شقة سددت بالكامل`)}</span></div>
              <div className="card tile"><span className="muted">{t('Still to pay', 'المتبقي')}</span><b className="num">{f.money(totals.remaining)}</b><span className="muted small">{t(`${totals.bills - totals.paid_bills} apartments`, `${totals.bills - totals.paid_bills} شقة`)}</span></div>
            </section>
            <div className="card">
              <div className="row between wrap pad">
                <Tabs value={filter} onChange={setFilter} options={[{ value: 'all', label: t('All', 'الكل') }, ...(['unpaid', 'part_paid', 'paid'] as const).map((s) => ({ value: s, label: state(s)[1] }))]} />
                <input className="input" style={{ width: 220 }} type="search" aria-label={t('Find an apartment', 'ابحث عن شقة')} placeholder={t('Apartment number', 'رقم الشقة')} maxLength={40} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              {!fees.length ? <Empty icon="money">{totals.bills ? t('No apartment matches', 'لا توجد شقة مطابقة') : t('No bills this month. Set the monthly fees, and they are made on the first of the month.', 'لا توجد فواتير هذا الشهر. حدد الرسوم الشهرية لتصدر في أول الشهر.')}</Empty> : (
                <div className="scroll"><table>
                  <thead><tr><th>{t('Apartment', 'الشقة')}</th><th>{t('Owner', 'المالك')}</th><th>{t('Fee', 'الرسوم')}</th><th>{t('Left', 'المتبقي')}</th><th>{t('Pay by', 'آخر موعد')}</th><th /><th /></tr></thead>
                  <tbody>{fees.map((x) => { const [tone, label] = state(x.state); return (
                    <tr key={x.id}><td className="strong">{x.unit}</td><td>{x.owner ?? x.owner_name ?? '—'}</td><td className="num">{f.money(x.amount)}</td><td className="num">{f.money(x.remaining)}</td><td>{f.day(x.due_on)}</td><td><Tag tone={tone}>{label}</Tag></td>
                      <td style={{ textAlign: 'end' }}><Button onClick={() => setOpen(x.id)}>{manage && x.state !== 'paid' ? t('Record payment', 'تسجيل دفعة') : t('Open', 'فتح')}</Button></td></tr>); })}</tbody>
                </table></div>)}
              {query.hasNextPage && <div className="empty"><Button busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t('Show more', 'عرض المزيد')}</Button></div>}
            </div>
            {prices && <Prices types={types} manage={manage} onClose={() => setPrices(false)} />}
          </>);
      }}</Loaded>
      {open && <Bill key={open} id={open} manage={manage} onOpen={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function Bill({ id, manage, onOpen, onClose }: { id: number; manage: boolean; onOpen: (id: number) => void; onClose: () => void }) {
  const { t } = useLook();
  const f = useFormat(), state = useStateTag(), query = useGet<FeeDetail>(`/fees/${id}`);
  const [amount, setAmount] = useState<string | null>(null), [undoing, setUndoing] = useState<number | null>(null);
  const pay = useAction((v: string) => api<{ receipt_no: number }>('POST', `/fees/${id}/payments`, { amount: v }), t('Payment recorded. The owner sees it in the app.', 'تم تسجيل الدفعة وتظهر للمالك في التطبيق.'), () => setAmount(null));
  const undo = useAction((p: number) => api('POST', `/payments/${p}/undo`), t('Payment returned', 'تم إرجاع الدفعة'), () => setUndoing(null));
  return (
    <Dialog title={query.data ? `${query.data.unit} · ${f.month(query.data.month)}` : t('Bill', 'الفاتورة')} onClose={onClose}>
      <Loaded query={query}>{(b) => {
        const value = amount ?? String(Number(b.remaining)), [tone, label] = state(b.state), left = Number(b.remaining) > 0;
        return (
          <>
            <div className="row between"><div><b className="num" style={{ fontSize: 24 }}>{f.money(b.remaining)}</b> <span className="muted">{t(`left of ${f.money(b.amount)}`, `متبقي من ${f.money(b.amount)}`)}</span></div><Tag tone={tone}>{label}</Tag></div>
            {left && manage && (
              <form className="stack" onSubmit={(e) => { e.preventDefault(); if (isMoney(value)) pay.mutate(value); }}>
                <Input label={t('Money received at the office', 'المبلغ المستلم في المكتب')} dir="ltr" inputMode="decimal" value={value} bad={!!amount && !isMoney(value)} onChange={(e) => setAmount(e.target.value.trim())} />
                <Failure error={pay.error} />
                <div><Button look="primary" type="submit" disabled={!isMoney(value)} busy={pay.isPending}>{t('Record payment', 'تسجيل الدفعة')}</Button></div>
              </form>)}
            <div className="stack"><h2>{t('Payments', 'المدفوعات')}</h2>
              {!b.payments.length && <p className="muted">{t('No payments yet', 'لا توجد مدفوعات بعد')}</p>}
              {b.payments.map((p) => (
                <div key={p.id} className="row between wrap"><span><span className="strong num">{f.money(p.amount)}</span> <span className="muted small">{t('Receipt', 'إيصال')} {p.receipt_no} · {f.when(p.paid_at)}{p.by && ` · ${p.by}`}</span></span>
                  {p.status === 'refunded' ? <Tag>{t('Returned', 'مُرجعة')}</Tag> : manage && p.method === 'office' && (undoing === p.id
                    ? <span className="row"><Button look="danger" busy={undo.isPending} onClick={() => undo.mutate(p.id)}>{t('Yes, return it', 'نعم، إرجاع')}</Button><Button look="plain" onClick={() => setUndoing(null)}>{t('Keep', 'إبقاء')}</Button></span>
                    : <Button look="plain" onClick={() => setUndoing(p.id)}>{t('Undo', 'تراجع')}</Button>)}</div>))}
              <Failure error={undo.error} /></div>
            {!!b.others.length && <div className="stack"><h2>{t('Other unpaid months', 'أشهر أخرى غير مدفوعة')}</h2><div className="chips">{b.others.map((o) => <button key={o.id} type="button" className="chip" onClick={() => onOpen(o.id)}>{f.month(o.month)} · {f.money(o.remaining)}</button>)}</div></div>}
          </>);
      }}</Loaded>
    </Dialog>
  );
}

function Prices({ types, manage, onClose }: { types: FeeMonth['types']; manage: boolean; onClose: () => void }) {
  const { t } = useLook();
  const f = useFormat();
  const [values, setValues] = useState<Record<number, string>>(() => Object.fromEntries(types.map((x) => [x.id, x.monthly_fee ? String(Number(x.monthly_fee)) : ''])));
  const changed = types.filter((x) => values[x.id] !== (x.monthly_fee ? String(Number(x.monthly_fee)) : ''));
  const save = useAction(async () => { for (const x of changed) await api('PATCH', `/unit-types/${x.id}`, { monthly_fee: values[x.id] || null }); }, t('Fees saved', 'تم حفظ الرسوم'), onClose);
  return (
    <Dialog title={t('Monthly fees', 'الرسوم الشهرية')} onClose={onClose}>
      <p className="muted">{t('One fee for every apartment of a type. It counts from the next bills; bills already made stay the same.', 'رسوم واحدة لكل الشقق من نفس النوع. تُطبق على الفواتير القادمة، ولا تتغير الفواتير الصادرة.')}</p>
      {types.map((x) => manage ? <Input key={x.id} label={x.name} dir="ltr" inputMode="decimal" placeholder={t('No fee', 'بدون رسوم')} value={values[x.id]} bad={!!values[x.id] && !isMoney(values[x.id])} onChange={(e) => setValues({ ...values, [x.id]: e.target.value.trim() })} />
        : <div key={x.id} className="row between"><span>{x.name}</span><span className="num">{x.monthly_fee ? f.money(x.monthly_fee) : t('No fee', 'بدون رسوم')}</span></div>)}
      <Failure error={save.error} />
      {manage && <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" disabled={!changed.length || changed.some((x) => values[x.id] && !isMoney(values[x.id]))} busy={save.isPending} onClick={() => save.mutate()}>{t('Save', 'حفظ')}</Button></div>}
    </Dialog>
  );
}
