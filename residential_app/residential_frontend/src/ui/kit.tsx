import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type CSSProperties, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { api, fileUrl } from '../lib/api';
import { explain } from '../lib/errors';
import { useLook } from '../lib/language';
import { Icon, type IconName } from './icon';

/** `danger` = red words, for something that asks first. `sure` = red, for the answer to that question. */
export function Button({ look, icon, busy, big, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'primary' | 'danger' | 'sure' | 'plain'; icon?: IconName; busy?: boolean; big?: boolean }) {
  return <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy} className={`btn ${look ?? ''} ${children ? '' : 'icon'} ${big ? 'big wide' : ''}`}>{icon && <Icon name={icon} size={16} turn={icon === 'back' || icon === 'next'} />}{children}</button>;
}
export type Tone = 'good' | 'warn' | 'bad' | 'copper';
export const Tag = ({ tone, children }: { tone?: Tone; children: ReactNode }) => <span className={`tag ${tone ?? ''}`}>{children}</span>;

export function Avatar({ name, photo, size = '' }: { name: string; photo?: number | null; size?: '' | 'big' | 'huge' | 'me' | 'huge me' }) {
  if (photo) return <img className={`avatar ${size}`} src={fileUrl(photo)} alt="" />;
  return <span className={`avatar ${size}`} aria-hidden>{name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase()}</span>;
}

/** The top of every page. A page about one thing also has the way back, a picture and a tag. */
export function Header({ title, about, before, tag, back, children }: { title: string; about?: ReactNode; before?: ReactNode; tag?: ReactNode; back?: { label: string; onClick: () => void }; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · GateX`; }, [title]);
  useEffect(() => { if (back) window.scrollTo(0, 0); }, []); // opened from the middle of a long list
  return (
    <>
      {back && <button type="button" className="back" onClick={back.onClick}><Icon name="back" size={16} turn />{back.label}</button>}
      <header className="top"><div className="row" style={{ gap: 14 }}>{before}<div className="grow"><div className="row wrap" style={{ gap: '4px 12px' }}><h1><bdi>{title}</bdi></h1>{tag}</div>{about && <p className="muted">{about}</p>}</div></div>{children && <div className="row wrap">{children}</div>}</header>
    </>
  );
}
export const Card = ({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) =>
  <section className="card pad stack" style={{ gap: 10 }}>{title && <div className="row between"><h2>{title}</h2>{action}</div>}{children}</section>;

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void }) {
  return <div className="tabs" role="group">{options.map((o) => (
    <button key={o.value} type="button" className="tab" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}{!!o.count && <span className="num">{o.count}</span>}</button>))}</div>;
}
export function Chips<T extends string | number>({ label, options, picked, onPick, disabled }: { label?: string; options: { value: T; label: ReactNode }[]; picked: readonly T[]; onPick: (v: T) => void; disabled?: boolean }) {
  return <div className="chips" role="group" aria-label={label}>{options.map((o) => <button key={o.value} type="button" disabled={disabled} className="chip" aria-pressed={picked.includes(o.value)} onClick={() => onPick(o.value)}>{o.label}</button>)}</div>;
}
/** Keeps its own text while somebody types, because the address follows a moment later. */
export function Find({ label, value, onChange }: { label: string; value: string; onChange: (q: string) => void }) {
  const box = useRef<HTMLInputElement>(null), [text, setText] = useState(value);
  useEffect(() => { if (document.activeElement !== box.current) setText(value); }, [value]);
  return <div className="search"><input ref={box} className="input" type="search" aria-label={label} placeholder={label} maxLength={60} value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value); }} />{!text && <Icon name="search" />}</div>;
}

/** Rows of a list. On a phone each one becomes a small card. */
export function Rows({ cols, head, children }: { cols: string; head: ReactNode[]; children: ReactNode }) {
  return <div className="card rows" style={{ '--cols': cols } as CSSProperties}><div className="tr th" aria-hidden>{head.map((h, i) => <span key={i}>{h}</span>)}</div>{children}</div>;
}
/** The whole row opens the thing, through one button with its name. */
export const Open = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" className="open cut" onClick={onClick}>{children}</button>;
export const TwoLines = ({ children, about }: { children: ReactNode; about?: ReactNode }) => <span className="two-line"><span className="cut">{children}</span>{about && <span className="cut">{about}</span>}</span>;

export function Stars({ n }: { n: number }) {
  const { t } = useLook();
  return <span className="stars" role="img" aria-label={t(`${n} of 5 stars`, `${n} من 5 نجوم`)}>{[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= n ? 'on' : ''}><Icon name="star" size={17} /></span>)}</span>;
}
export const History = ({ items }: { items: { title: ReactNode; about?: ReactNode; wait?: boolean }[] }) => <ul className="history">{items.map((h, i) => <li key={i} className={h.wait ? 'wait' : ''}><span className="strong">{h.title}</span>{h.about && <span className="muted small text">{h.about}</span>}</li>)}</ul>;

interface Labelled { label: string; hint?: ReactNode; bad?: boolean }
export const Input = ({ label, hint, bad, ...rest }: InputHTMLAttributes<HTMLInputElement> & Labelled) => <label className="field">{label}<input className="input" aria-invalid={bad || undefined} {...rest} />{hint && <span>{hint}</span>}</label>;
export const Area = ({ label, hint, bad, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & Labelled) => <label className="field">{label}<textarea className="input" aria-invalid={bad || undefined} {...rest} />{hint && <span>{hint}</span>}</label>;
export const Select = ({ label, hint, bad, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & Labelled) => <label className="field">{label}<select className="input" aria-invalid={bad || undefined} {...rest}>{children}</select>{hint && <span>{hint}</span>}</label>;
export const Check = ({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) =>
  <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;

export const Switch = ({ label, about, checked, onChange, disabled }: { label: string; about?: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) =>
  <button type="button" role="switch" className="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}><span className="grow two-line"><span className={about ? 'strong' : ''}>{label}</span>{about && <span>{about}</span>}</span><i aria-hidden /></button>;
/** One answer from a short list. */
export function Radios<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: ReactNode }[]; value: T | null; onChange: (v: T) => void }) {
  const name = useId();
  return <div role="radiogroup" aria-label={label}>{options.map((o) => <label key={o.value} className="radio"><input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} /><span className="grow">{o.label}</span></label>)}</div>;
}

export function Failure({ error }: { error: unknown }) {
  const { t } = useLook();
  return error ? <p className="note bad" role="alert">{explain(error, t)}</p> : null;
}
export const Empty = ({ icon = 'inbox', children }: { icon?: IconName; children: ReactNode }) => <div className="empty"><Icon name={icon} size={30} /><div>{children}</div></div>;

/** Waiting, a problem with "Try again", or the content. */
export function Loaded<T>({ query, children }: { query: { data: T | undefined; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  const { t } = useLook();
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <div className="empty"><p>{explain(query.error, t)}</p><Button onClick={() => query.refetch()}>{t('Try again', 'حاول مرة أخرى')}</Button></div>;
  return <div className="loading" role="status" aria-label={t('Loading', 'جارٍ التحميل')}><i /><i /><i /></div>;
}

/** `drawer` = along the side of the screen, for forms. Without it, in the middle, for a question. */
export function Dialog({ title, about, look = '', onClose, children }: { title: string; about?: ReactNode; look?: '' | 'wide' | 'drawer'; onClose: () => void; children: ReactNode }) {
  const { t } = useLook();
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className={look} aria-labelledby={id} onClose={(e) => e.target === ref.current && onClose()} onPointerDown={(e) => { if (!look && e.target === ref.current) onClose(); }}>
      <div className="dialog-head"><div><h2 id={id}>{title}</h2>{about && <p className="muted small">{about}</p>}</div><Button icon="close" aria-label={t('Close', 'إغلاق')} onClick={onClose} /></div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** Uploads a photo at once and hands over its number. */
export function PhotoInput({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { t } = useLook();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>(null);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(null);
    try { onChange((await api<{ id: number }>('POST', '/files', file)).id); } catch (e) { setError(e); }
    setBusy(false);
    if (input.current) input.current.value = ''; // so the same file can be chosen again
  };
  return (
    <div className="stack">
      <div className="row photos">
        {value && <img src={fileUrl(value)} alt="" />}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <Button icon="photo" busy={busy} onClick={() => input.current?.click()}>{busy ? t('Uploading…', 'جارٍ الرفع…') : value ? t('Change photo', 'تغيير الصورة') : t('Add a photo', 'إضافة صورة')}</Button>
        {value && <Button look="plain" onClick={() => onChange(null)}>{t('Remove', 'إزالة')}</Button>}
      </div>
      <Failure error={error} />
    </div>
  );
}

export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (children === null || children === undefined || children === '' ? null : <div><dt>{name}</dt><dd>{children}</dd></div>);
export const Phone = ({ number }: { number: string }) => <a className="ltr" href={`tel:${number}`}>{number}</a>;
export const FileLink = ({ id, children }: { id: number; children: ReactNode }) => <a className="btn" href={fileUrl(id)} target="_blank" rel="noreferrer"><Icon name="file" size={16} />{children}</a>;

/** Shows up as soon as something on the page is different from what is saved. */
export function SaveBar({ show, busy, error, onUndo, onSave }: { show: boolean; busy: boolean; error?: unknown; onUndo: () => void; onSave: () => void }) {
  const { t } = useLook();
  return show ? <div className="save-bar" role="region" aria-label={t('Changes', 'التغييرات')}><div className="grow"><span className="strong">{t("You have changes that aren't saved", 'لديك تغييرات غير محفوظة')}</span><Failure error={error} /></div><Button onClick={onUndo} disabled={busy}>{t('Undo', 'تراجع')}</Button><Button look="primary" busy={busy} onClick={onSave}>{t('Save changes', 'حفظ التغييرات')}</Button></div> : null;
}

/** A button with a short list of things to do. */
export function Menu({ label, icon, items }: { label: string; icon: IconName; items: { label: string; icon: IconName; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return <div className="menu" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <Button look="primary" icon={icon} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</Button>
    {open && <div role="menu">{items.map((x) => <button key={x.label} type="button" role="menuitem" onClick={() => { setOpen(false); x.onClick(); }}><Icon name={x.icon} size={17} />{x.label}</button>)}</div>}</div>;
}
