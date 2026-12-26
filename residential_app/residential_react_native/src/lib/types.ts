export type Role = 'owner' | 'tenant' | 'household';
export const relationships = ['family', 'domestic_staff', 'driver'] as const;
export type Relationship = (typeof relationships)[number];
export type RequestStatus = 'waiting' | 'document_needed' | 'approved' | 'rejected' | 'cancelled';
interface Reason { reason_en: string | null; reason_ar: string | null }

export interface MyUnit {
  member_id: number; unit_id: number; number: string; compound_id: number; compound: string; role: Role;
  relationship: Relationship | null; status: 'active' | 'waiting'; full_name: string; can_create_passes: boolean;
}
export interface Me {
  id: number; mobile: string; language: 'en' | 'ar'; theme: 'system' | 'light' | 'dark'; current_unit_id: number | null;
  terms_accepted_at: string | null; units: MyUnit[];
}
export interface OfficeDay { open: boolean; from?: string; to?: string }
export interface Unit {
  id: number; number: string; area: string; type: string; daily_pass_limit: number; living_as: string; contract_ends_on: string | null;
  compound: { id: number; name: string; currency: string; timezone: string; office_phone: string | null; office_address: string | null;
    security_phone: string | null; email: string | null; office_hours: OfficeDay[] | null };
  me: { member_id: number; role: Role; relationship: Relationship | null; full_name: string; contract_mobile: string; email: string | null;
    photo_file_id: number | null; can_create_passes: boolean };
}

export type PostKind = 'announcement' | 'event' | 'mall_news' | 'neighbour';
export interface HomeInfo {
  unread: number;
  news: { id: number; kind: PostKind; title: string; body: string; published_at: string }[] | null;
  around: { id: number; kind: PostKind; title: string; event_at: string | null; published_at: string }[] | null;
}
type Both<K extends string> = Record<`${K}_en` | `${K}_ar`, string | null>;
export type Post = Both<'title' | 'body' | 'tag'> & {
  id: number; kind: PostKind; status: string; photo_file_id: number | null; event_at: string | null; published_at: string | null; created_at: string; read: boolean;
};
export type PostPage = Post & Both<'action_label' | 'reason'> & {
  details: { label_en: string; label_ar: string; value_en: string; value_ar: string }[]; action_url: string | null; mine: boolean; author: string | null;
};

export interface Pass {
  id: number; pass_no: number; share_code: string; guest_name: string; guest_mobile: string | null; visit_date: string;
  status: 'active' | 'entered' | 'missed' | 'cancelled'; entered_at: string | null; created_at: string; made_by_me: boolean; share_url: string;
}
export type PassPage = Pass & Reason & { unit_id: number; gate: string | null; cancelled_at: string | null };

export interface DigitalId { full_name: string; role: Role; codes: { code: string; from: string; until: string }[] }
export interface Scan { id: number; occurred_at: string; accepted: boolean; reject_reason: string | null; gate: string }

export interface Facility {
  id: number; name_en: string; name_ar: string; mode: 'whole' | 'shared'; capacity: number; max_per_booking: number;
  max_per_unit_day: number | null; book_days_ahead: number; session_minutes: number; open_weekdays: number[]; photo_file_id: number | null;
}
export interface Hour { start_time: string; places_left: number; closed: boolean; mine: boolean }
export type Booking = Reason & {
  id: number; booking_no: number; facility_id: number; name_en: string; name_ar: string; day: string; start_time: string; minutes: number; people: number;
  status: 'booked' | 'cancelled'; made_by_me: boolean;
};

export const categories = ['air_conditioning', 'plumbing', 'electrical', 'doors_locks', 'carpentry', 'painting', 'other'] as const;
export type Category = (typeof categories)[number];
export interface Job {
  id: number; request_no: number; category: Category; title: string | null; description: string; status: 'received' | 'in_progress' | 'closed';
  rating: number | null; created_at: string; closed_at: string | null; made_by_me: boolean;
}
export type JobPage = Job & { unit_id: number; technician: string | null; assigned_at: string | null; photo_file_ids: number[] | null; history: { event: string; created_at: string }[] };

export interface Notice { id: number; compound_id: number; topic: 'gate' | 'request' | 'news' | 'money' | 'profile'; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }
export interface Fee {
  id: number; month: string; amount: string | number; due_on: string; paid: string | number; remaining: string | number; state: string;
  payments: { receipt_no: number; amount: string | number; refunded: string | number; method: string; paid_at: string }[] | null;
}
export interface Question { id: number; question_en: string; question_ar: string; answer_en: string; answer_ar: string }

export type MemberChange = 'new_member' | 'pass_access' | 'photo' | 'mobile' | 'name' | 'relationship' | 'email';
export interface Member {
  id: number; role: Role; relationship: Relationship | null; status: 'active' | 'waiting' | 'rejected'; full_name: string; photo_file_id: number | null;
  can_create_passes: boolean; uses_the_app: boolean; contract_mobile: string | null; email: string | null; invite_url: string | null;
}
export type MemberRequest = Reason & { id: number; member_id: number; kind: MemberChange; new_value: string | null; new_can_create_passes: boolean | null; status: RequestStatus; created_at: string };
export interface Household { members: Member[]; requests: MemberRequest[] }

export type DocumentKind = 'ownership_contract' | 'rental_contract' | 'id_card_front' | 'id_card_back';
export interface AccessRequest { id: number; compound_id: number; unit_number: string; role: 'owner' | 'tenant'; status: RequestStatus; needed_document: DocumentKind | null; created_at: string }
export type AccessRequestPage = AccessRequest & Reason & {
  full_name: string; rental_ends_on: string | null; notify_on_approval: boolean; note: string | null; decided_at: string | null;
  documents: { file_id: number; kind: DocumentKind; created_at: string }[]; history: { event: string; note: string | null; created_at: string }[];
};
export type ProfileField = 'name' | 'mobile' | 'email' | 'photo';
export type ProfileChange = Reason & { id: number; field: ProfileField; old_value: string | null; new_value: string | null; new_file_id: number | null; status: RequestStatus; created_at: string; decided_at: string | null };
export type Transfer = Reason & { id: number; buyer_name: string; status: RequestStatus; created_at: string; decided_at: string | null; mine: boolean; owners: { name: string; me: boolean; accepted: boolean | null }[] };
export interface NumberChange { id: number; new_mobile: string; method: 'old_code' | 'id_check'; apply_after: string | null; created_at: string }
