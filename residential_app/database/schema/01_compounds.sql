-- Compounds and their settings. Every other business table carries compound_id.
-- Pattern used throughout: parents have UNIQUE (compound_id, id) and children
-- reference both columns, so a row can never point into another compound.

-- setup: only GateX admins and its management see it. live: residents can use it.
-- stopped: it left GateX. Its employees are signed out and nobody can create anything.
CREATE TYPE compound_status AS ENUM ('setup','live','stopped');

CREATE TABLE compounds (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL,
  status         compound_status NOT NULL DEFAULT 'setup',
  timezone       text NOT NULL DEFAULT 'Africa/Cairo',
  currency       char(3) NOT NULL DEFAULT 'EGP',
  office_phone   text,
  office_address text,                        -- 'Building A', shown on the payments screen
  fee_due_day    smallint NOT NULL DEFAULT 10 CHECK (fee_due_day BETWEEN 1 AND 28),
  security_phone text,
  email          text,
  -- 7 items, Sunday first: [{"open":true,"from":"09:00","to":"17:00"}, ...]
  -- Only shown to people, never searched. The API checks that "to" is after "from".
  office_hours   jsonb CHECK (jsonb_typeof(office_hours) = 'array' AND jsonb_array_length(office_hours) = 7),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE areas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id bigint NOT NULL REFERENCES compounds,
  name        text NOT NULL,
  sort_order  smallint NOT NULL DEFAULT 0,
  UNIQUE (compound_id, id)
);
CREATE UNIQUE INDEX areas_name_uq ON areas (compound_id, lower(name));

CREATE TABLE unit_types (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id      bigint NOT NULL REFERENCES compounds,
  name             text NOT NULL,
  daily_pass_limit smallint NOT NULL CHECK (daily_pass_limit BETWEEN 0 AND 500),
  monthly_fee      numeric(12,2) CHECK (monthly_fee > 0),    -- empty = no fee is billed
  UNIQUE (compound_id, id)
);
CREATE UNIQUE INDEX unit_types_name_uq ON unit_types (compound_id, lower(name));

CREATE TABLE gates (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id bigint NOT NULL REFERENCES compounds,
  name        text NOT NULL,
  removed_at  timestamptz,                    -- old entries keep pointing at it
  UNIQUE (compound_id, id)
);
CREATE UNIQUE INDEX gates_name_uq ON gates (compound_id, lower(name)) WHERE removed_at IS NULL;

CREATE TABLE help_questions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id bigint NOT NULL REFERENCES compounds,
  question_en text NOT NULL,
  question_ar text NOT NULL,
  answer_en   text NOT NULL,
  answer_ar   text NOT NULL,
  sort_order  smallint NOT NULL DEFAULT 0
);
CREATE INDEX help_questions_list_ix ON help_questions (compound_id, sort_order);

-- Uploaded files. The bytes live in private object storage, never in Postgres.
CREATE TABLE files (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  storage_key  text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp','image/heic','application/pdf')),  -- no SVG or HTML: they can carry scripts
  size_bytes   integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 15728640),   -- 15 MB
  uploaded_by_user_id  bigint,                -- foreign keys added in 02
  uploaded_by_staff_id bigint,
  uploaded_by_admin_id bigint,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Fixed reasons management picks when it rejects or cancels something.
-- A table, so analytics can group by reason and the text can be translated.
CREATE TABLE decision_reasons (
  code     text PRIMARY KEY,
  flow     text NOT NULL CHECK (flow IN ('access','transfer','profile','household','pass','booking','post')),
  label_en text NOT NULL,
  label_ar text NOT NULL
);
INSERT INTO decision_reasons (code, flow, label_en, label_ar) VALUES
  ('access.unreadable',      'access',    'Document isn''t readable', 'المستند غير واضح'),
  ('access.wrong_unit',      'access',    'Contract isn''t for this apartment', 'العقد لا يخص هذه الشقة'),
  ('access.name_mismatch',   'access',    'Name doesn''t match the contract', 'الاسم لا يطابق العقد'),
  ('transfer.unreadable',    'transfer',  'Document isn''t readable', 'المستند غير واضح'),
  ('transfer.mismatch',      'transfer',  'Buyer''s details don''t match the contract', 'بيانات المشتري لا تطابق العقد'),
  ('profile.photo_unclear',  'profile',   'Photo doesn''t show the face clearly', 'الوجه غير واضح في الصورة'),
  ('profile.mismatch',       'profile',   'Doesn''t match the contract', 'لا يطابق العقد'),
  ('profile.unconfirmed',    'profile',   'Couldn''t confirm this change', 'لم نتمكن من تأكيد هذا التغيير'),
  ('household.number_used',  'household', 'Number is used by another resident', 'الرقم مستخدم لدى ساكن آخر'),
  ('household.name_mismatch','household', 'Name doesn''t match the ID card', 'الاسم لا يطابق بطاقة الهوية'),
  ('household.photo_unclear','household', 'Photo doesn''t show the face clearly', 'الوجه غير واضح في الصورة'),
  ('household.needs_document','household','Management needs a document for this change', 'تحتاج الإدارة إلى مستند لهذا التغيير'),
  ('household.unconfirmed',  'household', 'Couldn''t confirm this change', 'لم نتمكن من تأكيد هذا التغيير'),
  ('pass.resident_asked',    'pass',      'The resident asked for it', 'بناءً على طلب الساكن'),
  ('pass.security',          'pass',      'Security reason', 'سبب أمني'),
  ('pass.mistake',           'pass',      'Made by mistake', 'تم إنشاؤه بالخطأ'),
  ('pass.member_removed',    'pass',      'The person who made it was removed', 'تمت إزالة الشخص الذي أنشأه'),
  ('pass.not_allowed',       'pass',      'The person who made it can no longer make passes', 'لم يعد مسموحًا لمن أنشأه بإنشاء تصاريح'),
  ('pass.moved_out',         'pass',      'The residents moved out', 'انتقل السكان من الشقة'),
  ('booking.moved_out',      'booking',   'The residents moved out', 'انتقل السكان من الشقة'),
  ('booking.repairs',        'booking',   'Closed for repairs', 'مغلق للصيانة'),
  ('booking.cleaning',       'booking',   'Closed for cleaning', 'مغلق للتنظيف'),
  ('booking.private_event',  'booking',   'Private event', 'مناسبة خاصة'),
  ('post.not_suitable',      'post',      'Not suitable for the community', 'غير مناسب للمجتمع'),
  ('post.private_details',   'post',      'Shares private details', 'يحتوي على بيانات خاصة'),
  ('post.duplicate',         'post',      'Already posted', 'منشور من قبل');
