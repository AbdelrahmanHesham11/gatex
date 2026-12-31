import type { useLook } from './language';
import type { Alert, Change, DocumentKind, LogSection, Page, PassStatus, PostKind, RefuseReason, Role, Skill, Status, UnitStatus } from './types';

type T = ReturnType<typeof useLook>['t'];
export const roleName = (r: Role, t: T) => ({ owner: t('Owner', 'مالك'), tenant: t('Tenant', 'مستأجر'), household: t('Household member', 'فرد من الأسرة') })[r];
export const documentName = (d: DocumentKind, t: T) => ({
  ownership_contract: t('Ownership contract', 'عقد الملكية'), rental_contract: t('Rental contract', 'عقد الإيجار'), id_card_front: t('ID card, front', 'البطاقة، الوجه الأمامي'), id_card_back: t('ID card, back', 'البطاقة، الوجه الخلفي'),
})[d];
export const statusTag = (s: Status, t: T) => ({
  waiting: ['copper', t('Waiting', 'قيد الانتظار')], document_needed: ['warn', t('Document needed', 'مطلوب مستند')], approved: ['good', t('Approved', 'مقبول')], rejected: ['bad', t('Rejected', 'مرفوض')], cancelled: [undefined, t('Cancelled', 'ملغى')],
} as const)[s];
export const changeName = (c: Change, t: T) => ({
  name: t('Name', 'الاسم'), mobile: t('Contact number', 'رقم التواصل'), email: t('Email', 'البريد الإلكتروني'), photo: t('Photo', 'الصورة'), relationship: t('Relationship', 'صلة القرابة'),
  pass_access: t('Guest passes', 'تصاريح الزوار'), new_member: t('New member', 'فرد جديد'),
})[c];
export const relationName = (r: string | null, t: T) => ({ family: t('Family', 'عائلة'), domestic_staff: t('Domestic staff', 'عمالة منزلية'), driver: t('Driver', 'سائق') })[r ?? ''] ?? r;
export const skillName = (s: Skill, t: T) => ({
  air_conditioning: t('Air conditioning', 'التكييف'), plumbing: t('Plumbing', 'السباكة'), electrical: t('Electrical', 'الكهرباء'), doors_locks: t('Doors and locks', 'الأبواب والأقفال'),
  carpentry: t('Carpentry', 'النجارة'), painting: t('Painting', 'الدهانات'), other: t('Other', 'أخرى'),
})[s];
export const SKILLS: Skill[] = ['air_conditioning', 'plumbing', 'electrical', 'doors_locks', 'carpentry', 'painting', 'other'];
export const postKindName = (k: PostKind, t: T) => ({ announcement: t('Announcement', 'إعلان'), event: t('Event', 'فعالية'), mall_news: t('Mall news', 'أخبار المول'), neighbour: t("Neighbour's post", 'منشور جار') })[k];
export const eventName = (e: string, t: T) => ({
  sent: t('Sent', 'تم الإرسال'), document_asked: t('Asked for a document', 'طُلب مستند'), document_sent: t('Document sent', 'أُرسل المستند'), approved: t('Approved', 'تم القبول'), rejected: t('Rejected', 'تم الرفض'), cancelled: t('Cancelled', 'أُلغي'),
  assigned: t('Technician assigned', 'تم تعيين فني'), in_progress: t('Work started', 'بدأ العمل'), closed: t('Closed', 'أُغلق'), rated: t('Rated', 'تم التقييم'),
})[e] ?? e;
export const pageName = (p: Page, t: T) => ({
  access_requests: t('Apartment requests', 'طلبات الشقق'), profile_changes: t('Profile changes', 'تعديلات الملفات'), household: t('Household members', 'أفراد الأسرة'), units: t('Units and residents', 'الوحدات والسكان'),
  maintenance: t('Maintenance', 'الصيانة'), facilities: t('Facilities', 'المرافق'), add_facilities: t('Add facilities', 'إضافة مرافق'), news: t('News and community', 'الأخبار والمجتمع'), fees: t('Fees and payments', 'الرسوم والمدفوعات'),
  gate_entries: t('Gate entries', 'سجل البوابات'), guest_passes: t('Guest passes', 'تصاريح الزوار'), analytics: t('Analytics', 'التحليلات'), activity_log: t('Activity log', 'سجل النشاط'), settings: t('Compound settings', 'إعدادات الكمبوند'),
  team: t('Team and permissions', 'الفريق والصلاحيات'), add_employees: t('Add employees', 'إضافة موظفين'),
})[p];
export const unitStatusTag = (s: UnitStatus, t: T) => ({ owner_lives: ['good', t('Owner lives here', 'يسكنها المالك')], rented: ['copper', t('Rented', 'مؤجرة')], empty: [undefined, t('Empty', 'خالية')] } as const)[s];
export const passStatusTag = (s: PassStatus, t: T, coming?: boolean): readonly ['good' | 'warn' | 'bad' | 'copper' | undefined, string] => (({
  active: [coming ? undefined : 'copper', coming ? t('Upcoming', 'قادم') : t('Expected', 'متوقع')], entered: ['good', t('Entered', 'دخل')], missed: ['warn', t("Didn't come", 'لم يحضر')], cancelled: ['bad', t('Cancelled', 'ملغى')],
} as const)[s]);
export const refusedWhy = (r: RefuseReason, t: T) => ({
  wrong_day: t('The pass is for another day', 'التصريح ليوم آخر'), already_used: t('The pass was already used', 'استُخدم التصريح من قبل'), cancelled: t('The pass was cancelled', 'التصريح ملغى'), expired_code: t('The code was too old', 'انتهت مدة الرمز'),
  no_access: t("This person doesn't have access", 'هذا الشخص ليس لديه صلاحية'), unknown_code: t('Unknown code', 'رمز غير معروف'), wrong_compound: t('A code of another compound', 'رمز لكمبوند آخر'),
})[r];
export const sectionName = (s: LogSection, t: T) => ({
  approvals: t('Approvals', 'الموافقات'), units: t('Units and fees', 'الوحدات والرسوم'), maintenance: t('Maintenance', 'الصيانة'), news: t('News', 'الأخبار'), settings_team: t('Settings and team', 'الإعدادات والفريق'), facilities: t('Facilities', 'المرافق'),
  gate: t('Gate and passes', 'البوابة والتصاريح'), platform: 'GateX',
})[s];
export const alertName = (a: Alert, t: T) => ({
  new_request: [t('New requests', 'الطلبات الجديدة'), t('Somebody asks for an apartment, a change or a repair', 'طلب شقة أو تعديل بيانات أو صيانة')],
  late_review: [t('Waiting too long', 'انتظار طويل'), t('A request has waited 24 hours', 'طلب ينتظر منذ 24 ساعة')],
  no_technician: [t('No technician', 'بدون فني'), t('A repair has waited 4 hours without a technician', 'طلب صيانة بلا فني منذ 4 ساعات')],
  neighbour_post: [t("Neighbours' posts", 'منشورات الجيران'), t('A post is waiting to be checked', 'منشور ينتظر المراجعة')],
  gate_problem: [t('Gate problems', 'مشكلات البوابة'), t('Five scans were refused at one gate within 10 minutes', 'رُفض خمسة رموز على بوابة واحدة خلال 10 دقائق')],
  rental_ending: [t('Rentals ending', 'إيجارات تنتهي'), t('30 days before a rental ends', 'قبل نهاية الإيجار بـ 30 يومًا')],
  login_change: [t('Sign-in numbers', 'أرقام الدخول'), t("A resident's sign-in number will change", 'سيتغير رقم دخول أحد السكان')],
} as const)[a];
/** The log is kept in English. These are its Arabic words; one that isn't here is shown as it is. */
const ACTIONS: Record<string, string> = {
  'Changed their name': 'غيّر اسمه', 'Cancelled a booking': 'ألغى حجزًا',
  'Opened a contract': 'فتح عقدًا', 'Opened an ID card': 'فتح بطاقة هوية',
  'Approved an apartment request': 'قبل طلب شقة', 'Rejected an apartment request': 'رفض طلب شقة', 'Asked for a document': 'طلب مستندًا', 'Approved a transfer': 'قبل نقل ملكية', 'Rejected a transfer': 'رفض نقل ملكية',
  'Approved a new name': 'قبل اسمًا جديدًا', 'Approved a new mobile': 'قبل رقم تواصل جديدًا', 'Approved a new email': 'قبل بريدًا جديدًا', 'Approved a new photo': 'قبل صورة جديدة',
  'Rejected a new name': 'رفض اسمًا جديدًا', 'Rejected a new mobile': 'رفض رقم تواصل جديدًا', 'Rejected a new email': 'رفض بريدًا جديدًا', 'Rejected a new photo': 'رفض صورة جديدة',
  'Approved a household change': 'قبل تعديلًا للأسرة', 'Rejected a household change': 'رفض تعديلًا للأسرة', 'Approved a new sign-in number': 'قبل رقم دخول جديدًا', 'Stopped a new sign-in number': 'أوقف رقم دخول جديدًا',
  'Added an apartment': 'أضاف شقة', 'Changed an apartment': 'عدّل شقة', 'Removed an apartment': 'أزال شقة', 'Imported apartments': 'استورد شققًا من ملف', 'Added an owner': 'أضاف مالكًا', 'Started a rental': 'بدأ إيجارًا', 'Ended a rental': 'أنهى إيجارًا',
  'Changed the end of a rental': 'غيّر نهاية إيجار', 'Removed a person': 'أزال شخصًا', 'Changed the monthly fee': 'غيّر الرسوم الشهرية', 'Recorded a payment': 'سجّل دفعة', 'Returned a payment': 'أرجع دفعة',
  'Assigned a technician': 'عيّن فنيًا', 'Started a request': 'بدأ طلب صيانة', 'Closed a request': 'أغلق طلب صيانة', 'Changed a post': 'عدّل منشورًا', 'Published a post': 'نشر منشورًا', 'Scheduled a post': 'جدول منشورًا', 'Saved a draft': 'حفظ مسودة',
  "Published a neighbour's post": 'نشر منشور جار', "Rejected a neighbour's post": 'رفض منشور جار', 'Hid a post': 'أخفى منشورًا', 'Added a facility': 'أضاف مرفقًا', 'Changed a facility': 'عدّل مرفقًا', 'Opened an hour': 'فتح موعدًا', 'Closed an hour': 'أغلق موعدًا',
  'Reset the sign-in codes': 'أعاد ضبط رموز دخول موظف', 'Added an employee': 'أضاف موظفًا', 'Stopped access': 'أوقف دخول موظف', 'Gave access back': 'أعاد دخول موظف', "Changed a technician's work": 'غيّر تخصص فني',
  'Changed the contact details': 'غيّر بيانات التواصل', 'Changed the office hours': 'غيّر مواعيد المكتب', 'Changed the day fees are due': 'غيّر موعد استحقاق الرسوم', 'Added an area': 'أضاف منطقة', 'Renamed an area': 'غيّر اسم منطقة', 'Removed an area': 'أزال منطقة',
  'Added a gate': 'أضاف بوابة', 'Renamed a gate': 'غيّر اسم بوابة', 'Removed a gate': 'أزال بوابة', 'Added an apartment type': 'أضاف نوع شقق', 'Changed an apartment type': 'عدّل نوع شقق', 'Removed an apartment type': 'أزال نوع شقق',
  'Added a help question': 'أضاف سؤال مساعدة', 'Changed a help question': 'عدّل سؤال مساعدة', 'Removed a help question': 'أزال سؤال مساعدة', 'Cancelled a guest pass': 'ألغى تصريح زيارة', 'Exported gate entries': 'نزّل سجل البوابات', 'Exported the activity log': 'نزّل سجل النشاط', 'Added a compound': 'أضاف الكمبوند',
};
export function actionName(action: string, t: T): string {
  const page = action.match(/^Changed the permission (\w+)$/)?.[1], role = action.match(/^Changed a role to (.+)$/)?.[1];
  if (page) return t(`Changed the permission for ${pageName(page as Page, t) ?? page}`, `غيّر صلاحية ${pageName(page as Page, t) ?? page}`);
  if (role) return t(action, `غيّر الدور إلى ${role}`);
  return t(action, ACTIONS[action] ?? action);
}
