import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { api, fileUrl } from '../lib/api';
import { explain } from '../lib/errors';
import { useLook } from '../lib/language';
import { Icon, type IconName } from './icon';

export function Button({ look, icon, busy, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'primary' | 'danger' | 'plain'; icon?: IconName; busy?: boolean }) {
  return <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy} className={`btn ${look ?? ''} ${children ? '' : 'icon'}`}>{icon && <Icon name={icon} size={16} turn={icon === 'back' || icon === 'next'} />}{children}</button>;
}
export type Tone = 'good' | 'warn' | 'bad' | 'copper';
export const Tag = ({ tone, children }: { tone?: Tone; children: ReactNode }) => <span className={`tag ${tone ?? ''}`}>{children}</span>;

export function Avatar({ name, photo }: { name: string; photo?: number | null }) {
  if (photo) return <img className="avatar" src={fileUrl(photo)} alt="" />;
  return <span className="avatar" aria-hidden>{name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase()}</span>;
}

export function Header({ title, about, children }: { title: string; about?: string; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · GateX`; }, [title]);
  return <header className="row between wrap"><div className="stack tight"><h1>{title}</h1>{about && <p className="muted">{about}</p>}</div>{children && <div className="row wrap">{children}</div>}</header>;
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void }) {
  return <div className="tabs" role="group">{options.map((o) => (
    <button key={o.value} type="button" className="tab" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}{!!o.count && <span className="count">{o.count}</span>}</button>))}</div>;
}
export function Chips<T extends string | number>({ options, picked, onPick, disabled }: { options: { value: T; label: string }[]; picked: readonly T[]; onPick: (v: T) => void; disabled?: boolean }) {
  return <div className="chips" role="group">{options.map((o) => <button key={o.value} type="button" disabled={disabled} className="chip" aria-pressed={picked.includes(o.value)} onClick={() => onPick(o.value)}>{o.label}</button>)}</div>;
}

interface Labelled { label: string; hint?: ReactNode; bad?: boolean }
export const Input = ({ label, hint, bad, ...rest }: InputHTMLAttributes<HTMLInputElement> & Labelled) => <label className="field">{label}<input className="input" aria-invalid={bad || undefined} {...rest} />{hint && <span>{hint}</span>}</label>;
export const Area = ({ label, hint, bad, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & Labelled) => <label className="field">{label}<textarea className="input" aria-invalid={bad || undefined} {...rest} />{hint && <span>{hint}</span>}</label>;
export const Select = ({ label, hint, bad, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & Labelled) => <label className="field">{label}<select className="input" aria-invalid={bad || undefined} {...rest}>{children}</select>{hint && <span>{hint}</span>}</label>;
export const Check = ({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) =>
  <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;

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

export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const { t } = useLook();
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onClose={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-head"><h2 id={id}>{title}</h2><Button look="plain" icon="close" aria-label={t('Close', 'إغلاق')} onClick={onClose} /></div>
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

export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (children === null || children === undefined || children === '' ? null : <><dt>{name}</dt><dd>{children}</dd></>);
export const Phone = ({ number }: { number: string }) => <a className="ltr" href={`tel:${number}`}>{number}</a>;
export const FileLink = ({ id, children }: { id: number; children: ReactNode }) => <a className="btn" href={fileUrl(id)} target="_blank" rel="noreferrer"><Icon name="file" size={16} />{children}</a>;
