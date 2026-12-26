-- Actions behind a permission. Each one checks it and writes the log.
-- p_staff = the employee doing it, p_admin = the GateX admin doing it. Give exactly one.

-- A new compound and its first manager. The API emails the link whose hash it passes here.
CREATE FUNCTION create_compound(p_admin bigint, p_name text, p_manager_name text, p_manager_email text, p_link_hash bytea)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint; v_staff bigint;
BEGIN
  PERFORM require_permission(NULL, p_admin, 'compounds', NULL);
  INSERT INTO compounds (name) VALUES (p_name) RETURNING id INTO v_id;
  INSERT INTO staff (compound_id, kind, full_name, email, role_id, invited_by_admin)
  VALUES (v_id, 'office', p_manager_name, p_manager_email, (SELECT id FROM roles WHERE kind = 'compound' AND name_en = 'Manager'), p_admin)
  RETURNING id INTO v_staff;
  INSERT INTO staff_links (token_hash, staff_id, purpose, expires_at) VALUES (p_link_hash, v_staff, 'invite', now() + interval '7 days');
  INSERT INTO activity_log (compound_id, admin_id, section, action, about) VALUES (v_id, p_admin, 'platform', 'Added a compound', p_name);
  RETURN v_id;
END $$;

-- Opens a compound to residents, or stops it. It can't open half set up.
CREATE FUNCTION set_compound_status(p_admin bigint, p_compound bigint, p_status compound_status) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_name text;
BEGIN
  PERFORM require_permission(NULL, p_admin, 'compounds', NULL);
  SELECT name INTO v_name FROM compounds WHERE id = p_compound FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'compound_not_found' USING ERRCODE = 'P0002'; END IF;
  IF p_status = 'live' AND NOT (
       EXISTS (SELECT 1 FROM areas WHERE compound_id = p_compound)
       AND EXISTS (SELECT 1 FROM unit_types WHERE compound_id = p_compound)
       AND EXISTS (SELECT 1 FROM gates WHERE compound_id = p_compound AND removed_at IS NULL)
       AND EXISTS (SELECT 1 FROM staff s JOIN staff_permissions p ON p.staff_id = s.id AND p.page = 'team' AND p.level = 2
                    WHERE s.compound_id = p_compound AND s.status = 'active')) THEN
    RAISE EXCEPTION 'setup_not_finished' USING ERRCODE = 'P0001';
  END IF;
  UPDATE compounds SET status = p_status WHERE id = p_compound;
  IF p_status = 'stopped' THEN
    DELETE FROM web_sessions WHERE staff_id IN (SELECT id FROM staff WHERE compound_id = p_compound);
    DELETE FROM app_devices  WHERE staff_id IN (SELECT id FROM staff WHERE compound_id = p_compound);
  END IF;
  INSERT INTO activity_log (compound_id, admin_id, section, action, about)
  VALUES (p_compound, p_admin, 'platform', 'Changed the compound to ' || p_status, v_name);
END $$;

CREATE FUNCTION add_facility(p_staff bigint, p_admin bigint, p_compound bigint, p_name_en text, p_name_ar text, p_mode booking_mode,
                             p_capacity smallint, p_max_per_booking smallint, p_minutes smallint, p_hours jsonb) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM require_permission(p_staff, p_admin, 'add_facilities', p_compound);
  INSERT INTO facilities (compound_id, name_en, name_ar, mode, capacity, max_per_booking, session_minutes, hours)
  VALUES (p_compound, p_name_en, p_name_ar, p_mode, p_capacity, p_max_per_booking, p_minutes, p_hours) RETURNING id INTO v_id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about)
  VALUES (p_compound, p_staff, p_admin, 'facilities', 'Added a facility', p_name_en);
  RETURN v_id;
END $$;

-- An employee can only give permissions they have themselves. Admins can give any.
CREATE FUNCTION check_not_stronger(p_staff bigint, p_role bigint) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF p_staff IS NOT NULL AND EXISTS (SELECT 1 FROM role_permissions r WHERE r.role_id = p_role AND NOT EXISTS
       (SELECT 1 FROM staff_permissions p WHERE p.staff_id = p_staff AND p.page = r.page AND p.level >= r.level)) THEN
    RAISE EXCEPTION 'role_is_stronger_than_yours' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- Nor can they change somebody who can do more than they can.
CREATE FUNCTION check_person_not_stronger(p_staff bigint, p_employee bigint) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF p_staff IS NOT NULL AND EXISTS (SELECT 1 FROM staff_permissions x WHERE x.staff_id = p_employee AND NOT EXISTS
       (SELECT 1 FROM staff_permissions p WHERE p.staff_id = p_staff AND p.page = x.page AND p.level >= x.level)) THEN
    RAISE EXCEPTION 'stronger_than_you' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- p_link_hash: office employees get an email link. Technicians and guards sign in with a code.
CREATE FUNCTION add_employee(p_staff bigint, p_admin bigint, p_compound bigint, p_kind staff_kind, p_name text, p_email text,
                             p_mobile text, p_role bigint, p_gate bigint, p_link_hash bytea) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM require_permission(p_staff, p_admin, 'add_employees', p_compound);
  PERFORM check_not_stronger(p_staff, p_role);
  INSERT INTO staff (compound_id, kind, full_name, email, mobile, role_id, gate_id, invited_by, invited_by_admin)
  VALUES (p_compound, p_kind, p_name, p_email, p_mobile, p_role, p_gate, p_staff, p_admin) RETURNING id INTO v_id;
  IF p_kind = 'office' THEN
    INSERT INTO staff_links (token_hash, staff_id, purpose, expires_at) VALUES (p_link_hash, v_id, 'invite', now() + interval '7 days');
  END IF;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about)
  VALUES (p_compound, p_staff, p_admin, 'settings_team', 'Added an employee', p_name);
  RETURN v_id;
END $$;

-- p_role empty = custom: the employee keeps their permissions, and set_permission can then change them.
CREATE FUNCTION assign_role(p_staff bigint, p_admin bigint, p_employee bigint, p_role bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s staff;
BEGIN
  SELECT * INTO s FROM staff WHERE id = p_employee AND kind = 'office' FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'employee_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM require_permission(p_staff, p_admin, 'team', s.compound_id);
  PERFORM check_person_not_stronger(p_staff, s.id);
  PERFORM check_not_stronger(p_staff, p_role);
  UPDATE staff SET role_id = p_role WHERE id = s.id;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (s.compound_id, p_staff, p_admin,
    'settings_team', 'Changed a role to ' || coalesce((SELECT name_en FROM roles WHERE id = p_role), 'Custom'), s.full_name);
END $$;

-- One permission of an employee without a role. p_level empty = take it away.
CREATE FUNCTION set_permission(p_staff bigint, p_admin bigint, p_employee bigint, p_page dash_page, p_level smallint)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE s staff;
BEGIN
  SELECT * INTO s FROM staff WHERE id = p_employee AND kind = 'office' FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'employee_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM require_permission(p_staff, p_admin, 'team', s.compound_id);
  PERFORM check_person_not_stronger(p_staff, s.id);
  IF p_staff IS NOT NULL AND p_level IS NOT NULL THEN
    PERFORM require_permission(p_staff, NULL, p_page, s.compound_id, p_level);       -- can't give what they don't have
  END IF;
  IF p_level IS NULL THEN
    DELETE FROM staff_permissions WHERE staff_id = s.id AND page = p_page;
  ELSE
    INSERT INTO staff_permissions VALUES (s.id, p_page, p_level)
    ON CONFLICT (staff_id, page) DO UPDATE SET level = excluded.level;
  END IF;
  INSERT INTO activity_log (compound_id, staff_id, admin_id, section, action, about) VALUES (s.compound_id, p_staff, p_admin,
    'settings_team', 'Changed the permission ' || p_page, s.full_name);
END $$;

-- Roles of compounds need the roles permission. Roles of admins, and admins themselves, need a super admin,
-- so nobody can raise their own access.
CREATE FUNCTION require_role_editor(p_admin bigint, p_kind text) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  PERFORM require_permission(NULL, p_admin, 'roles', NULL);
  IF p_kind = 'admin' AND NOT (SELECT is_super FROM admins WHERE id = p_admin) THEN
    RAISE EXCEPTION 'super_admin_only' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION add_role(p_admin bigint, p_kind text, p_name_en text, p_name_ar text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM require_role_editor(p_admin, p_kind);
  INSERT INTO roles (kind, name_en, name_ar) VALUES (p_kind, p_name_en, p_name_ar) RETURNING id INTO v_id;
  INSERT INTO activity_log (admin_id, section, action, about) VALUES (p_admin, 'platform', 'Added a role', p_name_en);
  RETURN v_id;
END $$;

-- One permission of a role. p_level empty = take it away. Everyone with the role changes at once.
CREATE FUNCTION set_role_permission(p_admin bigint, p_role bigint, p_page dash_page, p_level smallint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r roles;
BEGIN
  SELECT * INTO r FROM roles WHERE id = p_role FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM require_role_editor(p_admin, r.kind);
  IF p_level IS NULL THEN
    DELETE FROM role_permissions WHERE role_id = r.id AND page = p_page;
  ELSE
    INSERT INTO role_permissions VALUES (r.id, p_page, p_level)
    ON CONFLICT (role_id, page) DO UPDATE SET level = excluded.level;
  END IF;
  INSERT INTO activity_log (admin_id, section, action, about) VALUES (p_admin, 'platform',
    CASE WHEN p_level IS NULL THEN 'Removed ' WHEN p_level = 1 THEN 'Allowed viewing ' ELSE 'Allowed ' END || p_page, r.name_en);
END $$;

CREATE FUNCTION add_admin(p_admin bigint, p_name text, p_email text, p_role bigint, p_link_hash bytea) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM require_role_editor(p_admin, 'admin');
  INSERT INTO admins (full_name, email, role_id, invited_by) VALUES (p_name, p_email, p_role, p_admin) RETURNING id INTO v_id;
  INSERT INTO staff_links (token_hash, admin_id, purpose, expires_at) VALUES (p_link_hash, v_id, 'invite', now() + interval '7 days');
  INSERT INTO activity_log (admin_id, section, action, about) VALUES (p_admin, 'platform', 'Added an admin', p_name);
  RETURN v_id;
END $$;
