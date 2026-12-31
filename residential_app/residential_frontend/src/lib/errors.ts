import { ApiError } from './api';
import type { useLook } from './language';

type T = ReturnType<typeof useLook>['t'];
/** What went wrong, and what to do about it. */
export function explain(error: unknown, t: T): string {
  const code = error instanceof ApiError ? error.code : '';
  switch (code) {
    case 'offline': return t("Can't reach GateX. Check your internet and try again.", 'تعذر الاتصال بـ GateX. تحقق من الإنترنت وحاول مرة أخرى.');
    case 'booking_is_final': return t('This booking is over or already cancelled.', 'انتهى هذا الحجز أو أُلغي بالفعل.');
    case 'already_decided': case 'transfer_not_waiting': case 'login_change_not_open': return t('Somebody already decided this one.', 'تم اتخاذ القرار في هذا الطلب بالفعل.');
    case 'already_has_access': return t('This person already has access to this apartment.', 'هذا الشخص لديه صلاحية لهذه الشقة بالفعل.');
    case 'already_rented': return t('This apartment already has a tenant. End that rental first.', 'هذه الشقة مؤجرة بالفعل. أنهِ الإيجار الحالي أولًا.');
    case 'account_deleted': return t('This person deleted their account.', 'حذف هذا الشخص حسابه.');
    case 'moved_out': case 'residency_not_open': return t("This person doesn't live here anymore.", 'لم يعد هذا الشخص يسكن هنا.');
    case 'owners_must_accept': return t('All owners must accept in the app first.', 'يجب أن يوافق جميع الملاك في التطبيق أولًا.');
    case 'fees_unpaid': return t('Fees are still unpaid. They must be paid before the sale.', 'توجد رسوم غير مدفوعة. يجب سدادها قبل البيع.');
    case 'more_than_remaining': return t("That's more than what is left to pay.", 'المبلغ أكبر من المتبقي.');
    case 'pass_is_final': return t("This pass was used or cancelled, or its day is over.", 'تم استخدام هذا التصريح أو إلغاؤه، أو انتهى يومه.');
    case 'still_used': return t('Apartments, news or older figures still use this, so it can only be renamed.', 'لا تزال شقق أو أخبار أو أرقام سابقة مرتبطة به، فيمكن تغيير اسمه فقط.');
    case 'too_many_lines': return t('More than 20,000 lines. Choose fewer days.', 'أكثر من 20,000 سطر. اختر أيامًا أقل.');
    case 'too_many_questions': return t('100 questions at most.', 'الحد الأقصى 100 سؤال.');
    case 'file_not_table': return t("This file can't be read. Save it as .xlsx or .csv and choose it again.", 'تعذرت قراءة الملف. احفظه بصيغة ‎.xlsx أو ‎.csv ثم اختره مرة أخرى.');
    case 'file_no_titles': return t('The first row must have the titles: Apartment, Area, Type, Owner, Mobile number.', 'يجب أن يحتوي الصف الأول على العناوين: الشقة، المنطقة، النوع، المالك، رقم الموبايل.');
    case 'file_empty': return t('There are no apartments in this file.', 'لا توجد شقق في هذا الملف.');
    case 'file_too_long': return t('2,000 apartments at most in one file.', 'الحد الأقصى 2,000 شقة في الملف الواحد.');
    case 'reason_needed': return t('Choose a reason.', 'اختر السبب.');
    case 'choose_a_technician': return t('Choose a technician first.', 'اختر فنيًا أولًا.');
    case 'request_is_closed': return t('This request is already closed.', 'هذا الطلب مغلق بالفعل.');
    case 'not_yourself': return t("You can't change your own access.", 'لا يمكنك تغيير صلاحياتك بنفسك.');
    case 'stronger_than_you': return t('This person can do more than you, so you can\'t change their access.', 'صلاحيات هذا الشخص أعلى من صلاحياتك، فلا يمكنك تغييرها.');
    case 'role_is_stronger_than_yours': return t("You can't give more than you have yourself.", 'لا يمكنك منح صلاحيات أكثر مما لديك.');
    case 'not_invited': return t('This person has already joined.', 'انضم هذا الشخص بالفعل.');
    case 'already_exists': return t('This already exists.', 'هذا موجود بالفعل.');
    case 'not_allowed': return t("You don't have permission for this. Ask your manager.", 'ليست لديك صلاحية لهذا. اطلبها من مديرك.');
    case 'not_found': case 'unit_not_found': return t("This isn't there anymore.", 'هذا لم يعد موجودًا.');
    case 'wrong_password': return t('The email or the password is wrong.', 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    case 'too_many_passwords': return t('Too many tries. Wait 15 minutes, or choose a new password.', 'محاولات كثيرة. انتظر 15 دقيقة أو اختر كلمة مرور جديدة.');
    case 'wrong_code': return t("This code isn't right. Wait for the next one in the app and type that.", 'الرمز غير صحيح. انتظر الرمز التالي في التطبيق واكتبه.');
    case 'too_many_codes': return t('Too many wrong codes. Wait 15 minutes and sign in again.', 'رموز خاطئة كثيرة. انتظر 15 دقيقة ثم سجّل الدخول مرة أخرى.');
    case 'sign_in_again': return t('This took too long, or something changed. Start again with your password.', 'انتهى الوقت أو تغيّر شيء. ابدأ من جديد بكلمة المرور.');
    case 'too_many_requests': return t('Too fast. Wait a minute and try again.', 'طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.');
    case 'password_too_easy': return t('This password is easy to guess. Choose another one.', 'كلمة المرور سهلة التخمين. اختر غيرها.');
    case 'link_expired': return t('This link was already used or is too old. Ask for a new one.', 'تم استخدام هذا الرابط أو انتهت مدته. اطلب رابطًا جديدًا.');
    case 'file_type_not_allowed': case 'file_damaged': return t('Choose a JPEG or PNG photo.', 'اختر صورة JPEG أو PNG.');
    case 'too_large': return t('The photo is too big. 15 MB at most.', 'الصورة كبيرة جدًا. الحد الأقصى 15 ميجابايت.');
    case 'not_valid': return t('Check what you typed and try again.', 'راجع ما كتبته وحاول مرة أخرى.');
    default: return t('Something went wrong. Try again.', 'حدث خطأ. حاول مرة أخرى.');
  }
}
