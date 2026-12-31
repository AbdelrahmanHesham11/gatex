-- OPTIONAL. A made-up compound with a year of life in it, to look at the dashboard and to show it to people.
-- Nothing loads this by itself: only `./run.sh --sample` does. It refuses a database that already has a compound in it.
-- Dates count from today, so it always looks fresh. Run it as the owner of the database, in one transaction (psql -1).
SET client_min_messages = warning;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM compounds) THEN RAISE EXCEPTION 'This database is in use. Sample data is only for an empty one.'; END IF;
END $$;
SELECT ensure_partitions((current_date - interval '13 months')::date), setseed(0.42);

-- ---- the compound
INSERT INTO compounds (name, status, office_phone, security_phone, email, office_address, office_hours) VALUES
  ('Nakheel Gardens', 'live', '+20220000001', '+20220000002', 'office@nakheel.example', 'Building A, ground floor',
   (SELECT jsonb_agg(jsonb_build_object('open', d <> 5, 'from', '09:00', 'to', CASE WHEN d IN (4, 6) THEN '14:00' ELSE '17:00' END) ORDER BY d) FROM generate_series(0, 6) d));
INSERT INTO areas (compound_id, name, sort_order) VALUES (1, 'Zone A', 1), (1, 'Zone B', 2), (1, 'Zone C', 3), (1, 'Villas', 4);
INSERT INTO unit_types (compound_id, name, daily_pass_limit, monthly_fee) VALUES (1, 'Apartment', 10, 2000), (1, 'Duplex', 15, 3200), (1, 'Villa', 25, 5500);
INSERT INTO gates (compound_id, name) VALUES (1, 'Main gate'), (1, 'East gate'), (1, 'Service gate');
INSERT INTO help_questions (compound_id, question_en, question_ar, answer_en, answer_ar, sort_order) VALUES
  (1, 'How do I let a guest in?', 'كيف أسمح بدخول زائر؟', 'Create a guest pass and send the link. The guard scans it at the gate.', 'أنشئ تصريح زائر وأرسل الرابط. يمسحه الحارس عند البوابة.', 1),
  (1, 'Who do I call about repairs?', 'بمن أتصل للصيانة؟', 'Send a request from Maintenance. For anything urgent, call the office.', 'أرسل طلبًا من الصيانة. وللحالات العاجلة اتصل بالمكتب.', 2),
  (1, 'When are the pools open?', 'متى تفتح المسابح؟', 'Every day from 8 AM to 10 PM, except during cleaning.', 'كل يوم من 8 صباحًا إلى 10 مساءً، ما عدا وقت التنظيف.', 3);
INSERT INTO units (compound_id, area_id, unit_type_id, number, created_at)
SELECT 1, a, CASE WHEN a = 4 THEN 3 WHEN n % 6 = 0 THEN 2 ELSE 1 END, CASE a WHEN 4 THEN 'Villa ' || n ELSE chr(64 + a) || (1 + (n - 1) / 6) || '-' || lpad(n::text, 2, '0') END, now() - interval '400 days'
  FROM (VALUES (1, 24), (2, 20), (3, 18), (4, 8)) z(a, most), generate_series(1, most) n;

-- ---- the team. Nobody has a password: everybody chooses one with "Forgot your password?"
INSERT INTO staff (compound_id, kind, status, full_name, job_title, email, mobile, role_id, password_hash, last_sign_in_at) VALUES
  (1, 'office', 'active',  'Mona Adel',     'Compound manager',   'mona@nakheel.example',   '+201000009001', 1, 'none', now() - interval '20 minutes'),
  (1, 'office', 'active',  'Karim Hassan',  'Resident affairs',   'karim@nakheel.example',  '+201000009002', 2, 'none', now() - interval '3 hours'),
  (1, 'office', 'active',  'Salma Nabil',   'Maintenance lead',   'salma@nakheel.example',  '+201000009003', 3, 'none', now() - interval '1 day'),
  (1, 'office', 'invited', 'Youssef Fawzy', 'Community manager',  'youssef@nakheel.example', NULL,           4, NULL,   NULL),
  (1, 'office', 'stopped', 'Dina Samir',    'Accountant',         'dina@nakheel.example',    NULL,           5, 'none', now() - interval '50 days');
INSERT INTO staff (compound_id, kind, status, full_name, mobile, last_sign_in_at) VALUES
  (1, 'technician', 'active', 'Hany Mostafa',  '+201000009011', now() - interval '2 hours'), (1, 'technician', 'active', 'Ramy Saad',    '+201000009012', now() - interval '5 hours'),
  (1, 'technician', 'active', 'Tarek Ezzat',   '+201000009013', now() - interval '1 day'),   (1, 'technician', 'active', 'Mahmoud Reda', '+201000009014', now() - interval '2 days');
INSERT INTO staff_skills VALUES (6, 'air_conditioning'), (6, 'electrical'), (7, 'plumbing'), (8, 'carpentry'), (8, 'doors_locks'), (8, 'painting'), (9, 'plumbing'), (9, 'other');

-- ---- the residents: an owner in 58 homes, 14 of them rented out, and families
CREATE TEMP TABLE names ON COMMIT DROP AS
SELECT i AS nr, (ARRAY['Omar','Nada','Ahmed','Farah','Hassan','Laila','Khaled','Mariam','Tamer','Yara','Sherif','Heba','Adham','Rana','Wael','Nourhan'])[1 + i % 16] || ' ' ||
          (ARRAY['Fathy','Sherif','El Sayed','Mansour','Kamal','Zaki','Shaker','Barakat','Helmy','Gaber','Rashad','Lotfy','Soliman'])[1 + (i * 5) % 13] AS name FROM generate_series(1, 90) i;
INSERT INTO users (mobile, language, last_sign_in_at, created_at)
SELECT '+20100000' || lpad(i::text, 4, '0'), CASE WHEN i % 3 = 0 THEN 'ar' ELSE 'en' END::app_language, CASE WHEN i % 7 <> 0 THEN now() - random() * interval '9 days' END, now() - interval '390 days' + i * interval '4 days' FROM generate_series(1, 90) i;
SELECT count(add_owner(u.id, u.id, n.name, '+20100000' || lpad(u.id::text, 4, '0'), 1)) FROM units u JOIN names n ON n.nr = u.id WHERE u.id <= 58;
SELECT count(start_rental(58 - i, n.name, '+20100000' || lpad((58 + i)::text, 4, '0'), current_date + CASE WHEN i <= 3 THEN 6 + i * 7 ELSE 60 + i * 20 END, 2)) FROM generate_series(1, 14) i JOIN names n ON n.nr = 58 + i;
INSERT INTO unit_members (compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, relationship, can_create_passes, added_by_user_id, approved_at)
SELECT 1, m.unit_id, m.residency_id, 'household', 'active',
       CASE k WHEN 3 THEN 'Sayed' WHEN 4 THEN 'Grace' ELSE (ARRAY['Malak','Ziad','Salma','Yassin','Jana'])[1 + (m.id + k) % 5] END || ' ' || split_part(m.full_name, ' ', 2), '+2010000' || lpad((m.id * 10 + k)::text, 5, '0'),
       CASE k WHEN 3 THEN 'driver' WHEN 4 THEN 'domestic_staff' ELSE 'family' END::relationship, k < 3, m.user_id, now() - interval '100 days'
  FROM unit_members m CROSS JOIN generate_series(1, 4) k WHERE m.role IN ('owner', 'tenant') AND k <= 1 + m.id % 4 AND m.id % 5 <> 0;
UPDATE residencies SET started_at = now() - interval '380 days' + unit_id * interval '4 days';
UPDATE unit_members SET created_at = r.started_at, approved_at = r.started_at FROM residencies r WHERE r.id = residency_id;

-- ---- the past. The rules are about today, so they rest while a year is written down
ALTER TABLE guest_passes DISABLE TRIGGER USER; ALTER TABLE bookings DISABLE TRIGGER USER; ALTER TABLE maintenance_requests DISABLE TRIGGER USER; ALTER TABLE gate_entries DISABLE TRIGGER USER;
ALTER TABLE access_requests DISABLE TRIGGER USER; ALTER TABLE profile_changes DISABLE TRIGGER USER; ALTER TABLE household_requests DISABLE TRIGGER USER; ALTER TABLE service_fees DISABLE TRIGGER z_tell; ALTER TABLE payments DISABLE TRIGGER z_tell_new;

CREATE TEMP TABLE homes ON COMMIT DROP AS                              -- who really lives there
SELECT row_number() OVER (ORDER BY u.id)::int AS n, m.id AS member_id, m.unit_id, m.residency_id, m.user_id, m.full_name
  FROM units u JOIN LATERAL (SELECT * FROM unit_members WHERE unit_id = u.id AND role IN ('tenant', 'owner') ORDER BY role = 'tenant' DESC LIMIT 1) m ON true;
CREATE FUNCTION pg_temp.at(p_day date, p_hour numeric) RETURNS timestamptz LANGUAGE sql AS $$ SELECT (p_day + p_hour * interval '1 hour') AT TIME ZONE 'Africa/Cairo' $$;
-- Mornings and evenings are busy, nights are quiet
CREATE FUNCTION pg_temp.hour() RETURNS numeric LANGUAGE sql VOLATILE AS $$ SELECT (ARRAY[7,8,8,9,10,11,12,13,14,15,16,17,17,18,18,18,19,19,20,21,22,23])[1 + floor(random() * 22)::int] + random() * 0.98 $$;

INSERT INTO guest_passes (share_code, compound_id, unit_id, residency_id, created_by, guest_name, guest_mobile, visit_date, status, entered_at, entered_gate_id, cancelled_at, created_at)
SELECT encode(gen_random_bytes(18), 'hex'), 1, h.unit_id, h.residency_id, h.user_id, n.name, '+20100001' || lpad(n.nr::text, 4, '0'), day, s.status::pass_status,
       CASE s.status WHEN 'entered' THEN s.moment END, CASE s.status WHEN 'entered' THEN 1 + floor(random() * 2.2)::int END, CASE s.status WHEN 'cancelled' THEN s.moment - interval '5 hours' END, s.moment - interval '1 day'
  FROM (SELECT current_date - x.back AS day, 1 + floor(random() * 58)::int AS home, 1 + floor(random() * 90)::int AS guest, random() AS luck
          FROM generate_series(1, 364) x(back), generate_series(1, 7 + (x.back % 5) + CASE WHEN extract(dow FROM current_date - x.back) IN (4, 5) THEN 9 ELSE 0 END)) d
  JOIN homes h ON h.n = d.home JOIN names n ON n.nr = d.guest,
  LATERAL (SELECT CASE WHEN d.luck < 0.84 THEN 'entered' WHEN d.luck < 0.94 THEN 'missed' ELSE 'cancelled' END AS status, pg_temp.at(d.day, pg_temp.hour() + 0 * d.home) AS moment) s;
INSERT INTO gate_entries (occurred_at, compound_id, gate_id, unit_id, residency_id, kind, accepted, person_name, guest_pass_id)
SELECT entered_at, 1, entered_gate_id, unit_id, residency_id, 'guest', true, guest_name, id FROM guest_passes WHERE status = 'entered';
INSERT INTO gate_entries (occurred_at, compound_id, gate_id, unit_id, residency_id, kind, accepted, reject_reason, person_name, member_id)
SELECT d.moment, 1, CASE WHEN d.luck < 0.62 THEN 1 WHEN d.luck < 0.92 THEN 2 ELSE 3 END, h.unit_id, h.residency_id, 'resident', d.fine > 0.02, CASE WHEN d.fine <= 0.02 THEN 'expired_code' END, h.full_name, h.member_id
  FROM (SELECT pg_temp.at(current_date - x.back, pg_temp.hour()) AS moment, 1 + floor(random() * 58)::int AS home, random() AS luck, random() AS fine
          FROM generate_series(0, 364) x(back), generate_series(1, 52 + (365 - x.back) / 12)) d JOIN homes h ON h.n = d.home WHERE d.moment < now();
INSERT INTO gate_entries (occurred_at, compound_id, gate_id, kind, accepted, reject_reason, person_name)
SELECT m, 1, 1 + (i % 2), 'guest', false, (ARRAY['unknown_code', 'wrong_day', 'already_used'])[1 + i % 3], 'Unknown' FROM (SELECT i, now() - random() * interval '60 days' AS m FROM generate_series(1, 70) i) x;
SELECT count(rollup_gate_day(1, current_date - b)) FROM generate_series(1, 365) b;

INSERT INTO maintenance_requests (compound_id, unit_id, residency_id, user_id, category, title, description, status, technician_id, assigned_at, closed_at, rating, created_at)
SELECT 1, h.unit_id, h.residency_id, h.user_id, w.category::service_category, w.title, w.text, 'closed', w.who, d.sent + interval '4 hours', d.sent + (0.3 + d.luck * 3.4) * interval '1 day', CASE WHEN d.luck < 0.8 THEN 5 - floor(d.luck * 3)::int END, d.sent
  FROM (SELECT i, now() - interval '5 days' - random() * interval '355 days' AS sent, random() AS luck, 1 + floor(random() * 58)::int AS home FROM generate_series(1, 210) i) d
  JOIN homes h ON h.n = d.home
  JOIN (VALUES (0, 'air_conditioning', 'AC not cooling', 'The living room AC blows warm air since yesterday.', 6), (1, 'plumbing', 'Water leak', 'Water comes out under the kitchen sink.', 7), (2, 'electrical', 'Socket stopped working', 'Two sockets in the bedroom have no power.', 6),
               (3, 'plumbing', 'Slow drain', 'The shower drain takes very long to empty.', 9), (4, 'doors_locks', 'Door lock is stiff', 'The key is hard to turn in the main door.', 8), (5, 'air_conditioning', 'AC is noisy', 'The bedroom AC makes a loud noise at night.', 6), (6, 'painting', 'Paint is peeling', 'The paint near the balcony door is peeling.', 8)) w(k, category, title, text, who) ON w.k = d.i % 7;
INSERT INTO maintenance_events (request_id, event, staff_id, created_at)
SELECT r.id, e.event, e.staff, e.moment FROM maintenance_requests r, LATERAL (VALUES ('sent', NULL::bigint, r.created_at), ('assigned', 3, r.assigned_at), ('in_progress', 3, r.assigned_at + interval '1 hour'), ('closed', 3, r.closed_at)) e(event, staff, moment);

INSERT INTO facilities (compound_id, name_en, name_ar, mode, capacity, max_per_booking, hours) SELECT 1, f.en, f.ar, f.mode::booking_mode, f.capacity, f.most,
       (SELECT jsonb_object_agg(d, (SELECT jsonb_agg(lpad(h::text, 2, '0') || ':00' ORDER BY h) FROM generate_series(f.opens, f.shuts - 1) h)) FROM generate_series(0, 6) d)
  FROM (VALUES ('Swimming pool', 'المسبح', 'shared', 20, 6, 8, 22), ('Gym', 'صالة الرياضة', 'shared', 12, 2, 6, 23), ('Padel court 1', 'ملعب البادل 1', 'whole', 4, 4, 8, 23),
               ('Football pitch', 'ملعب كرة القدم', 'whole', 14, 14, 9, 23), ('Clubhouse hall', 'قاعة النادي', 'whole', 60, 60, 10, 22)) f(en, ar, mode, capacity, most, opens, shuts);
INSERT INTO bookings (compound_id, facility_id, unit_id, residency_id, user_id, day, start_time, people, places, status, cancelled_at, cancelled_by_staff, reason_code, created_at)
SELECT 1, f.id, h.unit_id, h.residency_id, h.user_id, current_date - d.back, make_time(d.hour, 0, 0), least(d.people, f.max_per_booking), CASE f.mode WHEN 'whole' THEN f.capacity ELSE least(d.people, f.max_per_booking) END,
       CASE WHEN d.luck > 0.91 THEN 'cancelled' ELSE 'booked' END::booking_status, CASE WHEN d.luck > 0.91 THEN pg_temp.at(current_date - d.back, 7) END, CASE WHEN d.luck > 0.97 THEN 1 END, CASE WHEN d.luck > 0.97 THEN 'booking.cleaning' END, pg_temp.at(current_date - d.back - 2, 18)
  FROM (SELECT x.back, (ARRAY[1,1,1,2,2,3,3,3,4,5])[1 + floor(random() * 10)::int] AS facility, (ARRAY[10,11,16,17,18,18,19,19,20,20,21])[1 + floor(random() * 11)::int] AS hour, 1 + floor(random() * 5)::int AS people, 1 + floor(random() * 58)::int AS home, random() AS luck
          FROM generate_series(1, 364) x(back), generate_series(1, 4 + x.back % 4)) d JOIN facilities f ON f.id = d.facility JOIN homes h ON h.n = d.home;

-- Decisions of the past year. Most took a few hours, and they get faster
CREATE TEMP TABLE decisions ON COMMIT DROP AS
SELECT i, h.*, now() - interval '1 day' - random() * interval '360 days' AS sent, random() AS luck, random() AS speed, 1 + (i % 2) AS who FROM generate_series(1, 260) i JOIN homes h ON h.n = 1 + (i * 7) % 58;
ALTER TABLE decisions ADD decided timestamptz;
UPDATE decisions SET decided = least(sent + (0.3 + speed * speed * 34) * interval '1 hour', now());
INSERT INTO access_requests (compound_id, user_id, unit_number, unit_id, role, full_name, rental_ends_on, status, reason_code, decided_by, decided_at, created_at)
SELECT 1, d.user_id, u.number, d.unit_id, CASE WHEN i % 3 = 0 THEN 'tenant' ELSE 'owner' END::member_role, full_name, CASE WHEN i % 3 = 0 THEN current_date + 200 END, CASE WHEN luck < 0.86 THEN 'approved' ELSE 'rejected' END::request_status,
       CASE WHEN luck >= 0.94 THEN 'access.unreadable' WHEN luck >= 0.86 THEN 'access.name_mismatch' END, who, decided, sent FROM decisions d JOIN units u ON u.id = d.unit_id WHERE i <= 90;
INSERT INTO access_request_events (request_id, event, staff_id, created_at)
SELECT r.id, e.event, e.staff, e.moment FROM access_requests r, LATERAL (VALUES ('sent', NULL::bigint, r.created_at), (r.status::text, r.decided_by, r.decided_at)) e(event, staff, moment);
INSERT INTO profile_changes (compound_id, user_id, unit_id, field, old_value, new_value, status, reason_code, decided_by, decided_at, created_at)
SELECT 1, user_id, unit_id, 'email', NULL, 'resident' || i || '@mail.example', CASE WHEN luck < 0.9 THEN 'approved' ELSE 'rejected' END::request_status, CASE WHEN luck >= 0.9 THEN 'profile.unconfirmed' END, who, decided, sent FROM decisions WHERE i BETWEEN 91 AND 170;
INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_can_create_passes, status, reason_code, decided_by, decided_at, created_at)
SELECT 1, member_id, 'pass_access', user_id, true, CASE WHEN luck < 0.92 THEN 'approved' ELSE 'rejected' END::request_status, CASE WHEN luck >= 0.92 THEN 'household.unconfirmed' END, who, decided, sent FROM decisions WHERE i > 170;
INSERT INTO activity_log (created_at, compound_id, staff_id, section, action, about)
SELECT decided, 1, who, 'approvals', CASE WHEN luck >= CASE WHEN i <= 90 THEN 0.86 WHEN i <= 170 THEN 0.9 ELSE 0.92 END THEN 'Rejected ' || CASE WHEN i <= 90 THEN 'an apartment request' WHEN i <= 170 THEN 'a new email' ELSE 'a household change' END
       ELSE 'Approved ' || CASE WHEN i <= 90 THEN 'an apartment request' WHEN i <= 170 THEN 'a new email' ELSE 'a household change' END END, d.full_name || ', ' || u.number FROM decisions d JOIN units u ON u.id = d.unit_id;

-- Every night's count: more homes use the app every month
INSERT INTO units_daily SELECT 1, current_date - b, u.area_id, count(*), count(*) FILTER (WHERE u.status = 'owner_lives'), count(*) FILTER (WHERE u.status = 'rented'), count(*) FILTER (WHERE u.status = 'empty'),
       floor(count(*) FILTER (WHERE u.status <> 'empty') * (0.42 + 0.45 * (365 - b) / 365.0)), sum(u.people_count)
  FROM units u, generate_series(1, 365) b GROUP BY b, u.area_id;
INSERT INTO compound_daily SELECT 1, current_date - b, 4 + b % 6, 7 + b % 5, (SELECT count(*) FROM guest_passes WHERE visit_date = current_date - b AND status <> 'cancelled') FROM generate_series(1, 60) b;

-- Four months of fees. Older months are nearly all paid
SELECT count(create_monthly_fees(1, (date_trunc('month', current_date) - make_interval(months => b))::date)) FROM generate_series(0, 3) b;
INSERT INTO payments (compound_id, service_fee_id, amount, method, status, recorded_by, paid_at, created_at)
SELECT 1, f.id, CASE WHEN f.id % 11 = 0 THEN 1000 ELSE f.amount END, CASE WHEN f.id % 3 = 0 THEN 'office' ELSE 'in_app' END, 'succeeded', CASE WHEN f.id % 3 = 0 THEN 1 END, p.moment, p.moment
  FROM service_fees f, LATERAL (SELECT least(f.month + (1 + f.id % 9) * interval '1 day' + interval '11 hours', now()) AS moment) p
 WHERE f.residency_id IS NOT NULL AND random() < CASE WHEN f.month = date_trunc('month', current_date) THEN 0.45 ELSE 0.93 END;

ALTER TABLE guest_passes ENABLE TRIGGER USER; ALTER TABLE bookings ENABLE TRIGGER USER; ALTER TABLE maintenance_requests ENABLE TRIGGER USER; ALTER TABLE gate_entries ENABLE TRIGGER USER;
ALTER TABLE access_requests ENABLE TRIGGER USER; ALTER TABLE profile_changes ENABLE TRIGGER USER; ALTER TABLE household_requests ENABLE TRIGGER USER; ALTER TABLE service_fees ENABLE TRIGGER z_tell; ALTER TABLE payments ENABLE TRIGGER z_tell_new;

-- ---- today and the coming days, with every rule on, exactly like the app does it
INSERT INTO users (id, mobile, last_sign_in_at) OVERRIDING SYSTEM VALUE SELECT 100 + i, '+201000000' || 100 + i, now() FROM generate_series(1, 7) i;
SELECT setval(pg_get_serial_sequence('users', 'id'), 200);
INSERT INTO access_requests (compound_id, user_id, unit_number, unit_id, role, full_name, rental_ends_on, created_at)
SELECT 1, r.who, r.number, (SELECT id FROM units WHERE number = r.number), r.role::member_role, r.name, CASE r.role WHEN 'tenant' THEN current_date + 340 END, now() - r.ago
  FROM (VALUES (101, 'C3-15', 'owner', 'Nada Sherif', interval '26 hours'), (102, 'C3-16', 'owner', 'Ibrahim Gamal', interval '7 hours'), (103, 'C3-17', 'tenant', 'Lina Haddad', interval '3 hours'), (104, 'A9', 'owner', 'Mostafa Anwar', interval '50 minutes'), (105, 'Villa 3', 'owner', 'Hoda Kassem', interval '2 days')) r(who, number, role, name, ago);
INSERT INTO files (storage_key, content_type, size_bytes, uploaded_by_user_id)
SELECT 'sample-' || k.kind || '-' || u, CASE k.kind WHEN 'contract' THEN 'application/pdf' ELSE 'image/png' END, 1000, u FROM generate_series(101, 105) u, (VALUES ('contract'), ('id-front'), ('id-back')) k(kind);
INSERT INTO access_request_documents (request_id, file_id, kind)
SELECT r.id, f.id, CASE WHEN f.storage_key LIKE '%contract%' THEN CASE r.role WHEN 'tenant' THEN 'rental_contract' ELSE 'ownership_contract' END WHEN f.storage_key LIKE '%front%' THEN 'id_card_front' ELSE 'id_card_back' END::document_kind
  FROM access_requests r JOIN files f ON f.uploaded_by_user_id = r.user_id WHERE r.status = 'waiting';
UPDATE access_request_events e SET created_at = r.created_at FROM access_requests r WHERE r.id = e.request_id AND r.status = 'waiting';
UPDATE access_requests SET status = 'document_needed', needed_document = 'id_card_front', note = 'The photo of the ID card is blurry.' WHERE user_id = 105;

INSERT INTO files (storage_key, content_type, size_bytes, uploaded_by_user_id) VALUES ('sample-sale-7', 'application/pdf', 1000, 7), ('sample-buyer-7', 'image/png', 1000, 7), ('sample-photo-3', 'image/png', 1000, 3), ('sample-card-12', 'image/png', 1000, 12), ('sample-photo-9', 'image/png', 1000, 9);
INSERT INTO ownership_transfers (compound_id, unit_id, requested_by, buyer_name, buyer_mobile, buyer_email, contract_file_id, buyer_id_file_id, created_at)
SELECT 1, 7, 7, 'Samir Wahba', '+201000000106', 'samir@mail.example', (SELECT id FROM files WHERE storage_key = 'sample-sale-7'), (SELECT id FROM files WHERE storage_key = 'sample-buyer-7'), now() - interval '5 hours';
INSERT INTO profile_changes (compound_id, user_id, unit_id, field, old_value, new_value, new_file_id, mobile_verified_at, created_at)
SELECT 1, c.who, c.who, c.field::profile_field, CASE c.field WHEN 'name' THEN m.full_name WHEN 'mobile' THEN m.contract_mobile END, c.new, (SELECT id FROM files WHERE storage_key = c.photo), CASE c.field WHEN 'mobile' THEN now() END, now() - c.ago
  FROM (VALUES (2, 'name', 'Ahmed Rashad Aly', NULL, interval '4 hours'), (3, 'photo', NULL, 'sample-photo-3', interval '9 hours'), (5, 'mobile', '+201000000505', NULL, interval '30 hours'), (6, 'email', 'khaled@mail.example', NULL, interval '1 hour')) c(who, field, new, photo, ago)
  JOIN unit_members m ON m.user_id = c.who;
INSERT INTO unit_members (compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, relationship, added_by_user_id)
SELECT 1, m.unit_id, m.residency_id, 'household', 'waiting', x.name, x.mobile, x.rel::relationship, m.user_id FROM (VALUES (4, 'Karma Farah', '+201000000701', 'family'), (9, 'Ashraf Nagy', '+201000000702', 'driver')) x(who, name, mobile, rel) JOIN unit_members m ON m.user_id = x.who;
INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_can_create_passes, created_at) SELECT 1, id, 'new_member', added_by_user_id, true, now() - id % 5 * interval '2 hours' - interval '1 hour' FROM unit_members WHERE status = 'waiting';
INSERT INTO household_requests (compound_id, member_id, kind, requested_by, new_can_create_passes, created_at)
SELECT 1, m.id, 'pass_access', m.added_by_user_id, NOT m.can_create_passes, now() - interval '6 hours' FROM unit_members m WHERE m.role = 'household' AND m.status = 'active' AND m.added_by_user_id IN (1, 2, 11) AND m.relationship IN ('driver', 'domestic_staff') ORDER BY m.id LIMIT 2;
INSERT INTO login_changes (user_id, old_mobile, new_mobile, method, new_verified_at, id_file_id, created_at) VALUES (12, '+201000000012', '+201000000812', 'id_check', now(), (SELECT id FROM files WHERE storage_key = 'sample-card-12'), now() - interval '8 hours');

INSERT INTO maintenance_requests (compound_id, unit_id, user_id, category, title, description, status, technician_id, assigned_at, created_at)
SELECT 1, h.unit_id, h.user_id, j.category::service_category, j.title, j.text, j.status::job_status, j.who, CASE WHEN j.who IS NOT NULL THEN now() - j.ago + interval '1 hour' END, now() - j.ago
  FROM (VALUES (1, 'plumbing', 'Kitchen tap leaks', 'The kitchen tap leaks even when it is closed.', 'received', NULL::bigint, interval '40 minutes'), (8, 'air_conditioning', 'AC not cooling', 'The bedroom AC runs but the room stays hot.', 'received', NULL, interval '5 hours'),
               (15, 'electrical', 'Lights flicker', 'The lights in the hall flicker every evening.', 'received', NULL, interval '27 hours'), (22, 'doors_locks', 'Balcony door', 'The balcony door doesn''t close all the way.', 'received', 8, interval '9 hours'),
               (30, 'plumbing', 'Water heater', 'No hot water in the bathroom since the morning.', 'in_progress', 7, interval '20 hours'), (41, 'air_conditioning', 'AC drips water', 'Water drips from the AC on the floor.', 'in_progress', 6, interval '2 days'), (46, 'carpentry', 'Broken cupboard', 'The door of the kitchen cupboard came off.', 'in_progress', 8, interval '3 days')) j(home, category, title, text, status, who, ago) JOIN homes h ON h.n = j.home;
INSERT INTO maintenance_events (request_id, event, staff_id, created_at) SELECT id, 'assigned', 3, assigned_at FROM maintenance_requests WHERE status <> 'closed' AND technician_id IS NOT NULL;
INSERT INTO maintenance_events (request_id, event, staff_id, created_at) SELECT id, 'in_progress', 3, assigned_at + interval '1 hour' FROM maintenance_requests WHERE status = 'in_progress';
UPDATE maintenance_events e SET created_at = r.created_at FROM maintenance_requests r WHERE r.id = e.request_id AND e.event = 'sent';

INSERT INTO guest_passes (share_code, compound_id, unit_id, created_by, guest_name, guest_mobile, visit_date, created_at)
SELECT encode(gen_random_bytes(18), 'hex'), 1, h.unit_id, h.user_id, n.name, '+20100001' || lpad(n.nr::text, 4, '0'), current_date + i % 4 * (i % 3), now() - i * interval '20 minutes' FROM generate_series(1, 34) i JOIN homes h ON h.n = 1 + (i * 11) % 58 JOIN names n ON n.nr = 90 - i;
SELECT count(*) FROM (SELECT share_code, id FROM guest_passes WHERE status = 'active' AND visit_date = current_date ORDER BY id LIMIT 9) p, LATERAL scan_guest_pass(share_code, 1 + (id % 2));
DO $$ DECLARE i int; BEGIN                                              -- a clash is refused by the rules, so it's skipped
  FOR i IN 1..95 LOOP BEGIN
    INSERT INTO bookings (compound_id, facility_id, unit_id, user_id, day, start_time, people)
    SELECT 1, f.id, h.unit_id, h.user_id, current_date + (i % 6), make_time((ARRAY[10,16,17,18,19,20,21])[1 + (i * 3) % 7], 0, 0), least(1 + i % 5, f.max_per_booking) FROM facilities f JOIN homes h ON h.n = 1 + (i * 13) % 58 WHERE f.id = 1 + i % 5;
  EXCEPTION WHEN raise_exception THEN NULL; END; END LOOP; END $$;
SELECT close_slot(3, current_date + 1, '12:00', 1, 'booking.repairs');

INSERT INTO posts (compound_id, kind, status, title_en, title_ar, body_en, body_ar, tag_en, tag_ar, event_at, author_staff_id, publish_at, published_at, created_at) VALUES
  (1, 'announcement', 'published', 'Pool cleaning on Sunday', 'تنظيف المسبح يوم الأحد', 'The swimming pool closes from 8 AM to 12 PM on Sunday for its monthly cleaning.', 'يُغلق المسبح من 8 صباحًا إلى 12 ظهرًا يوم الأحد للتنظيف الشهري.', 'Amenities', 'المرافق', NULL, 1, NULL, now() - interval '1 day', now() - interval '1 day'),
  (1, 'announcement', 'published', 'New working hours for the office', 'مواعيد جديدة للمكتب', 'The office now opens on Saturdays from 9 AM to 2 PM.', 'يفتح المكتب الآن يوم السبت من 9 صباحًا إلى 2 ظهرًا.', NULL, NULL, NULL, 1, NULL, now() - interval '6 days', now() - interval '6 days'),
  (1, 'event', 'published', 'Family film night', 'ليلة أفلام عائلية', 'Join us in the garden for a film under the stars. Bring a blanket.', 'انضموا إلينا في الحديقة لمشاهدة فيلم تحت النجوم. أحضروا بطانية.', NULL, NULL, now() + interval '8 days', 1, NULL, now() - interval '2 days', now() - interval '2 days'),
  (1, 'mall_news', 'published', 'New bakery at the mall', 'مخبز جديد في المول', 'Fresh bread every morning from 7 AM, next to the pharmacy.', 'خبز طازج كل صباح من 7، بجوار الصيدلية.', NULL, NULL, NULL, 1, NULL, now() - interval '9 days', now() - interval '9 days'),
  (1, 'announcement', 'scheduled', 'Water stops for 2 hours', 'انقطاع المياه ساعتين', 'The water stops in Zone B from 10 AM to 12 PM for repairs.', 'تنقطع المياه في المنطقة ب من 10 صباحًا إلى 12 ظهرًا للإصلاح.', 'Maintenance', 'الصيانة', NULL, 1, now() + interval '2 days', NULL, now()),
  (1, 'announcement', 'draft', 'Garden rules', 'قواعد الحديقة', 'Please keep dogs on a lead in the central garden.', 'يرجى إبقاء الكلاب مربوطة في الحديقة المركزية.', NULL, NULL, NULL, 1, NULL, NULL, now());
INSERT INTO posts (compound_id, kind, status, title_en, body_en, author_user_id, published_at, created_at) VALUES
  (1, 'neighbour', 'published', 'Kids'' bike for free', 'My son grew out of his 16 inch bike. It works well, come and take it.', 8, now() - interval '3 days', now() - interval '3 days'),
  (1, 'neighbour', 'waiting', 'Lost grey cat', 'Our grey cat Simsim is missing since last night. Please call me if you see him.', 4, NULL, now() - interval '3 hours'),
  (1, 'neighbour', 'waiting', 'Carpool to Smart Village', 'I drive every morning at 8 and have 3 free seats.', 10, NULL, now() - interval '8 hours');
INSERT INTO post_reads SELECT p.id, u.id FROM posts p, users u WHERE p.status = 'published' AND (u.id * 7 + p.id) % 5 < 3 AND u.id <= 58;
UPDATE staff_notifications n SET created_at = now() - o.nr * interval '47 minutes', read_at = CASE WHEN o.nr > 6 THEN now() END
  FROM (SELECT id, row_number() OVER (PARTITION BY staff_id ORDER BY id DESC) AS nr FROM staff_notifications) o WHERE o.id = n.id;
