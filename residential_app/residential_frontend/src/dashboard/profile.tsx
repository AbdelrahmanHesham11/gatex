import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api';
import { useFormat } from '../lib/format';
import { actionName, pageName } from '../lib/labels';
import { useLook, type Lang, type Theme } from '../lib/language';
import { useMe } from '../lib/me';
import { useAction, useGet } from '../lib/query';
import type { LogLine, Page } from '../lib/types';
import { Icon } from '../ui/icon';
import { Avatar, Button, Card, Chips, Dialog, Fact, Failure, Header, Input, Loaded, PhotoInput, SaveBar } from '../ui/kit';
import { AlertSwitches } from './notifications';

/** My own details, how the dashboard looks, and signing out. */
export function Profile() {
  const { t, lang, theme, setLang, setTheme } = useLook();
  const f = useFormat(), session = useMe(), { me, compound, can } = session, latest = useGet<{ lines: LogLine[] }>('/me/activity');
  const [draft, setDraft] = useState<{ name: string; photo: number | null } | null>(null), v = draft ?? { name: me.full_name, photo: me.photo_file_id }, name = v.name.trim(), [open, setOpen] = useState<'password' | 'out' | null>(null);
  const dirty = name !== me.full_name || v.photo !== me.photo_file_id;
  const save = useAction(() => api('PATCH', '/me', { ...(name !== me.full_name && { full_name: name }), ...(v.photo !== me.photo_file_id && { photo_file_id: v.photo }) }), t('Changes saved', 'تم حفظ التغييرات'), () => setDraft(null));
  // The screen changes at once; the account remembers it for the next computer
  const look = useAction((change: { language: Lang } | { theme: Theme }) => api('PATCH', '/me', change));
  const pickLang = (language: Lang) => { setLang(language); look.mutate({ language }); }, pickTheme = (value: Theme) => { setTheme(value); look.mutate({ theme: value }); };
  useEffect(() => { if (!dirty) return; const stay = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', stay); return () => window.removeEventListener('beforeunload', stay); }, [dirty]);
  const all = (Object.keys(can) as Page[]), role = (lang === 'ar' ? me.role_ar : me.role_en) ?? t('Own permissions', 'صلاحيات خاصة');
  return (
    <>
      <Header title={t('My profile', 'ملفي')} about={t('Your details and how you use the dashboard', 'بياناتك وطريقة استخدامك للوحة')}>
        <div className="looks" role="group" aria-label={t('Look', 'المظهر')}>{([['light', 'sun', t('Light', 'فاتح')], ['dark', 'moon', t('Dark', 'داكن')], ['system', 'globe', t('Same as the computer', 'حسب الجهاز')]] as const).map(([value, icon, label]) =>
          <button key={value} type="button" aria-pressed={theme === value} aria-label={label} title={label} onClick={() => pickTheme(value)}>{value === 'system' ? t('Auto', 'تلقائي') : <Icon name={icon} size={19} />}</button>)}</div></Header>
      <div className="cols">
        <div>
          <Card title={t('Personal details', 'البيانات الشخصية')}>
            <div className="row" style={{ gap: 18, marginBottom: 6 }}>{v.photo ? null : <Avatar name={me.full_name} size="huge me" />}<div className="stack tight"><span className="strong" style={{ fontSize: 18 }}>{me.full_name}</span><span className="muted">{me.job_title ?? role}</span><PhotoInput value={v.photo} onChange={(photo) => setDraft({ ...v, photo })} /></div></div>
            <Input label={t('Full name', 'الاسم بالكامل')} maxLength={100} value={v.name} bad={name.length < 3} hint={name.length < 3 ? t('Write the full name.', 'اكتب الاسم بالكامل.') : undefined} onChange={(e) => setDraft({ ...v, name: e.target.value })} />
            <div className="two"><Input label={t('Email', 'البريد الإلكتروني')} dir="ltr" readOnly value={me.email} />{me.mobile && <Input label={t('Mobile number', 'رقم الموبايل')} dir="ltr" readOnly value={me.mobile} />}</div>
            <p className="muted small">{t('You sign in with this email, so it stays the same.', 'تسجل الدخول بهذا البريد، لذلك لا يتغير.')}</p>
          </Card>
          <Card title={t('Notifications', 'الإشعارات')}><AlertSwitches /></Card>
        </div>
        <div>
          <Card title={t('Work', 'العمل')}><dl className="facts"><Fact name={t('Role', 'الدور')}>{role}</Fact><Fact name={t('Compound', 'الكمبوند')}>{compound.name}</Fact><Fact name={t('Can open', 'يمكنك فتح')}>{all.length >= 16 ? t('All pages', 'كل الصفحات') : t(`${all.length} pages`, `${all.length} صفحات`)}</Fact></dl>{all.length < 16 && <p className="muted small">{all.map((x) => pageName(x, t)).join(t(', ', '، '))}</p>}</Card>
          <Card title={t('Language', 'اللغة')}><Chips label={t('Language', 'اللغة')} picked={[lang]} onPick={pickLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} /></Card>
          <Card title={t('Sign-in', 'تسجيل الدخول')}><Button big onClick={() => setOpen('password')}>{t('Change password', 'تغيير كلمة المرور')}</Button><Button big look="danger" icon="out" onClick={() => setOpen('out')}>{t('Sign out', 'تسجيل الخروج')}</Button></Card>
          <Card title={t('Your latest decisions', 'آخر قراراتك')}><Loaded query={latest}>{({ lines }) => lines.length ? <div className="lines">{lines.map((l) => <div key={l.id} className="two-line" style={{ padding: '10px 0' }}><span className="strong">{actionName(l.action, t)}</span><span><bdi>{l.about}</bdi> · {f.when(l.created_at)}</span></div>)}</div> : <p className="muted">{t('Nothing yet', 'لا يوجد شيء بعد')}</p>}</Loaded></Card>
        </div>
      </div>
      <SaveBar show={dirty} busy={save.isPending} error={save.error} onUndo={() => { setDraft(null); save.reset(); }} onSave={() => { if (name.length >= 3) save.mutate(); }} />
      {open === 'password' && <NewPassword onClose={() => setOpen(null)} />}
      {open === 'out' && <SignOut unsaved={dirty} onClose={() => setOpen(null)} />}
    </>
  );
}

function NewPassword({ onClose }: { onClose: () => void }) {
  const { t } = useLook();
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [again, setAgain] = useState(''), [tried, setTried] = useState(false), short = password.length < 8, different = password !== again;
  const save = useAction(() => api('POST', '/me/password', { current, password }), t('Password changed', 'تم تغيير كلمة المرور'), onClose), wrong = save.error instanceof ApiError && save.error.code === 'wrong_password';
  return (
    <Dialog title={t('Change password', 'تغيير كلمة المرور')} about={t('Your other computers are signed out.', 'سيتم تسجيل الخروج من أجهزتك الأخرى.')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!short && !different) save.mutate(); }}>
      <Input label={t('Current password', 'كلمة المرور الحالية')} type="password" dir="ltr" autoComplete="current-password" required autoFocus maxLength={128} bad={wrong} hint={wrong ? t("This isn't your current password.", 'هذه ليست كلمة المرور الحالية.') : undefined} value={current} onChange={(e) => { setCurrent(e.target.value); save.reset(); }} />
      <Input label={t('New password', 'كلمة المرور الجديدة')} type="password" dir="ltr" autoComplete="new-password" required maxLength={128} bad={tried && short} hint={t('At least 8 characters', '8 أحرف على الأقل')} value={password} onChange={(e) => setPassword(e.target.value)} />
      <Input label={t('Repeat the new password', 'أعد كتابة كلمة المرور الجديدة')} type="password" dir="ltr" autoComplete="new-password" required maxLength={128} bad={tried && different} hint={tried && different ? t("The two passwords don't match.", 'كلمتا المرور غير متطابقتين.') : undefined} value={again} onChange={(e) => setAgain(e.target.value)} />
      {!wrong && <Failure error={save.error} />}
      <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="primary" type="submit" busy={save.isPending}>{t('Change password', 'تغيير كلمة المرور')}</Button></div>
    </form></Dialog>
  );
}

function SignOut({ unsaved, onClose }: { unsaved: boolean; onClose: () => void }) {
  const { t } = useLook();
  const all = useQueryClient(), go = useNavigate(), out = useAction(() => api('POST', '/auth/sign-out'), undefined, () => { all.clear(); void go('/dashboard/sign-in', { replace: true }); });
  return <Dialog title={t('Sign out?', 'تسجيل الخروج؟')} onClose={onClose}><p className="muted">{t("You'll need to sign in again to use the dashboard.", 'ستحتاج إلى تسجيل الدخول مرة أخرى لاستخدام اللوحة.')}{unsaved && ` ${t('Your unsaved changes will be lost.', 'ستفقد التغييرات غير المحفوظة.')}`}</p><Failure error={out.error} />
    <div className="dialog-foot"><Button onClick={onClose}>{t('Cancel', 'إلغاء')}</Button><Button look="sure" busy={out.isPending} onClick={() => out.mutate()}>{t('Sign out', 'تسجيل الخروج')}</Button></div></Dialog>;
}
