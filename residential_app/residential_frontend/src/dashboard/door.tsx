import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api';
import { useLook } from '../lib/language';
import { useAction, useSession } from '../lib/query';
import { Button, Failure, Input } from '../ui/kit';

function Door({ title, about, children }: { title: string; about: string; children: ReactNode }) {
  const { t, lang, setLang } = useLook();
  useEffect(() => { document.title = `${title} · GateX`; }, [title]);
  return (
    <main className="door"><div>
      <div className="row between"><strong>GateX</strong><Button look="plain" icon="globe" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('العربية', 'English')}</Button></div>
      <div className="stack tight"><h1>{title}</h1><p className="muted">{about}</p></div>
      {children}
    </div></main>
  );
}
/** After signing in: nothing from the person before may stay. */
function useEnter() {
  const all = useQueryClient(), go = useNavigate();
  return async () => { all.clear(); await go('/dashboard', { replace: true }); };
}

export function SignIn() {
  const { t } = useLook();
  const session = useSession(), enter = useEnter();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const send = useAction(() => api('POST', '/auth/sign-in', { email: email.trim(), password }), undefined, enter);
  if (session.data) return <Navigate to="/dashboard" replace />;
  return (
    <Door title={t('Sign in', 'تسجيل الدخول')} about={t('For compound management', 'لإدارة الكمبوند')}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        <Input label={t('Email', 'البريد الإلكتروني')} type="email" dir="ltr" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label={t('Password', 'كلمة المرور')} type="password" dir="ltr" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
        <Failure error={send.error} />
        <Button look="primary" type="submit" busy={send.isPending}>{t('Sign in', 'دخول')}</Button>
        <Link className="muted small" to="/dashboard/forgot">{t('Forgot your password?', 'نسيت كلمة المرور؟')}</Link>
      </form>
    </Door>
  );
}

export function Forgot() {
  const { t } = useLook();
  const [email, setEmail] = useState('');
  const send = useAction(() => api('POST', '/auth/forgot', { email: email.trim() }));
  return (
    <Door title={t('Choose a new password', 'اختيار كلمة مرور جديدة')} about={t("We'll email you a link that works for 1 hour.", 'سنرسل لك رابطًا صالحًا لمدة ساعة.')}>
      {send.isSuccess ? <p className="note" role="status">{t('If this email belongs to an employee, the link is on its way. Look in spam too.', 'إذا كان هذا البريد يخص موظفًا فالرابط في الطريق. راجع البريد غير المرغوب أيضًا.')}</p> : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <Input label={t('Email', 'البريد الإلكتروني')} type="email" dir="ltr" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          <Failure error={send.error} />
          <Button look="primary" type="submit" busy={send.isPending}>{t('Send the link', 'إرسال الرابط')}</Button>
        </form>)}
      <Link className="muted small" to="/dashboard/sign-in">{t('Back to sign in', 'العودة لتسجيل الدخول')}</Link>
    </Door>
  );
}

/** Opened from the email: /dashboard/password#token */
export function Password() {
  const { t } = useLook();
  const enter = useEnter();
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => { if (token) window.history.replaceState(null, '', window.location.pathname); }, [token]); // not in the browser's history
  const [password, setPassword] = useState(''), [again, setAgain] = useState(''), [tried, setTried] = useState(false);
  const send = useAction(() => api('POST', '/auth/password', { token, password }), undefined, enter);
  const short = password.length < 8, different = password !== again;
  const old = !/^[\w-]{43}$/.test(token) || (send.error instanceof ApiError && send.error.code === 'link_expired');
  return (
    <Door title={t('Choose your password', 'اختر كلمة المرور')} about={t("You'll use it with your email to sign in.", 'ستستخدمها مع بريدك الإلكتروني لتسجيل الدخول.')}>
      {old ? <><Failure error={new ApiError(422, 'link_expired')} /><Link className="btn primary" to="/dashboard/forgot">{t('Ask for a new link', 'طلب رابط جديد')}</Link></> : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!short && !different) send.mutate(); }}>
          <Input label={t('New password', 'كلمة المرور الجديدة')} type="password" dir="ltr" autoComplete="new-password" autoFocus maxLength={128} bad={tried && short} hint={t('8 characters or more', '8 أحرف أو أكثر')} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Input label={t('The same password again', 'أعد كتابة كلمة المرور')} type="password" dir="ltr" autoComplete="new-password" maxLength={128} bad={tried && different} hint={tried && different ? t("The two passwords aren't the same", 'كلمتا المرور غير متطابقتين') : undefined} value={again} onChange={(e) => setAgain(e.target.value)} />
          <Failure error={send.error} />
          <Button look="primary" type="submit" busy={send.isPending}>{t('Save and sign in', 'حفظ ودخول')}</Button>
        </form>)}
    </Door>
  );
}
