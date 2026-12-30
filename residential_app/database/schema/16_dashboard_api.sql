-- What the compound dashboard needs besides the tables. Each action checks the permission, does the work and writes the log in one step.

-- The number of somebody who asks for access. Employees can't read users.
CREATE FUNCTION request_applicant(p_id bigint) RETURNS TABLE (mobile text, mobile_proven boolean) LANGUAGE sql STABLE AS $$
  SELECT u.mobile, u.mobile_proven FROM access_requests r JOIN users u ON u.id = r.user_id WHERE r.id = p_id AND r.compound_id = my_staff_compound();
$$;

-- p_unit = the apartment to give access to. Empty = reject, with a reason.
CREATE FUNCTION decide_access(p_staff bigint, p_admin bigint, p_id bigint, p_unit bigint, p_reason text, p_note text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r access_requests; v_mobile text; v_res bigint; v_number text;
BEGIN
  SELECT * INTO r FROM access_requests WHERE id = p_id FOR UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'access_requests', r.compound_id);
  IF r.status NOT IN ('waiting','document_needed') THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = 'P0001'; END IF;
  IF p_unit IS NULL THEN
    PERFORM check_reason(p_reason, 'access');
    UPDATE access_requests SET status = 'rejected', reason_code = p_reason, note = p_note, decided_by = p_staff, decided_by_admin = p_admin, decided_at = now() WHERE id = r.id;
  ELSE
    SELECT number INTO v_number FROM units WHERE id = p_unit AND compound_id = r.compound_id AND removed_at IS NULL FOR NO KEY UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT mobile INTO v_mobile FROM users WHERE id = r.user_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'account_deleted' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM unit_members WHERE unit_id = p_unit AND status = 'active' AND (user_id = r.user_id OR contract_mobile = v_mobile)) THEN
      RAISE EXCEPTION 'already_has_access' USING ERRCODE = 'P0001';
    END IF;
    IF r.role = 'owner' THEN
      PERFORM add_owner(p_unit, r.user_id, r.full_name, v_mobile, p_staff);
    ELSE
      IF EXISTS (SELECT 1 FROM residencies WHERE unit_id = p_unit AND kind = 'tenant' AND ended_at IS NULL) THEN
        RAISE EXCEPTION 'already_rented' USING ERRCODE = 'P0001';
      END IF;
      v_res := start_rental(p_unit, r.full_name, v_mobile, r.rental_ends_on, p_staff);
      UPDATE unit_members SET user_id = r.user_id WHERE residency_id = v_res AND role = 'tenant';   -- the person who asked, whatever their number
    END IF;
    UPDATE access_requests SET status = 'approved', unit_id = p_unit, reason_code = NULL, note = p_note, decided_by = p_staff, decided_by_admin = p_admin, decided_at = now() WHERE id = r.id;
  END IF;
  INSERT INTO access_request_events (request_id, event, staff_id, admin_id, note)
  VALUES (r.id, CASE WHEN p_unit IS NULL THEN 'rejected' ELSE 'approved' END, p_staff, p_admin, p_note);
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (r.compound_id, p_staff, p_admin, 'approvals',
    CASE WHEN p_unit IS NULL THEN 'Rejected an apartment request' ELSE 'Approved an apartment request' END, r.full_name || ', ' || coalesce(v_number, r.unit_number));
END $$;

-- A rejection needs a reason made for that queue.
CREATE FUNCTION check_reason(p_reason text, p_flow text) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM decision_reasons WHERE code = p_reason AND flow = p_flow) THEN RAISE EXCEPTION 'reason_needed' USING ERRCODE = 'P0001'; END IF;
END $$;

-- Approving changes the person's details in this compound only.
CREATE FUNCTION decide_profile_change(p_staff bigint, p_admin bigint, p_id bigint, p_approve boolean, p_reason text, p_note text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r profile_changes; v_name text;
BEGIN
  SELECT * INTO r FROM profile_changes WHERE id = p_id FOR UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'profile_changes', r.compound_id);
  IF r.status <> 'waiting' THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = 'P0001'; END IF;
  IF NOT p_approve THEN PERFORM check_reason(p_reason, 'profile'); END IF;
  SELECT full_name INTO v_name FROM unit_members WHERE user_id = r.user_id AND compound_id = r.compound_id AND unit_id = r.unit_id ORDER BY (status = 'active') DESC, id DESC LIMIT 1;
  IF p_approve THEN
    UPDATE unit_members SET
      full_name       = CASE WHEN r.field = 'name'   THEN r.new_value ELSE full_name END,
      contract_mobile = CASE WHEN r.field = 'mobile' THEN r.new_value ELSE contract_mobile END,
      email           = CASE WHEN r.field = 'email'  THEN r.new_value ELSE email END,
      photo_file_id   = CASE WHEN r.field = 'photo'  THEN r.new_file_id ELSE photo_file_id END
     WHERE user_id = r.user_id AND compound_id = r.compound_id AND status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'moved_out' USING ERRCODE = 'P0001'; END IF;
  END IF;
  UPDATE profile_changes SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END::request_status, reason_code = CASE WHEN NOT p_approve THEN p_reason END,
         note = p_note, decided_by = p_staff, decided_by_admin = p_admin, decided_at = now() WHERE id = r.id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (r.compound_id, p_staff, p_admin, 'approvals',
    CASE WHEN p_approve THEN 'Approved a new ' ELSE 'Rejected a new ' END || r.field, coalesce(v_name, 'A resident'));
END $$;

CREATE FUNCTION decide_household_request(p_staff bigint, p_admin bigint, p_id bigint, p_approve boolean, p_reason text, p_note text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r household_requests; m unit_members;
BEGIN
  SELECT * INTO r FROM household_requests WHERE id = p_id FOR UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'household', r.compound_id);
  IF r.status <> 'waiting' THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO m FROM unit_members WHERE id = r.member_id FOR UPDATE;
  IF p_approve AND m.status NOT IN ('active','waiting') THEN RAISE EXCEPTION 'moved_out' USING ERRCODE = 'P0001'; END IF;
  IF p_approve THEN
    UPDATE unit_members SET
      status            = CASE WHEN r.kind = 'new_member'   THEN 'active' ELSE status END,
      approved_at       = CASE WHEN r.kind = 'new_member'   THEN now() ELSE approved_at END,
      can_create_passes = CASE WHEN r.kind = 'pass_access'  THEN r.new_can_create_passes ELSE can_create_passes END,
      photo_file_id     = CASE WHEN r.kind = 'photo'        THEN r.new_file_id ELSE photo_file_id END,
      contract_mobile   = CASE WHEN r.kind = 'mobile'       THEN r.new_value ELSE contract_mobile END,
      full_name         = CASE WHEN r.kind = 'name'         THEN r.new_value ELSE full_name END,
      relationship      = CASE WHEN r.kind = 'relationship' THEN r.new_value::relationship ELSE relationship END,
      email             = CASE WHEN r.kind = 'email'        THEN r.new_value ELSE email END
     WHERE id = m.id;
    IF r.kind = 'new_member' THEN      -- somebody who already uses the app gets in without signing in again
      PERFORM link_invitations(id) FROM users WHERE mobile = m.contract_mobile AND mobile_proven;
    ELSIF r.kind = 'pass_access' AND NOT r.new_can_create_passes THEN      -- the passes they made would still open the gate
      UPDATE guest_passes SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = p_staff, reason_code = 'pass.not_allowed'
       WHERE residency_id = m.residency_id AND created_by = m.user_id AND status = 'active';
    END IF;
  ELSE
    PERFORM check_reason(p_reason, 'household');
    IF r.kind = 'new_member' AND m.status = 'waiting' THEN UPDATE unit_members SET status = 'rejected' WHERE id = m.id; END IF;
  END IF;
  UPDATE household_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END::request_status, reason_code = CASE WHEN NOT p_approve THEN p_reason END,
         note = p_note, decided_by = p_staff, decided_by_admin = p_admin, decided_at = now() WHERE id = r.id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (r.compound_id, p_staff, p_admin, 'approvals',
    CASE WHEN p_approve THEN 'Approved a household change' ELSE 'Rejected a household change' END, m.full_name);
END $$;

-- Opens an hour that was closed. Bookings cancelled by closing it stay cancelled.
CREATE FUNCTION staff_open_slot(p_staff bigint, p_facility bigint, p_day date, p_time time) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM require_permission(p_staff, NULL, 'facilities', (SELECT compound_id FROM facilities WHERE id = p_facility));
  UPDATE facility_slots SET is_closed = false, closed_by = NULL WHERE facility_id = p_facility AND day = p_day AND start_time = p_time;
END $$;

-- Stops an employee, or gives access back. Never yourself, so a compound always keeps somebody who can manage the team.
CREATE FUNCTION set_employee_access(p_staff bigint, p_admin bigint, p_employee bigint, p_on boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s staff;
BEGIN
  SELECT * INTO s FROM staff WHERE id = p_employee FOR NO KEY UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'team', s.compound_id);
  IF s.id = p_staff THEN RAISE EXCEPTION 'not_yourself' USING ERRCODE = 'P0001'; END IF;
  PERFORM check_person_not_stronger(p_staff, s.id);
  UPDATE staff SET status = CASE WHEN NOT p_on THEN 'stopped' WHEN kind = 'office' AND password_hash IS NULL THEN 'invited' ELSE 'active' END::staff_status WHERE id = s.id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (s.compound_id, p_staff, p_admin, 'settings_team',
    CASE WHEN p_on THEN 'Gave access back' ELSE 'Stopped access' END, s.full_name);
END $$;

-- For an employee who lost their phone: they set up the authenticator app again at the next sign-in. Never for yourself.
CREATE FUNCTION reset_second_step(p_staff bigint, p_admin bigint, p_employee bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s staff;
BEGIN
  SELECT * INTO s FROM staff WHERE id = p_employee FOR NO KEY UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'team', s.compound_id);
  IF s.id = p_staff THEN RAISE EXCEPTION 'not_yourself' USING ERRCODE = 'P0001'; END IF;
  PERFORM check_person_not_stronger(p_staff, s.id);
  UPDATE staff SET totp_secret = NULL, totp_last_step = NULL WHERE id = s.id;
  DELETE FROM web_sessions WHERE staff_id = s.id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (s.compound_id, p_staff, p_admin, 'settings_team', 'Reset the sign-in codes', s.full_name);
END $$;

-- A new invitation link. The old one stops working. Returns where to send it.
CREATE FUNCTION renew_invitation(p_staff bigint, p_admin bigint, p_employee bigint, p_link_hash bytea) RETURNS text LANGUAGE plpgsql AS $$
DECLARE s staff;
BEGIN
  SELECT * INTO s FROM staff WHERE id = p_employee FOR NO KEY UPDATE;
  PERFORM require_permission(p_staff, p_admin, 'add_employees', s.compound_id);
  IF s.kind <> 'office' OR s.status <> 'invited' THEN RAISE EXCEPTION 'not_invited' USING ERRCODE = 'P0001'; END IF;
  DELETE FROM staff_links WHERE staff_id = s.id;
  INSERT INTO staff_links (token_hash, staff_id, purpose, expires_at) VALUES (p_link_hash, s.id, 'invite', now() + interval '7 days');
  RETURN s.email;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT oid FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('request_applicant','decide_access','check_reason','decide_profile_change',
    'decide_household_request','staff_open_slot','set_employee_access','reset_second_step','renew_invitation') LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public, pg_temp', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF f::text NOT LIKE 'check_reason%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO gatex_dash', f); END IF;
  END LOOP; END $$;
GRANT INSERT ON access_request_events TO gatex_dash;
-- An employee signs events and stored files with their own name only.
CREATE POLICY dash_own_name ON access_request_events AS RESTRICTIVE FOR INSERT TO gatex_dash WITH CHECK (staff_id = (SELECT actor('staff')) AND admin_id IS NULL);
CREATE POLICY dash_own_name ON maintenance_events    AS RESTRICTIVE FOR INSERT TO gatex_dash WITH CHECK (staff_id = (SELECT actor('staff')));
