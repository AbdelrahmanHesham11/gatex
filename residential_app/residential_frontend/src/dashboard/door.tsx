import { useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api';
import { useLook } from '../lib/language';
import { useAction, useSession } from '../lib/query';
import { Door } from '../ui/door';
import { Button, Failure, Input } from '../ui/kit';

/** After signing in: nothing from the person before may stay. */
function useEnter() {
  const all = useQueryClient(), go = useNavigate();
  return async () => { all.clear(); await go('/dashboard', { replace: true }); };
}

/** What a right password gives. The code of the authenticator app comes next, or setting that app up. */
type Next = { step: 'code'; ticket: string } | { step: 'set_up'; ticket: string; secret: string; link: string };

function SecondStep({ next, onAgain }: { next: Next; onAgain: () => void }) {
  const { t } = useLook();
  const enter = useEnter();
  const [code, setCode] = useState('');
  const send = useAction(() => api('POST', '/auth/code', { ticket: next.ticket, code }), undefined, enter);
  const setUp = next.step === 'set_up';
  return (
    <Door title={setUp ? t('Protect your account', 'احمِ حسابك') : t('Enter your code', 'أدخل الرمز')}
      about={setUp ? t("You'll need your phone each time you sign in, so a stolen password isn't enough.", 'ستحتاج إلى هاتفك عند كل تسجيل دخول، فلا تكفي كلمة مرور مسروقة.') : t('Open your authenticator app and type the 6 digits for GateX.', 'افتح تطبيق المصادقة واكتب الأرقام الستة الخاصة بـ GateX.')}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        {next.step === 'set_up' && <>
          <p>{t('1. Install an authenticator app on your phone, like Google Authenticator or Microsoft Authenticator.', '1. ثبّت تطبيق مصادقة على هاتفك، مثل Google Authenticator أو Microsoft Authenticator.')}</p>
          <p>{t('2. Scan this with the app.', '2. امسح هذا الرمز بالتطبيق.')}</p>
          <div className="qr"><QRCodeSVG value={next.link} size={200} level="M" marginSize={2} title={t('Code for your authenticator app', 'رمز تطبيق المصادقة')} /></div>
          <p className="muted small">{t("Can't scan? Type this key in the app:", 'لا يمكنك المسح؟ اكتب هذا المفتاح في التطبيق:')} <bdi className="ltr" style={{ overflowWrap: 'anywhere' }}>{next.secret.match(/.{1,4}/g)!.join(' ')}</bdi></p>
          <p>{t('3. Type the 6 digits the app shows.', '3. اكتب الأرقام الستة التي يعرضها التطبيق.')}</p>
        </>}
        <Input label={t('6-digit code', 'الرمز المكون من 6 أرقام')} dir="ltr" inputMode="numeric" autoComplete="one-time-code" required autoFocus pattern="\d{6}" title="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        <Failure error={send.error} />
        <Button look="primary" big type="submit" busy={send.isPending}>{t('Sign in', 'دخول')}</Button>
        {!setUp && <p className="muted small">{t('Lost your phone? Another manager can reset your codes in Team and permissions.', 'فقدت هاتفك؟ يمكن لمدير آخر إعادة ضبط رموزك من الفريق والصلاحيات.')}</p>}
        <Button look="plain" onClick={onAgain}>{t('Start again', 'البدء من جديد')}</Button>
      </form>
    </Door>
  );
}

export function SignIn() {
  const { t } = useLook();
  const session = useSession();
  const [next, setNext] = useState<Next>();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const send = useAction(() => api<Next>('POST', '/auth/sign-in', { email: email.trim(), password }), undefined, setNext);
  if (session.data) return <Navigate to="/dashboard" replace />;
  if (next) return <SecondStep next={next} onAgain={() => { setNext(undefined); setPassword(''); send.reset(); }} />;
  return (
    <Door title={t('Sign in', 'تسجيل الدخول')} about={t('Use your work email.', 'استخدم بريد العمل.')}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        <Input label={t('Email', 'البريد الإلكتروني')} type="email" dir="ltr" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label={t('Password', 'كلمة المرور')} type="password" dir="ltr" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
        <Failure error={send.error} />
        <Button look="primary" big type="submit" busy={send.isPending}>{t('Continue', 'متابعة')}</Button>
        <Link className="copper-text small" to="/dashboard/forgot">{t('Forgot your password?', 'نسيت كلمة المرور؟')}</Link>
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
          <Button look="primary" big type="submit" busy={send.isPending}>{t('Send the link', 'إرسال الرابط')}</Button>
        </form>)}
      <Link className="btn big" to="/dashboard/sign-in">{t('Back to sign in', 'العودة لتسجيل الدخول')}</Link>
    </Door>
  );
}

/** Opened from the email: /dashboard/password#token */
export function Password() {
  const { t } = useLook();
  const go = useNavigate();
  const [next, setNext] = useState<Next>();
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => { if (token) window.history.replaceState(null, '', window.location.pathname); }, [token]); // not in the browser's history
  const [password, setPassword] = useState(''), [again, setAgain] = useState(''), [tried, setTried] = useState(false);
  const send = useAction(() => api<Next>('POST', '/auth/password', { token, password }), undefined, setNext);
  const short = password.length < 8, different = password !== again;
  const old = !/^[\w-]{43}$/.test(token) || (send.error instanceof ApiError && send.error.code === 'link_expired');
  if (next) return <SecondStep next={next} onAgain={() => void go('/dashboard/sign-in')} />;
  return (
    <Door title={t('Choose your password', 'اختر كلمة المرور')} about={t("You'll use it with your email to sign in.", 'ستستخدمها مع بريدك الإلكتروني لتسجيل الدخول.')}>
      {old ? <><Failure error={new ApiError(422, 'link_expired')} /><Link className="btn primary" to="/dashboard/forgot">{t('Ask for a new link', 'طلب رابط جديد')}</Link></> : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!short && !different) send.mutate(); }}>
          <Input label={t('New password', 'كلمة المرور الجديدة')} type="password" dir="ltr" autoComplete="new-password" autoFocus maxLength={128} bad={tried && short} hint={t('8 characters or more', '8 أحرف أو أكثر')} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Input label={t('The same password again', 'أعد كتابة كلمة المرور')} type="password" dir="ltr" autoComplete="new-password" maxLength={128} bad={tried && different} hint={tried && different ? t("The two passwords aren't the same", 'كلمتا المرور غير متطابقتين') : undefined} value={again} onChange={(e) => setAgain(e.target.value)} />
          <Failure error={send.error} />
          <Button look="primary" big type="submit" busy={send.isPending}>{t('Save and continue', 'حفظ ومتابعة')}</Button>
        </form>)}
    </Door>
  );
}
