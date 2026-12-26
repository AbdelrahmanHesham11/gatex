import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useParams } from 'react-router';
import { ApiError, send } from '../lib/api';
import { useLook } from '../lib/language';
import { Door } from '../ui/door';
import { Loaded, Tag, type Tone } from '../ui/kit';

interface Pass { pass_no: number; guest_name: string; visit_date: string; status: 'active' | 'entered' | 'missed' | 'cancelled'; compound: string }

/** The link a resident sends to a guest. The code in the address is also what the gate scans. */
export function GuestPass() {
  const { t, lang } = useLook();
  const { code = '' } = useParams();
  const pass = useQuery({
    queryKey: ['pass', code],
    queryFn: () => (/^[\w-]{20,64}$/.test(code) ? send<Pass>('GET', `/shared-passes/${code}`) : Promise.reject(new ApiError(404, 'not_found'))),
  });
  if (pass.error instanceof ApiError && pass.error.status === 404) {
    return <Door look="guest" title={t("This pass can't be used", 'لا يمكن استخدام هذا التصريح')}><p>{t('Its day is over, or the link is incomplete. Ask the person who invited you for a new one.', 'انتهى يومه أو أن الرابط غير مكتمل. اطلب تصريحًا جديدًا ممن دعاك.')}</p></Door>;
  }
  const states: Record<Pass['status'], [Tone | undefined, string, string]> = {
    active: ['good', t('Ready', 'جاهز'), t('Hold this code up to the scanner at the gate. It works once, on this day only.', 'قرّب هذا الرمز من جهاز البوابة. يعمل مرة واحدة وفي هذا اليوم فقط.')],
    entered: [undefined, t('Used', 'تم استخدامه'), t('This pass was already used at the gate.', 'تم استخدام هذا التصريح عند البوابة.')],
    missed: ['warn', t('Expired', 'منتهي'), t('The day of this pass is over. Ask the person who invited you for a new one.', 'انتهى يوم هذا التصريح. اطلب تصريحًا جديدًا ممن دعاك.')],
    cancelled: ['bad', t('Cancelled', 'ملغي'), t('This pass was cancelled. Ask the person who invited you.', 'تم إلغاء هذا التصريح. تواصل مع من دعاك.')],
  };
  return (
    <Door look="guest" title={pass.data?.guest_name ?? t('Gate pass', 'تصريح دخول')} about={pass.data && t(`Gate pass for ${pass.data.compound}`, `تصريح دخول إلى ${pass.data.compound}`)}>
      <Loaded query={pass}>{(p) => {
        const [tone, name, text] = states[p.status];
        const day = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${p.visit_date.slice(0, 10)}T12:00:00Z`));
        return (
          <>
            <div className="row between wrap"><span className="strong">{day}</span><Tag tone={tone}>{name}</Tag></div>
            {p.status === 'active' && <div className="qr"><QRCodeSVG value={code} size={232} level="M" title={t('Gate pass code', 'رمز تصريح الدخول')} /></div>}
            <p>{text}</p>
            {p.status === 'active' && <p className="muted">{t('Take a screenshot now, in case the internet is weak at the gate. Turn your screen brightness up when you scan.', 'التقط صورة للشاشة الآن تحسبًا لضعف الإنترنت عند البوابة، وارفع سطوع الشاشة عند المسح.')}</p>}
            <p className="muted small">{t('Pass', 'تصريح')} <span className="ltr">#{p.pass_no}</span></p>
          </>);
      }}</Loaded>
    </Door>
  );
}
