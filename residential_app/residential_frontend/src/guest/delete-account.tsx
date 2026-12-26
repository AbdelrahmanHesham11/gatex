import { useLook } from '../lib/language';
import { Door } from '../ui/door';

const EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) ?? 'support@example.com';

/** Google Play asks for this address. It must say the same as delete_account in database/schema/03_units.sql. */
export function DeleteAccount() {
  const { t } = useLook();
  return (
    <Door look="guest long" title={t('Delete your GateX account', 'حذف حسابك على GateX')}>
      <h2>{t('In the app', 'من التطبيق')}</h2>
      <ol>
        <li>{t('Open Profile and tap “Delete account”.', 'افتح «الملف الشخصي» واضغط «حذف الحساب».')}</li>
        <li>{t('Tap “Send code”.', 'اضغط «إرسال الرمز».')}</li>
        <li>{t('Enter the code we send to your number. The account is deleted at once.', 'أدخل الرمز الذي نرسله إلى رقمك، ويُحذف الحساب فورًا.')}</li>
      </ol>
      <h2>{t('Without the app', 'بدون التطبيق')}</h2>
      <p>{t('Write to', 'راسلنا على')} <a className="ltr" href={`mailto:${EMAIL}`}>{EMAIL}</a>{t(' and give the mobile number of the account. We’ll check that the number is yours before we delete anything.', ' واذكر رقم موبايل الحساب. سنتأكد من أن الرقم لك قبل حذف أي شيء.')}</p>
      <h2>{t('What is deleted', 'ما الذي يُحذف')}</h2>
      <ul>
        <li>{t('Your sign-in number, your password, and your access on every phone', 'رقم تسجيل الدخول وكلمة المرور والدخول من كل هواتفك')}</li>
        <li>{t('Your Digital ID and your place in every home', 'هويتك الرقمية ومكانك في كل المنازل')}</li>
        <li>{t('The email and photo on your profile, and your notifications', 'البريد الإلكتروني والصورة في ملفك وإشعاراتك')}</li>
        <li>{t('Your posts are hidden from everyone in the app', 'تُخفى منشوراتك عن الجميع في التطبيق')}</li>
      </ul>
      <h2>{t('What your compound keeps', 'ما الذي يحتفظ به الكمبوند')}</h2>
      <p>{t('Its own records of the apartment: the name, contract number and documents you gave it, and the history of guest passes, gate entries, bookings, repairs and payments.', 'سجلاته الخاصة بالوحدة: الاسم ورقم التعاقد والمستندات التي قدمتها، وسجل التصاريح ودخول البوابات والحجوزات والصيانة والمدفوعات.')}</p>
    </Door>
  );
}
