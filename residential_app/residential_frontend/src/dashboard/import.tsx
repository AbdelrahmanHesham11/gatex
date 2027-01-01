import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, saveFile } from '../lib/api';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction } from '../lib/query';
import { readSheet, toApartments, toMobile, type ImportRow } from '../lib/sheet';
import { Button, Empty, Failure, Header, Tag } from '../ui/kit';

type Problem = 'duplicate_number' | 'bad_mobile' | 'unknown_area' | 'unknown_type' | 'missing_value';
const SHOWN = 50;

/** Choose a file, fix what is wrong right here, add everything at once. Until then nothing is saved. */
export function Import() {
  const { t } = useLook();
  const me = useMe(), go = useNavigate(), input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState(''), [rows, setRows] = useState<ImportRow[]>([]), [problems, setProblems] = useState<Map<number, Problem> | null>(null), [skipped, setSkipped] = useState<Set<number>>(new Set()), [edited, setEdited] = useState(false), [added, setAdded] = useState(0), [wrong, setWrong] = useState<unknown>(null);
  const kept = rows.filter((r) => !skipped.has(r.line));
  const send = useAction(async (v: { save: boolean; rows: ImportRow[]; file: string }) => {
    const r = await api<{ saved: boolean; problems: { row_no: number; error: Problem }[] }>('POST', '/apartments/import', { file_name: v.file.slice(0, 200), save: v.save,
      rows: v.rows.map((x, i) => ({ row_no: i + 1, number: x.number.slice(0, 30), area: x.area.slice(0, 100), type: x.type.slice(0, 100), owner_name: x.owner_name.slice(0, 100), owner_mobile: x.owner_mobile.slice(0, 100) })) });
    setProblems(new Map(r.problems.map((p) => [v.rows[p.row_no - 1].line, p.error]))); setEdited(false);
    if (r.saved) setAdded(v.rows.length);
  });
  const choose = async (f?: File) => {
    if (input.current) input.current.value = '';
    if (!f) return;
    setWrong(null); setProblems(null); setSkipped(new Set()); setRows([]); send.reset();
    try { const found = toApartments(await readSheet(f)); setRows(found); setFile(f.name); send.mutate({ save: false, rows: found, file: f.name }); } catch (e) { setWrong(e); }
  };
  const edit = (line: number, change: Partial<ImportRow>) => { setRows((old) => old.map((r) => (r.line === line ? { ...r, ...change } : r))); setEdited(true); };
  const template = () => saveFile(new Blob([`\uFEFF${t('Apartment,Area,Type,Owner,Mobile number', 'رقم الشقة,المنطقة,النوع,اسم المالك,رقم الموبايل')}\r\n`], { type: 'text/csv' }), 'gatex-apartments.csv');
  const why: Record<Problem, string> = { duplicate_number: t('This number is already used', 'هذا الرقم مستخدم بالفعل'), bad_mobile: t("The mobile number isn't right", 'رقم الموبايل غير صحيح'), unknown_area: t('No area with this name', 'لا توجد منطقة بهذا الاسم'), unknown_type: t('No type with this name', 'لا يوجد نوع بهذا الاسم'), missing_value: t('Something is missing', 'بيانات ناقصة') };
  const wrongRows = problems ? kept.filter((r) => problems.has(r.line)) : [];
  if (!canManage(me, 'units')) return <Empty icon="shield">{t("You don't have permission for this. Ask your manager.", 'ليست لديك صلاحية لهذا. اطلبها من مديرك.')}</Empty>;
  return (
    <>
      <Header back={{ label: t('Units and residents', 'الوحدات والسكان'), onClick: () => go('/dashboard/units') }} title={rows.length ? t('Check the file', 'مراجعة الملف') : t('Import from Excel', 'استيراد من Excel')} about={t('Add many apartments and their owners at once', 'أضف شققًا كثيرة وملاكها دفعة واحدة')} />
      {added ? <section className="card empty"><h2>{t(`${added} apartments added`, `تمت إضافة ${added} شقة`)}</h2><p>{t('Owners with a mobile number can sign in to the app now.', 'يمكن للملاك الذين لهم رقم موبايل الدخول إلى التطبيق الآن.')}</p>
        <div className="row"><Link className="btn primary" to="/dashboard/units">{t('See the apartments', 'عرض الشقق')}</Link><Button onClick={() => { setAdded(0); setRows([]); setProblems(null); }}>{t('Import another file', 'استيراد ملف آخر')}</Button></div></section> : <>
        <section className="card pad stack">
          <h2>{t('Your file', 'ملفك')}</h2>
          <p className="muted">{t('.xlsx or .csv with up to 2,000 apartments. The first row has the titles: Apartment, Area, Type, and if you have them Owner and Mobile number.', 'ملف ‎.xlsx أو ‎.csv حتى 2,000 شقة. الصف الأول للعناوين: رقم الشقة، المنطقة، النوع، وإن وُجد اسم المالك ورقم الموبايل.')}</p>
          <p className="muted small">{t('Areas', 'المناطق')}: {me.areas.map((x) => x.name).join(t(', ', '، ')) || '—'} · {t('Types', 'الأنواع')}: {me.unit_types.map((x) => x.name).join(t(', ', '، ')) || '—'}</p>
          <input ref={input} type="file" accept=".xlsx,.csv,text/csv" hidden onChange={(e) => choose(e.target.files?.[0])} />
          <div className="row wrap"><Button look={rows.length ? undefined : 'primary'} icon="up" onClick={() => input.current?.click()}>{rows.length ? t('Choose another file', 'اختيار ملف آخر') : t('Choose your file', 'اختر الملف')}</Button><Button icon="down" onClick={template}>{t('Download the template', 'تنزيل النموذج')}</Button>{file && !!rows.length && <span className="muted cut"><bdi>{file}</bdi></span>}</div>
          <Failure error={wrong} />
        </section>
        {!!rows.length && <section className="tiles">
          <div className="card tile"><span className="muted">{t('In the file', 'في الملف')}</span><b>{rows.length}</b></div>
          <div className="card tile"><span className="muted">{t('Ready to add', 'جاهزة للإضافة')}</span><b>{problems ? kept.length - wrongRows.length : '…'}</b></div>
          <div className="card tile"><span className="muted">{t('Need a fix', 'تحتاج تصحيحًا')}</span><b>{problems ? wrongRows.length : '…'}</b></div>
        </section>}
        {!!wrongRows.length && <section className="card"><div className="pad"><h2>{t('Fix these rows', 'صحح هذه الصفوف')}</h2><p className="muted small">{t('Your own file stays as it is.', 'لا يتغير ملفك الأصلي.')}</p></div>
          <div className="scroll tight"><table><thead><tr><th>{t('Row', 'الصف')}</th><th>{t('Apartment', 'الشقة')}</th><th>{t('Area', 'المنطقة')}</th><th>{t('Type', 'النوع')}</th><th>{t('Owner', 'المالك')}</th><th>{t('Mobile number', 'رقم الموبايل')}</th><th /></tr></thead>
            <tbody>{wrongRows.slice(0, SHOWN).map((r) => (
              <tr key={r.line}><td className="num">{r.line}<br /><Tag tone="bad">{why[problems!.get(r.line)!]}</Tag></td>
                <td><input className="input" style={{ minWidth: 100 }} aria-label={t('Apartment', 'الشقة')} maxLength={30} value={r.number} onChange={(e) => edit(r.line, { number: e.target.value })} /></td>
                <td><Pick label={t('Area', 'المنطقة')} value={r.area} options={me.areas} onChange={(area) => edit(r.line, { area })} /></td><td><Pick label={t('Type', 'النوع')} value={r.type} options={me.unit_types} onChange={(type) => edit(r.line, { type })} /></td>
                <td><input className="input" style={{ minWidth: 130 }} aria-label={t('Owner', 'المالك')} maxLength={100} value={r.owner_name} onChange={(e) => edit(r.line, { owner_name: e.target.value })} /></td>
                <td><input className="input" style={{ minWidth: 150 }} dir="ltr" aria-label={t('Mobile number', 'رقم الموبايل')} value={r.owner_mobile} onChange={(e) => edit(r.line, { owner_mobile: e.target.value })} onBlur={(e) => { const fixed = toMobile(e.target.value); if (fixed !== r.owner_mobile) edit(r.line, { owner_mobile: fixed }); }} /></td>
                <td><Button look="plain" onClick={() => setSkipped(new Set([...skipped, r.line]))}>{t('Skip', 'تخطي')}</Button></td></tr>))}</tbody></table></div>
          {wrongRows.length > SHOWN && <p className="pad muted">{t(`And ${wrongRows.length - SHOWN} more. If many rows have the same problem, fix the file and choose it again.`, `و${wrongRows.length - SHOWN} صفوف أخرى. إذا تكررت المشكلة نفسها، صحح الملف واختره مرة أخرى.`)}</p>}
        </section>}
        {!!rows.length && <><Failure error={send.error} /><div className="row wrap">
          {!problems || edited || wrongRows.length ? <Button look="primary" busy={send.isPending} disabled={!kept.length} onClick={() => send.mutate({ save: false, rows: kept, file })}>{t('Check again', 'تحقق مرة أخرى')}</Button>
            : <Button look="primary" icon="check" busy={send.isPending} disabled={!kept.length} onClick={() => send.mutate({ save: true, rows: kept, file })}>{t(`Add ${kept.length} apartments`, `إضافة ${kept.length} شقة`)}</Button>}
          {!!skipped.size && <span className="muted">{t(`${skipped.size} skipped`, `تم تخطي ${skipped.size}`)}</span>}</div></>}
      </>}
    </>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: { id: number; name: string }[]; onChange: (name: string) => void }) {
  const known = options.find((o) => o.name.toLowerCase() === value.trim().toLowerCase());
  return <select className="input" style={{ minWidth: 110 }} aria-label={label} aria-invalid={!known || undefined} value={known?.name ?? value} onChange={(e) => onChange(e.target.value)}>{!known && <option value={value}>{value || '—'}</option>}{options.map((o) => <option key={o.id}>{o.name}</option>)}</select>;
}
