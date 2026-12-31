export type Page = 'access_requests' | 'profile_changes' | 'household' | 'units' | 'maintenance' | 'facilities' | 'news' | 'settings' | 'team' | 'fees' | 'add_facilities' | 'add_employees'
  | 'analytics' | 'gate_entries' | 'guest_passes' | 'activity_log';
export type Can = Partial<Record<Page, 1 | 2>>;
export interface Named { id: number; name: string }
export interface Reason { code: string; flow: 'access' | 'transfer' | 'profile' | 'household' | 'pass' | 'booking' | 'post'; label_en: string; label_ar: string }
export interface Me {
  me: { id: number; full_name: string; job_title: string | null; email: string; mobile: string | null; photo_file_id: number | null; role_en: string | null; role_ar: string | null; language: 'en' | 'ar'; theme: 'system' | 'light' | 'dark' };
  compound: { id: number; name: string; currency: string; timezone: string; today: string };
  can: Can; waiting: Partial<Record<Page, number>>; unread: number;
  areas: Named[]; unit_types: Named[]; gates: Named[]; reasons: Reason[];
}
export type Status = 'waiting' | 'document_needed' | 'approved' | 'rejected' | 'cancelled';
export interface Decided { status: Status; note: string | null; created_at: string; decided_at: string | null; decided_by: string | null; reason_en: string | null; reason_ar: string | null }

export interface AccessRow { id: number; unit_number: string; role: Role; full_name: string; status: Status; created_at: string; decided_at: string | null; mobile: string | null; needed_document: DocumentKind | null; documents: DocumentKind[] }
export type Role = 'owner' | 'tenant' | 'household';
export type DocumentKind = 'ownership_contract' | 'rental_contract' | 'id_card_front' | 'id_card_back';
export interface Unit { id: number; number: string; area: string; type: string; owner_name: string | null; owner_mobile?: string | null; status: 'owner_lives' | 'rented' | 'empty'; people_count: number }
export interface AccessRequest extends Omit<AccessRow, 'documents'>, Decided {
  created_at: string; status: Status; decided_at: string | null; rental_ends_on: string | null; mobile_proven: boolean; unit: Unit | null;
  people: { full_name: string; role: Role }[]; documents: { file_id: number; kind: DocumentKind; created_at: string; content_type: string }[];
  history: { event: string; note: string | null; created_at: string; by: string | null }[];
}
export interface Transfer extends Decided {
  id: number; unit: string; buyer_name: string; buyer_mobile: string; buyer_email: string | null; contract_file_id: number | null; buyer_id_file_id: number | null;
  owners: { name: string; accepted: boolean }[] | null; unpaid: string;
}
export type Change = 'name' | 'mobile' | 'email' | 'photo' | 'relationship' | 'pass_access' | 'new_member';
export interface ProfileChange extends Decided { id: number; field: Change; old_value: string | null; new_value: string | null; new_file_id: number | null; unit: string; name: string | null; mobile: string | null; role: Role | null; photo_file_id: number | null }
export interface HouseholdRequest extends Decided {
  id: number; kind: Change; old_value: string | null; new_value: string | null; new_can_create_passes: boolean | null; new_file_id: number | null; unit: string; name: string;
  relationship: string | null; contract_mobile: string | null; can_create_passes: boolean; photo_file_id: number | null; asked_by: string | null;
}
export interface LoginChange { id: number; old_mobile: string; new_mobile: string; id_file_id: number | null; apply_after: string | null; created_at: string; name: string | null }

export type FeeState = 'unpaid' | 'part_paid' | 'paid';
export interface Fee { id: number; unit: string; owner_name: string | null; owner: string | null; amount: string; paid: string; remaining: string; due_on: string; state: FeeState }
export interface FeeMonth { totals: { bills: number; paid_bills: number; billed: string; paid: string; remaining: string }; types: { id: number; name: string; monthly_fee: string | null }[]; fees: Fee[] }
export interface FeeDetail extends Omit<Fee, 'owner' | 'owner_name'> {
  month: string; others: { id: number; month: string; remaining: string }[];
  payments: { id: number; receipt_no: number; amount: string; method: string; status: 'succeeded' | 'refunded'; paid_at: string; by: string | null }[];
}
export type PostKind = 'announcement' | 'event' | 'mall_news' | 'neighbour';
export interface Post {
  id: number; kind: PostKind; status: 'draft' | 'scheduled' | 'waiting' | 'published' | 'rejected' | 'hidden'; title_en: string | null; title_ar: string | null; body_en: string | null; body_ar: string | null;
  photo_file_id: number | null; area_id: number | null; event_at: string | null; publish_at: string | null; published_at: string | null; send_notification: boolean; created_at: string; note: string | null;
  staff: string | null; resident: string | null; unit: string | null; reason_en: string | null; reason_ar: string | null;
}
export interface FacilityFields {
  name_en: string; name_ar: string; mode: 'whole' | 'shared'; capacity: number; max_per_booking: number; max_per_unit_day: number | null; book_days_ahead: number;
  /** The session starts of each weekday, '0' = Sunday. A day that isn't there is closed. */
  session_minutes: number; hours: Record<string, string[]>; photo_file_id: number | null; is_on: boolean;
}
export interface Facility extends FacilityFields { id: number; today: number }
export interface FacilityHour { start_time: string; minutes: number; /** places used by earlier bookings at a time that touches this one */ taken_beside: number; closed: boolean; used: number; capacity: number; over: boolean; bookings: { id: number; no: number; unit: string; people: number; name: string | null }[] | null }

export type Skill = 'air_conditioning' | 'plumbing' | 'electrical' | 'doors_locks' | 'carpentry' | 'painting' | 'other';
export interface JobRow {
  id: number; request_no: number; category: Skill; title: string | null; description: string; status: 'received' | 'in_progress' | 'closed'; rating: number | null; created_at: string; closed_at: string | null;
  technician_id: number | null; technician: string | null; unit: string; resident: string | null;
}
export interface JobList { counts: { received: number; in_progress: number }; jobs: JobRow[] }
export interface Job extends JobRow {
  area: string; mobile: string | null; photos: number[]; history: { event: string; created_at: string; by: string | null }[];
  technicians: { id: number; full_name: string; skilled: boolean; open: number }[];
}
export interface Person {
  id: number; kind: 'office' | 'technician'; status: 'invited' | 'active' | 'stopped'; full_name: string; job_title: string | null; email: string | null; mobile: string | null;
  role_id: number | null; role_en: string | null; role_ar: string | null; last_sign_in_at: string | null; second_step: boolean; skills: Skill[]; can: Can | null;
}
export interface RoleInfo { id: number; name_en: string; name_ar: string; can: Can | null }
export interface DayCount { day: string; n: number }
export interface WaitingItem { kind: 'access' | 'transfer' | 'profile' | 'household' | 'number'; id: number; name: string | null; unit: string | null; what: string | null; created_at: string }
/** Each part is there only for somebody who may open its page. */
export interface Overview {
  waiting?: WaitingItem[]; late?: number; waiting_week?: DayCount[]; jobs?: { open: number; nobody: number; oldest_nobody: string | null; week: DayCount[] }; technicians?: { id: number; full_name: string; open: number; skills: Skill[] }[];
  guests?: { today: number; arrived: number; week: DayCount[] }; entries?: { today: { hour: number; gate_id: number; kind: 'resident' | 'guest'; n: number }[]; before: { day: string; hour: number; n: number }[]; week: DayCount[] };
  fees?: { billed: string; paid: string; unpaid_bills: number }; bookings?: { id: number; start_time: string; people: number; unit: string; name_en: string; name_ar: string }[];
}

export type UnitStatus = Unit['status'];
export interface ApartmentRow { id: number; number: string; area: string; type: string; status: UnitStatus; people_count: number; owner_name: string | null; name: string | null; mobile: string | null; role: Role | null; joined: boolean; rental_ends_on: string | null }
export interface ApartmentList { counts: { status: UnitStatus; n: number; people: number }[]; apartments: ApartmentRow[] }
export interface Resident { id: number; role: Role; relationship: string | null; full_name: string; contract_mobile: string; email: string | null; photo_file_id: number | null; can_create_passes: boolean; joined: boolean; side: 'owner' | 'tenant' }
export interface Apartment {
  id: number; number: string; area_id: number; area: string; unit_type_id: number; type: string; daily_pass_limit: number; status: UnitStatus; people_count: number; owner_name: string | null; owner_mobile: string | null;
  people: Resident[]; rental: { id: number; started_at: string; contract_ends_on: string } | null; earlier: { id: number; kind: 'owner' | 'tenant'; started_at: string; ended_at: string; names: string | null }[];
}
export type PassStatus = 'active' | 'entered' | 'missed' | 'cancelled';
export interface PassRow { id: number; pass_no: number; guest_name: string; visit_date: string; status: PassStatus; entered_at: string | null; gate: string | null; unit: string; resident: string | null }
export interface PassList { today: { passes: number; entered: number; expected: number }; passes: PassRow[] }
export type RefuseReason = 'wrong_day' | 'already_used' | 'cancelled' | 'expired_code' | 'no_access' | 'unknown_code' | 'wrong_compound';
export interface Pass extends PassRow {
  guest_mobile: string | null; created_at: string; area: string; resident_mobile: string | null; cancelled_at: string | null; cancelled_by: string | null; cancelled_by_system: boolean | null; reason_en: string | null; reason_ar: string | null;
  note: string | null; can_cancel: boolean; scans: { occurred_at: string; accepted: boolean; reject_reason: RefuseReason | null; gate: string }[];
}
export interface Entry { id: number; cursor: string; occurred_at: string; kind: 'resident' | 'guest'; accepted: boolean; reject_reason: RefuseReason | null; person_name: string; unit: string | null; gate: string; guest_pass_id: number | null }
export interface EntryList { day: string; counts: { residents: number; guests: number; refused: number }; entries: Entry[] }
export type LogSection = 'approvals' | 'units' | 'maintenance' | 'news' | 'settings_team' | 'facilities' | 'gate' | 'platform';
export interface LogLine { id: number; cursor: string; created_at: string; section: LogSection; action: string; about: string; name: string | null; by_gatex: boolean }
export type Alert = 'new_request' | 'late_review' | 'no_technician' | 'neighbour_post' | 'gate_problem' | 'rental_ending' | 'login_change';
export interface Notice { id: number; alert: Alert; title: string; link: string | null; read_at: string | null; created_at: string }
export interface OfficeDay { open: boolean; from: string; to: string }
export interface HelpQuestion { id: number; question_en: string; question_ar: string; answer_en: string; answer_ar: string }
export interface Settings {
  compound: { office_phone: string | null; office_address: string | null; security_phone: string | null; email: string | null; office_hours: Partial<OfficeDay>[] | null; fee_due_day: number };
  areas: (Named & { units: number })[]; gates: Named[]; types: (Named & { daily_pass_limit: number; units: number })[]; questions: HelpQuestion[];
}
export type Topic = 'gate' | 'approvals' | 'maintenance' | 'facilities' | 'residents';
interface Period { from: string; to: string; bucket: 'day' | 'month' }
export interface Count extends Named { n: number }
export interface HeatCell { dow: number; hour: number; n: number }
interface Decisions { received: number; approved: number; rejected: number; hours: number | null; late: number }
interface Repairs { received: number; days: number | null; rating: number | null }
interface Booked { booked: number; people: number; cancelled: number; units: number }
export interface GateFigures extends Period { now: EntryList['counts']; before: EntryList['counts']; passes: { missed: number; over: number }; passes_before: { missed: number; over: number }; points: { day: string; residents: number; guests: number }[]; gates: Count[]; areas: Count[]; heat: HeatCell[] }
export interface ApprovalFigures extends Period { now: Decisions; before: Decisions; points: { day: string; n: number }[]; types: (Decisions & { type: 'access' | 'transfer' | 'profile' | 'household' })[]; speed: { step: number; n: number }[]; reasons: { label_en: string; label_ar: string; n: number }[] }
export interface MaintenanceFigures extends Period { now: Repairs; before: Repairs; open: number; points: { day: string; n: number }[]; areas: Count[]; categories: { category: Skill; n: number }[]; technicians: (Named & { closed: number; days: number | null; rating: number | null; open: number })[] }
export interface FacilityFigures extends Period { now: Booked; before: Booked; points: { day: string; n: number }[]; facilities: { id: number; name_en: string; name_ar: string; n: number; cancelled: number }[]; heat: HeatCell[] }
export interface ResidentFigures extends Period {
  points: { day: string; occupied: number; using_app: number }[]; now: { units: number; owner_lives: number; rented: number; empty: number; people: number }; ending: number; sizes: { people: number; n: number }[];
  areas: (Named & { units: number; owner_lives: number; rented: number; empty: number; using_app: number; residents: number })[];
}

interface Happened<Row> { n: number; rows: Row[] }
interface Ask { kind: Exclude<WaitingItem['kind'], 'number'>; id: number; name: string | null; what: string | null; status: Status; created_at: string }
/** Everything about one apartment: the latest five of each, for the pages somebody may open. */
export interface ApartmentActivity {
  requests?: Happened<Ask>; changes?: Happened<Ask>; household?: Happened<Ask>; maintenance?: Happened<{ id: number; name: string; what: Skill; status: JobRow['status']; created_at: string }>;
  bookings?: Happened<{ id: number; name_en: string; name_ar: string; day: string; start_time: string; status: BookingStatus }>; passes?: Happened<{ id: number; name: string; day: string; status: PassStatus }>;
  entries?: Happened<{ id: number; name: string; what: Entry['kind']; accepted: boolean; gate: string; created_at: string }>;
}
type BookingStatus = 'booked' | 'cancelled';
export interface Booking {
  id: number; booking_no: number; facility_id: number; name_en: string; name_ar: string; mode: 'whole' | 'shared'; day: string; start_time: string; minutes: number; people: number; status: BookingStatus; note: string | null; created_at: string; cancelled_at: string | null;
  cancelled_by: string | null; unit_id: number; unit: string; resident: string | null; mobile: string | null; reason_en: string | null; reason_ar: string | null; can_cancel: boolean;
  others: { id: number; day: string; start_time: string; name_en: string; name_ar: string }[];
}
