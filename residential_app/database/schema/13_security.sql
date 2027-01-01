-- Security: limits, ownership checks, safe entry points, database accounts and row protection.

-- 1. Every text column has a longest length, so nobody can fill the database with one request.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT t.relname, a.attname FROM pg_attribute a JOIN pg_class t ON t.oid = a.attrelid
            WHERE t.relkind IN ('r','p') AND NOT t.relispartition AND t.relnamespace = 'public'::regnamespace
              AND a.attnum > 0 AND a.atttypid = 'text'::regtype LOOP
    EXECUTE format('ALTER TABLE %I ADD CHECK (length(%I) <= %s)', c.relname, c.attname,
      CASE WHEN c.attname LIKE 'body%' OR c.attname LIKE 'answer%' THEN 10000 WHEN c.attname LIKE '%name%' OR c.attname LIKE '%mobile' THEN 120 ELSE 1000 END);
  END LOOP;
END $$;
ALTER TABLE posts ADD CHECK (length(details::text) <= 10000);

-- 2. A file can only be attached by the person who uploaded it. Knowing a file's number is not enough.
CREATE FUNCTION check_file_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_user bigint; v_file bigint; n jsonb := to_jsonb(NEW); c text;
BEGIN
  v_user := CASE TG_TABLE_NAME
    WHEN 'access_request_documents' THEN (SELECT user_id FROM access_requests WHERE id = (n->>'request_id')::bigint)
    WHEN 'maintenance_photos' THEN (SELECT user_id FROM maintenance_requests WHERE id = (n->>'request_id')::bigint)
    ELSE (n->>TG_ARGV[0])::bigint END;
  FOREACH c IN ARRAY TG_ARGV[1:] LOOP
    v_file := (n->>c)::bigint;
    IF v_file IS NOT NULL AND v_user IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM files WHERE id = v_file AND uploaded_by_user_id = v_user) THEN
      RAISE EXCEPTION 'not_your_file' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER z_file_owner BEFORE INSERT ON access_request_documents FOR EACH ROW EXECUTE FUNCTION check_file_owner('-', 'file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT ON maintenance_photos       FOR EACH ROW EXECUTE FUNCTION check_file_owner('-', 'file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT ON profile_changes          FOR EACH ROW EXECUTE FUNCTION check_file_owner('user_id', 'new_file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT ON household_requests       FOR EACH ROW EXECUTE FUNCTION check_file_owner('requested_by', 'new_file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT ON ownership_transfers      FOR EACH ROW EXECUTE FUNCTION check_file_owner('requested_by', 'contract_file_id', 'buyer_id_file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT OR UPDATE OF id_file_id ON login_changes FOR EACH ROW EXECUTE FUNCTION check_file_owner('user_id', 'id_file_id');
CREATE TRIGGER z_file_owner BEFORE INSERT ON posts                    FOR EACH ROW EXECUTE FUNCTION check_file_owner('author_user_id', 'photo_file_id');

-- 3. People can only ask about their own home. Only its owner or tenant can change the household.
CREATE FUNCTION check_requester() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'household_requests' THEN
    PERFORM 1 FROM unit_members t JOIN unit_members r ON r.residency_id = t.residency_id
     WHERE t.id = NEW.member_id AND r.user_id = NEW.requested_by AND r.status = 'active' AND r.role IN ('owner','tenant');
  ELSIF TG_TABLE_NAME = 'profile_changes' THEN
    PERFORM 1 FROM unit_members WHERE unit_id = NEW.unit_id AND user_id = NEW.user_id AND status = 'active';
  ELSE
    PERFORM 1 FROM unit_members WHERE compound_id = NEW.compound_id AND user_id = NEW.author_user_id AND status = 'active';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_your_home' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_requester BEFORE INSERT ON household_requests FOR EACH ROW EXECUTE FUNCTION check_requester();
CREATE TRIGGER a_requester BEFORE INSERT ON profile_changes    FOR EACH ROW EXECUTE FUNCTION check_requester();
CREATE TRIGGER a_requester BEFORE INSERT ON posts FOR EACH ROW WHEN (NEW.author_user_id IS NOT NULL) EXECUTE FUNCTION check_requester();

-- 4. Most rows one person can add in 24 hours, so nobody can flood management.
CREATE FUNCTION daily_limit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_user bigint := (to_jsonb(NEW)->>TG_ARGV[0])::bigint; v_n bigint;
BEGIN
  IF v_user IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(TG_TABLE_NAME), hashint8(v_user));      -- one at a time per person
  EXECUTE format('SELECT count(*) FROM %I WHERE %I = $1 AND created_at > now() - interval ''24 hours''', TG_TABLE_NAME, TG_ARGV[0])
    INTO v_n USING v_user;
  IF v_n >= TG_ARGV[1]::int THEN RAISE EXCEPTION 'daily_limit' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER z_limit BEFORE INSERT ON access_requests      FOR EACH ROW EXECUTE FUNCTION daily_limit('user_id', 10);
CREATE TRIGGER z_limit BEFORE INSERT ON maintenance_requests FOR EACH ROW EXECUTE FUNCTION daily_limit('user_id', 20);
CREATE TRIGGER z_limit BEFORE INSERT ON profile_changes      FOR EACH ROW EXECUTE FUNCTION daily_limit('user_id', 20);
CREATE TRIGGER z_limit BEFORE INSERT ON household_requests   FOR EACH ROW EXECUTE FUNCTION daily_limit('requested_by', 30);
CREATE TRIGGER z_limit BEFORE INSERT ON posts                FOR EACH ROW EXECUTE FUNCTION daily_limit('author_user_id', 10);
CREATE TRIGGER z_limit BEFORE INSERT ON files                FOR EACH ROW EXECUTE FUNCTION daily_limit('uploaded_by_user_id', 50);
CREATE INDEX maintenance_user_ix ON maintenance_requests (user_id, created_at);
CREATE INDEX household_requests_by_ix ON household_requests (requested_by, created_at);
CREATE INDEX files_user_ix ON files (uploaded_by_user_id, created_at) WHERE uploaded_by_user_id IS NOT NULL;
CREATE INDEX access_requests_user_ix ON access_requests (user_id, created_at DESC);
CREATE INDEX posts_photo_ix ON posts (photo_file_id) WHERE photo_file_id IS NOT NULL;
CREATE INDEX unit_members_photo_ix ON unit_members (photo_file_id) WHERE photo_file_id IS NOT NULL;

-- 5. The API never calls the inner functions. These check who is asking first.
CREATE FUNCTION staff_add_owner(p_staff bigint, p_unit bigint, p_user bigint, p_name text, p_mobile text) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM units WHERE id = p_unit));
  -- somebody who already uses the app with this number gets in at once
  RETURN add_owner(p_unit, coalesce(p_user, (SELECT id FROM users WHERE mobile = p_mobile AND mobile_proven AND deleted_at IS NULL)), p_name, p_mobile, p_staff); END $$;
CREATE FUNCTION staff_start_rental(p_staff bigint, p_unit bigint, p_name text, p_mobile text, p_ends date) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM units WHERE id = p_unit));
  RETURN start_rental(p_unit, p_name, p_mobile, p_ends, p_staff); END $$;
CREATE FUNCTION staff_end_residency(p_staff bigint, p_residency bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM residencies WHERE id = p_residency));
  PERFORM end_residency(p_residency, p_staff); END $$;
CREATE FUNCTION staff_remove_member(p_staff bigint, p_member bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM unit_members WHERE id = p_member));
  PERFORM remove_member(p_member, p_staff); END $$;
CREATE FUNCTION staff_remove_unit(p_staff bigint, p_unit bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM units WHERE id = p_unit));
  PERFORM remove_unit(p_unit, p_staff); END $$;
CREATE FUNCTION staff_close_slot(p_staff bigint, p_facility bigint, p_day date, p_time time, p_reason text) RETURNS integer LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'facilities', (SELECT compound_id FROM facilities WHERE id = p_facility));
  RETURN close_slot(p_facility, p_day, p_time, p_staff, p_reason); END $$;
CREATE FUNCTION staff_approve_login(p_staff bigint, p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'profile_changes', (SELECT compound_id FROM staff WHERE id = p_staff));
  PERFORM approve_login_by_id(p_id, p_staff); END $$;
CREATE FUNCTION staff_stop_login(p_staff bigint, p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, NULL, 'profile_changes', (SELECT compound_id FROM staff WHERE id = p_staff));
  PERFORM stop_login_change(p_id, p_staff); END $$;
CREATE FUNCTION staff_approve_transfer(p_staff bigint, p_admin bigint, p_id bigint) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN PERFORM require_permission(p_staff, p_admin, 'access_requests', (SELECT compound_id FROM ownership_transfers WHERE id = p_id));
  RETURN approve_transfer(p_id, p_staff, p_admin); END $$;
CREATE FUNCTION my_remove_member(p_member bigint) RETURNS void LANGUAGE plpgsql AS $$      -- myself, or someone in my household
BEGIN
  PERFORM 1 FROM unit_members t JOIN unit_members me ON me.residency_id = t.residency_id
   WHERE t.id = p_member AND me.user_id = actor('user') AND me.status = 'active'
     AND (t.id = me.id OR (t.role = 'household' AND me.role IN ('owner','tenant')));
  IF NOT FOUND THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001'; END IF;
  PERFORM remove_member(p_member, NULL); END $$;
CREATE FUNCTION my_delete_account() RETURNS void LANGUAGE sql AS $$ SELECT delete_account(actor('user')) $$;
CREATE FUNCTION my_stop_login(p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM login_changes WHERE id = p_id AND user_id = actor('user')) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001'; END IF;
  PERFORM stop_login_change(p_id, NULL); END $$;

-- What the signed-in person may see. Worked out once per query.
CREATE FUNCTION my_residencies() RETURNS SETOF bigint LANGUAGE sql STABLE AS $$ SELECT residency_id FROM unit_members WHERE user_id = actor('user') AND status = 'active' $$;
CREATE FUNCTION my_units()       RETURNS SETOF bigint LANGUAGE sql STABLE AS $$ SELECT unit_id      FROM unit_members WHERE user_id = actor('user') AND status = 'active' $$;
CREATE FUNCTION my_compounds()   RETURNS SETOF bigint LANGUAGE sql STABLE AS $$ SELECT compound_id  FROM unit_members WHERE user_id = actor('user') AND status = 'active' $$;
-- Homes whose guest passes they may open. A pass holds a working QR code, so nobody sees one without permission to create passes.
-- Drivers and domestic staff with permission see only the passes they made: they are left out when p_all is true.
CREATE FUNCTION my_pass_residencies(p_all boolean) RETURNS SETOF bigint LANGUAGE sql STABLE AS $$
  SELECT residency_id FROM unit_members WHERE user_id = actor('user') AND status = 'active' AND can_create_passes
     AND NOT (p_all AND relationship IS NOT NULL AND relationship <> 'family') $$;
-- Homes where they belong to the family. Drivers and domestic staff don't see its money, bookings, visitors at the gate or sale.
CREATE FUNCTION my_family_residencies() RETURNS SETOF bigint LANGUAGE sql STABLE AS $$
  SELECT residency_id FROM unit_members WHERE user_id = actor('user') AND status = 'active' AND (relationship IS NULL OR relationship = 'family') $$;
CREATE FUNCTION my_staff_compound() RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT s.compound_id FROM staff s JOIN compounds c ON c.id = s.compound_id WHERE s.id = actor('staff') AND s.status = 'active' AND c.status <> 'stopped' $$;

-- 6. Functions run with the owner's rights, a fixed search path, and nobody may call them unless listed below.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname, p.prokind FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
            WHERE p.pronamespace = 'public'::regnamespace AND l.lanname IN ('sql','plpgsql') LOOP
    IF f.prokind = 'f' AND f.proname NOT IN ('app_home','dash_overview','count_waiting') THEN    -- these three run as the caller, behind row protection
      EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public, pg_temp', f.sig);
    END IF;
    EXECUTE format('REVOKE ALL ON ROUTINE %s FROM PUBLIC', f.sig);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER VIEW fee_balances SET (security_invoker = true);
REVOKE ALL ON SCHEMA public, private FROM PUBLIC;

-- 7. Database accounts. Each part of the API connects with its own. Passwords are set at deployment.
--   gatex_auth: signing in. gatex_app: residents. gatex_dash: employees. gatex_admin: GateX team. gatex_jobs: timed jobs.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['gatex_auth','gatex_app','gatex_dash','gatex_admin','gatex_jobs'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', r);
    END IF;
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', r);
    IF r <> 'gatex_jobs' THEN
      EXECUTE format('ALTER ROLE %I SET statement_timeout = ''5s''', r);
      EXECUTE format('ALTER ROLE %I SET idle_in_transaction_session_timeout = ''10s''', r);
    END IF;
  END LOOP;
END $$;

-- Row protection is on for every table: no rule means no rows.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT relname FROM pg_class WHERE relkind IN ('r','p') AND relnamespace = 'public'::regnamespace LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP; END $$;

-- 7a. Signing in: the only account that can read password hashes and tokens. It can't read homes, passes or files.
GRANT EXECUTE ON FUNCTION create_otp, verify_otp, start_password_check, clear_password_failures TO gatex_auth;
GRANT SELECT, INSERT, UPDATE (previous_hash, refresh_hash, received, push_token, last_used_at, expires_at), DELETE ON app_devices TO gatex_auth;
GRANT SELECT, INSERT, DELETE ON web_sessions TO gatex_auth;
GRANT SELECT, INSERT, UPDATE (used_at) ON staff_links TO gatex_auth;
GRANT SELECT (id, mobile, language, deleted_at, password_hash), INSERT (mobile, language), UPDATE (last_sign_in_at) ON users TO gatex_auth;
GRANT SELECT (id, compound_id, kind, status, email, mobile, password_hash, totp_secret, totp_last_step, language), UPDATE (password_hash, totp_secret, totp_last_step, status, last_sign_in_at) ON staff TO gatex_auth;
GRANT SELECT, UPDATE (password_hash, totp_secret, totp_last_step, status, last_sign_in_at) ON admins TO gatex_auth;
GRANT SELECT (id, status) ON compounds TO gatex_auth;
GRANT SELECT (id, user_id, contract_mobile, status), UPDATE (user_id) ON unit_members TO gatex_auth;    -- link an invitation on first sign-in
GRANT SELECT, INSERT ON login_changes TO gatex_auth;
GRANT EXECUTE ON FUNCTION complete_login_change TO gatex_auth;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['app_devices','web_sessions','staff_links','users','staff','admins','compounds','unit_members','login_changes'] LOOP
    EXECUTE format('CREATE POLICY auth_all ON %I TO gatex_auth USING (true) WITH CHECK (true)', t);
  END LOOP; END $$;

-- 7b. Residents see their own household, and what is published to their compound.
DO $$
DECLARE p text[];
  res text := 'residency_id = ANY (ARRAY(SELECT my_residencies()))';
  family text := 'residency_id = ANY (ARRAY(SELECT my_family_residencies()))';
  comp text := 'compound_id = ANY (ARRAY(SELECT my_compounds()))';
  me text := '= (SELECT actor(''user''))';
  passes text := '(residency_id = ANY (ARRAY(SELECT my_pass_residencies(true))) OR (created_by ' || me || ' AND residency_id = ANY (ARRAY(SELECT my_pass_residencies(false)))))';
  books text := '(' || family || ' OR (user_id ' || me || ' AND ' || res || '))';
BEGIN
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['guest_passes', passes], ['bookings', books], ['maintenance_requests', res], ['service_fees', family], ['gate_entries', 'member_id IN (SELECT m.id FROM unit_members m WHERE m.user_id ' || me || ') OR ' || family],
    ['ownership_transfers', family], ['residencies', 'id = ANY (ARRAY(SELECT my_residencies()))'], ['units', 'id = ANY (ARRAY(SELECT my_units()))'],
    ['unit_members', res || ' OR user_id ' || me], ['pass_day_counts', 'unit_id = ANY (ARRAY(SELECT my_units()))'],
    ['facility_day_counts', 'unit_id = ANY (ARRAY(SELECT my_units()))'],
    ['compounds', 'id = ANY (ARRAY(SELECT my_compounds()))'], ['areas', comp], ['gates', comp], ['help_questions', comp], ['facilities', comp],
    ['unit_types', comp], ['facility_slots', 'EXISTS (SELECT 1 FROM facilities f WHERE f.id = facility_id)'],
    ['posts', '(status = ''published'' AND ' || comp || ') OR author_user_id ' || me], ['post_reads', 'user_id ' || me],
    ['users', 'id ' || me], ['notifications', 'user_id ' || me], ['access_requests', 'user_id ' || me], ['profile_changes', 'user_id ' || me],
    ['household_requests', 'EXISTS (SELECT 1 FROM unit_members m WHERE m.id = member_id AND m.residency_id = ANY (ARRAY(SELECT my_family_residencies())))'],
    ['login_changes', 'user_id ' || me], ['digital_ids', 'EXISTS (SELECT 1 FROM unit_members m WHERE m.id = member_id AND m.status = ''active'' AND m.user_id ' || me || ')'],
    ['access_request_documents', 'EXISTS (SELECT 1 FROM access_requests x WHERE x.id = request_id)'], ['access_request_events', 'EXISTS (SELECT 1 FROM access_requests x WHERE x.id = request_id)'],
    ['maintenance_photos', 'EXISTS (SELECT 1 FROM maintenance_requests x WHERE x.id = request_id)'], ['maintenance_events', 'EXISTS (SELECT 1 FROM maintenance_requests x WHERE x.id = request_id)'],
    ['transfer_answers', 'EXISTS (SELECT 1 FROM ownership_transfers x WHERE x.id = transfer_id)'], ['payments', 'EXISTS (SELECT 1 FROM service_fees x WHERE x.id = service_fee_id)'],
    ['staff', 'EXISTS (SELECT 1 FROM maintenance_requests r WHERE r.technician_id = staff.id)'],
    ['files', 'uploaded_by_user_id ' || me || ' OR EXISTS (SELECT 1 FROM posts x WHERE x.photo_file_id = files.id) OR EXISTS (SELECT 1 FROM facilities x WHERE x.photo_file_id = files.id) OR EXISTS (SELECT 1 FROM unit_members x WHERE x.photo_file_id = files.id)'],
    ['decision_reasons', 'true']] LOOP
    EXECUTE format('CREATE POLICY app_read ON %I FOR SELECT TO gatex_app USING (%s)', p[1], p[2]);
    IF p[1] NOT IN ('users','staff') THEN EXECUTE format('GRANT SELECT ON %I TO gatex_app', p[1]); END IF;
  END LOOP;
  -- what they may add: only these columns, and only as themselves
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['guest_passes', 'share_code, compound_id, unit_id, created_by, guest_name, guest_mobile, visit_date', 'created_by ' || me],
    ['bookings', 'compound_id, facility_id, unit_id, user_id, day, start_time, people', 'user_id ' || me],
    ['maintenance_requests', 'compound_id, unit_id, user_id, category, title, description', 'user_id ' || me],
    ['maintenance_photos', 'request_id, position, file_id', 'EXISTS (SELECT 1 FROM maintenance_requests x WHERE x.id = request_id AND x.user_id ' || me || ')'],
    ['access_requests', 'compound_id, user_id, unit_number, role, full_name, rental_ends_on, notify_on_approval', 'user_id ' || me],
    ['access_request_documents', 'request_id, file_id, kind', 'EXISTS (SELECT 1 FROM access_requests x WHERE x.id = request_id)'],
    ['profile_changes', 'compound_id, user_id, unit_id, field, old_value, new_value, new_file_id, mobile_verified_at', 'user_id ' || me],
    ['household_requests', 'compound_id, member_id, kind, requested_by, old_value, new_value, new_can_create_passes, new_file_id, mobile_verified_at', 'requested_by ' || me],
    ['ownership_transfers', 'compound_id, unit_id, requested_by, buyer_name, buyer_mobile, buyer_email, contract_file_id, buyer_id_file_id', 'requested_by ' || me],
    ['transfer_answers', 'transfer_id, member_id, accepted', 'EXISTS (SELECT 1 FROM unit_members m WHERE m.id = member_id AND m.user_id ' || me || ')'],
    ['posts', 'compound_id, kind, status, title_en, title_ar, body_en, body_ar, photo_file_id, author_user_id', 'status = ''waiting'' AND author_user_id ' || me],
    ['post_reads', 'post_id, user_id', 'user_id ' || me || ' AND EXISTS (SELECT 1 FROM posts x WHERE x.id = post_id)'],
    ['files', 'storage_key, content_type, size_bytes, uploaded_by_user_id', 'uploaded_by_user_id ' || me],
    ['unit_members', 'compound_id, unit_id, residency_id, role, status, full_name, contract_mobile, email, relationship, can_create_passes, photo_file_id, invite_code, added_by_user_id',
      'status = ''waiting'' AND role = ''household'' AND added_by_user_id ' || me || ' AND ' || res]] LOOP
    EXECUTE format('CREATE POLICY app_add ON %I FOR INSERT TO gatex_app WITH CHECK (%s)', p[1], p[3]);
    EXECUTE format('GRANT INSERT (%s) ON %I TO gatex_app', p[2], p[1]);
  END LOOP;
  -- what they may change
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['guest_passes', 'status, cancelled_at', passes, 'status = ''cancelled'''],
    ['bookings', 'facility_id, day, start_time, people, status, cancelled_at', books, 'true'],
    ['maintenance_requests', 'rating', 'user_id ' || me, 'true'],
    ['notifications', 'read_at', 'user_id ' || me, 'true'],
    ['users', 'language, theme, current_unit_id, terms_accepted_at', 'id ' || me, 'current_unit_id IS NULL OR current_unit_id = ANY (ARRAY(SELECT my_units()))'],
    ['access_requests', 'status, notify_on_approval', 'status IN (''waiting'',''document_needed'') AND user_id ' || me, 'status IN (''waiting'',''cancelled'',''document_needed'')'],
    ['profile_changes', 'status', 'status = ''waiting'' AND user_id ' || me, 'status = ''cancelled'''],
    ['household_requests', 'status', 'status = ''waiting'' AND requested_by ' || me, 'status = ''cancelled'''],
    ['ownership_transfers', 'status', 'status = ''waiting'' AND requested_by ' || me, 'status = ''cancelled'''],
    ['posts', 'status', 'author_user_id ' || me, 'status = ''hidden'''] ] LOOP
    EXECUTE format('CREATE POLICY app_change ON %I FOR UPDATE TO gatex_app USING (%s) WITH CHECK (%s)', p[1], p[3], p[4]);
    EXECUTE format('GRANT UPDATE (%s) ON %I TO gatex_app', p[2], p[1]);
  END LOOP;
END $$;
GRANT SELECT (id, mobile, current_unit_id, language, theme, terms_accepted_at) ON users TO gatex_app;
GRANT SELECT (id, compound_id, kind, full_name) ON staff TO gatex_app;
GRANT SELECT ON fee_balances TO gatex_app;
GRANT USAGE ON SEQUENCE pass_no_seq, booking_no_seq, job_no_seq TO gatex_app;
GRANT EXECUTE ON FUNCTION app_home, my_remove_member, my_delete_account, my_stop_login TO gatex_app;

-- 7c. Employees see their own compound only. Roles, permissions, moves and removals go through the functions.

--TODO : review with codex and test edge cases if we happen to host and if tany data leaks happened 
DO $$
DECLARE t text; v_cols text;
  mine text := 'compound_id = (SELECT my_staff_compound())';
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'compound_id'
            WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND c.relnamespace = 'public'::regnamespace AND c.relname <> 'notifications' LOOP
    EXECUTE format('CREATE POLICY dash_mine ON %I TO gatex_dash USING (%s) WITH CHECK (%s)', t, mine, mine || CASE t
      WHEN 'activity_log' THEN ' AND admin_id IS NULL AND staff_id = (SELECT actor(''staff''))'
      WHEN 'payments' THEN ' AND (recorded_by IS NULL OR recorded_by = (SELECT actor(''staff'')))' ELSE '' END);
    IF t <> 'staff' THEN EXECUTE format('GRANT SELECT ON %I TO gatex_dash', t); END IF;
    IF t IN ('areas','unit_types','gates','help_questions','units','unit_imports','posts','payments','activity_log','gate_entries') THEN
      EXECUTE format('GRANT INSERT ON %I TO gatex_dash', t);
    END IF;
    IF t IN ('areas','unit_types','gates','help_questions','units','unit_imports','posts','payments','facilities','access_requests','profile_changes',
             'household_requests','ownership_transfers','unit_members','guest_passes','bookings','maintenance_requests') THEN
      SELECT string_agg(quote_ident(attname), ', ') INTO v_cols FROM pg_attribute WHERE attrelid = t::regclass AND attnum > 0 AND NOT attisdropped
         AND attname NOT IN ('id','compound_id','residency_id','user_id','created_by','requested_by','created_at','author_user_id','author_staff_id',
                             'share_code','invite_code','decided_by_admin','pass_no','booking_no','request_no','receipt_no','places','status_changed')
         AND NOT (attname = 'unit_id' AND t <> 'access_requests');
      EXECUTE format('GRANT UPDATE (%s) ON %I TO gatex_dash', v_cols, t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['access_request_documents:access_requests:request_id','access_request_events:access_requests:request_id',
    'maintenance_photos:maintenance_requests:request_id','maintenance_events:maintenance_requests:request_id','transfer_answers:ownership_transfers:transfer_id',
    'unit_import_rows:unit_imports:import_id','facility_slots:facilities:facility_id','staff_permissions:staff:staff_id','staff_skills:staff:staff_id',
    'post_reads:posts:post_id','pass_day_counts:units:unit_id','facility_day_counts:units:unit_id'] LOOP
    EXECUTE format('CREATE POLICY dash_child ON %1$I TO gatex_dash USING (EXISTS (SELECT 1 FROM %2$I x WHERE x.id = %3$I)) WITH CHECK (EXISTS (SELECT 1 FROM %2$I x WHERE x.id = %3$I))',
      split_part(t,':',1), split_part(t,':',2), split_part(t,':',3));
    EXECUTE format('GRANT SELECT ON %I TO gatex_dash', split_part(t,':',1));
  END LOOP;
END $$;
GRANT INSERT ON access_request_events, maintenance_events, transfer_answers, unit_import_rows, staff_skills TO gatex_dash;
GRANT DELETE ON help_questions, staff_skills, unit_import_rows TO gatex_dash;
GRANT SELECT (id, compound_id, kind, status, full_name, job_title, email, mobile, role_id, photo_file_id, language, theme, last_sign_in_at, totp_last_step, created_at) ON staff TO gatex_dash;
GRANT UPDATE (full_name, job_title, photo_file_id, language, theme, status) ON staff TO gatex_dash;
CREATE POLICY dash_compound ON compounds TO gatex_dash USING (id = (SELECT my_staff_compound())) WITH CHECK (id = (SELECT my_staff_compound()));
GRANT SELECT, UPDATE (office_phone, office_address, security_phone, email, office_hours, fee_due_day) ON compounds TO gatex_dash;
CREATE POLICY dash_reasons ON decision_reasons FOR SELECT TO gatex_dash USING (true);
CREATE POLICY dash_roles   ON roles FOR SELECT TO gatex_dash USING (kind = 'compound');
CREATE POLICY dash_role_p  ON role_permissions FOR SELECT TO gatex_dash USING (EXISTS (SELECT 1 FROM roles r WHERE r.id = role_id));
GRANT SELECT ON decision_reasons, roles, role_permissions TO gatex_dash;
CREATE POLICY dash_own ON staff_notifications  TO gatex_dash USING (staff_id = (SELECT actor('staff')));
CREATE POLICY dash_own ON staff_alert_settings TO gatex_dash USING (staff_id = (SELECT actor('staff')));
GRANT SELECT, UPDATE (read_at) ON staff_notifications TO gatex_dash;
GRANT SELECT, INSERT, UPDATE (enabled) ON staff_alert_settings TO gatex_dash;
CREATE POLICY dash_tell ON notifications FOR INSERT TO gatex_dash WITH CHECK (compound_id = (SELECT my_staff_compound()));
GRANT INSERT (user_id, compound_id, topic, title, body, link) ON notifications TO gatex_dash;
CREATE POLICY dash_files ON files FOR SELECT TO gatex_dash USING (uploaded_by_staff_id = (SELECT actor('staff'))
  OR EXISTS (SELECT 1 FROM access_request_documents x WHERE x.file_id = files.id) OR EXISTS (SELECT 1 FROM unit_members x WHERE x.photo_file_id = files.id)
  OR EXISTS (SELECT 1 FROM profile_changes x WHERE x.new_file_id = files.id) OR EXISTS (SELECT 1 FROM household_requests x WHERE x.new_file_id = files.id)
  OR EXISTS (SELECT 1 FROM ownership_transfers x WHERE files.id IN (x.contract_file_id, x.buyer_id_file_id)) OR EXISTS (SELECT 1 FROM maintenance_photos x WHERE x.file_id = files.id)
  OR EXISTS (SELECT 1 FROM posts x WHERE x.photo_file_id = files.id) OR EXISTS (SELECT 1 FROM facilities x WHERE x.photo_file_id = files.id)
  OR EXISTS (SELECT 1 FROM login_changes x WHERE x.id_file_id = files.id));
CREATE POLICY dash_add_files ON files FOR INSERT TO gatex_dash WITH CHECK (uploaded_by_staff_id = (SELECT actor('staff')));
GRANT SELECT, INSERT (storage_key, content_type, size_bytes, uploaded_by_staff_id) ON files TO gatex_dash;
CREATE POLICY dash_logins ON login_changes FOR SELECT TO gatex_dash USING (EXISTS (SELECT 1 FROM unit_members m WHERE m.user_id = login_changes.user_id AND m.status = 'active'));
GRANT SELECT ON login_changes TO gatex_dash;
GRANT EXECUTE ON FUNCTION staff_add_owner, staff_start_rental, staff_end_residency, staff_remove_member, staff_remove_unit, staff_close_slot, staff_approve_login,
  staff_stop_login, staff_approve_transfer, add_facility, add_employee, assign_role, set_permission, dash_overview, count_waiting TO gatex_dash;
GRANT SELECT ON fee_balances TO gatex_dash;

-- 7d. GateX admins work across compounds, so rows aren't limited, but secrets and residents' private data are left out.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['compounds','areas','unit_types','gates','facilities','help_questions','units','roles','role_permissions','staff_permissions','activity_log','otp_limits','otp_daily_usage',
    'access_requests','access_request_documents','access_request_events','ownership_transfers','transfer_answers','profile_changes','household_requests','unit_members','decision_reasons','files','staff','admins'] LOOP
    EXECUTE format('CREATE POLICY admin_all ON %I TO gatex_admin USING ((SELECT actor(''admin'')) IS NOT NULL) WITH CHECK ((SELECT actor(''admin'')) IS NOT NULL)', t);
    IF t NOT IN ('staff','admins') THEN EXECUTE format('GRANT SELECT ON %I TO gatex_admin', t); END IF;
  END LOOP; END $$;
GRANT SELECT (id, compound_id, kind, status, full_name, job_title, email, mobile, role_id, last_sign_in_at) ON staff TO gatex_admin;
GRANT SELECT (id, full_name, email, is_super, role_id, status, language, last_sign_in_at) ON admins TO gatex_admin;
GRANT INSERT, UPDATE ON areas, unit_types, gates, facilities TO gatex_admin;
GRANT EXECUTE ON FUNCTION facility_hours_ok TO gatex_dash, gatex_admin;
GRANT EXECUTE ON FUNCTION facility_times, overlapping TO gatex_app, gatex_dash;
GRANT INSERT (compound_id, admin_id, section, action, about, link) ON activity_log TO gatex_admin;
GRANT INSERT (storage_key, content_type, size_bytes, uploaded_by_admin_id) ON files TO gatex_admin;
GRANT INSERT (transfer_id, member_id, accepted, signed_file_id, recorded_by_admin) ON transfer_answers TO gatex_admin;   -- an owner's signed paper
-- An admin can only sign their own name.
CREATE POLICY admin_own_name ON activity_log AS RESTRICTIVE FOR INSERT TO gatex_admin WITH CHECK (admin_id = (SELECT actor('admin')));
CREATE POLICY admin_own_name ON files        AS RESTRICTIVE FOR INSERT TO gatex_admin WITH CHECK (uploaded_by_admin_id = (SELECT actor('admin')));
CREATE POLICY admin_own_name ON transfer_answers AS RESTRICTIVE FOR INSERT TO gatex_admin WITH CHECK (recorded_by_admin = (SELECT actor('admin')));
GRANT UPDATE (status, reason_code, note, decided_by_admin, decided_at, unit_id, needed_document) ON access_requests TO gatex_admin;
GRANT UPDATE (status, reason_code, note, decided_by_admin, decided_at) ON profile_changes, household_requests, ownership_transfers TO gatex_admin;
GRANT EXECUTE ON FUNCTION create_compound, set_compound_status, add_facility, add_employee, assign_role, set_permission, add_role, set_role_permission, add_admin,
  staff_approve_transfer TO gatex_admin;

-- 7e. Timed jobs.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT relname FROM pg_class WHERE relkind IN ('r','p') AND NOT relispartition AND relnamespace = 'public'::regnamespace LOOP
    EXECUTE format('CREATE POLICY jobs_all ON %I TO gatex_jobs USING (true) WITH CHECK (true)', t);
  END LOOP; END $$;
GRANT SELECT ON compounds, units_daily TO gatex_jobs;
GRANT SELECT, DELETE ON web_sessions, app_devices, pass_day_counts, facility_day_counts, notifications, staff_notifications TO gatex_jobs;
GRANT SELECT, UPDATE (status) ON guest_passes TO gatex_jobs;
GRANT EXECUTE ON PROCEDURE run_daily_jobs, run_daily_cleanup TO gatex_jobs;
GRANT EXECUTE ON FUNCTION run_compound_day, run_hourly_jobs, publish_due_posts, ensure_partitions, rollup_gate_day, snapshot_units, snapshot_compound, create_monthly_fees TO gatex_jobs;
-- helpers used inside the rules above
GRANT EXECUTE ON FUNCTION actor, my_residencies, my_family_residencies, my_pass_residencies, my_units, my_compounds, my_staff_compound TO gatex_auth, gatex_app, gatex_dash, gatex_admin, gatex_jobs;
