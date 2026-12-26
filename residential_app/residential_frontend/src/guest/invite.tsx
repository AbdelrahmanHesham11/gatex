import { useLook } from '../lib/language';
import { Door } from '../ui/door';

const stores = [
  { url: import.meta.env.VITE_APP_STORE_URL as string | undefined, en: 'Get it for iPhone', ar: 'تحميل للآيفون', here: /iPhone|iPad/ },
  { url: import.meta.env.VITE_PLAY_STORE_URL as string | undefined, en: 'Get it for Android', ar: 'تحميل للأندرويد', here: /Android/ },
].filter((s) => s.url);

/** The link a resident sends to someone in the household. Their number connects them, so the code in the address isn't needed here. */
export function Invite() {
  const { t } = useLook();
  const mine = stores.filter((s) => s.here.test(navigator.userAgent));
  return (
    <Door look="guest" title={t('You were added to a home on GateX', 'تمت إضافتك إلى منزل على GateX')} about={t('Use the app to open the gate, invite guests and more.', 'استخدم التطبيق لدخول البوابة ودعوة الضيوف وغير ذلك.')}>
      <ol>
        <li>{t('Install the GateX app.', 'ثبّت تطبيق GateX.')}</li>
        <li>{t('Tap “Get started” and use the same mobile number you were added with.', 'اضغط «ابدأ الآن» واستخدم رقم الموبايل نفسه الذي أُضفت به.')}</li>
        <li>{t('Enter the code we send you. Your home shows up by itself.', 'أدخل الرمز الذي نرسله لك، وسيظهر منزلك تلقائيًا.')}</li>
      </ol>
      {(mine.length ? mine : stores).map((s) => <a key={s.en} className="btn primary" href={s.url}>{t(s.en, s.ar)}</a>)}
      {!stores.length && <p className="note">{t("The app isn't in the stores yet. Keep this link and try again later.", 'التطبيق غير متاح في المتاجر بعد. احتفظ بهذا الرابط وحاول لاحقًا.')}</p>}
    </Door>
  );
}
