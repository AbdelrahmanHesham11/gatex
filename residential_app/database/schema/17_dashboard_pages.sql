-- The rest of the compound dashboard: importing apartments, rentals, and telling employees what is new.

-- A rental that goes on. The tenant and their household keep everything.
CREATE FUNCTION staff_extend_rental(p_staff bigint, p_residency bigint, p_ends date) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM require_permission(p_staff, NULL, 'units', (SELECT compound_id FROM residencies WHERE id = p_residency));
  UPDATE residencies SET contract_ends_on = p_ends WHERE id = p_residency AND kind = 'tenant' AND ended_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'residency_not_open' USING ERRCODE = 'P0002'; END IF;
END $$;

-- Checks a file of apartments and returns the rows that need a fix. With p_save, and only when nothing is wrong,
-- it adds them all with their owners. Owners get in with their number. A file that isn't saved leaves nothing behind.
CREATE FUNCTION import_units(p_staff bigint, p_file text, p_rows jsonb, p_save boolean) RETURNS TABLE (row_no smallint, error text) LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE v_compound bigint; v_import bigint; r record; v_count integer;
BEGIN
  SELECT compound_id INTO v_compound FROM staff WHERE id = p_staff;
  PERFORM require_permission(p_staff, NULL, 'units', v_compound);
  INSERT INTO unit_imports (compound_id, staff_id, file_name) VALUES (v_compound, p_staff, p_file) RETURNING id INTO v_import;
  INSERT INTO unit_import_rows (import_id, row_no, number, area_name, type_name, owner_name, owner_mobile)
  SELECT v_import, x.row_no, nullif(btrim(x.number), ''), nullif(btrim(x.area), ''), nullif(btrim(x.type), ''), nullif(btrim(x.owner_name), ''), nullif(btrim(x.owner_mobile), '')
    FROM jsonb_to_recordset(p_rows) AS x(row_no smallint, number text, area text, type text, owner_name text, owner_mobile text);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE unit_import_rows i SET error = CASE
      WHEN i.number IS NULL OR i.area_name IS NULL OR i.type_name IS NULL OR (i.owner_mobile IS NOT NULL AND i.owner_name IS NULL) THEN 'missing_value'
      WHEN NOT EXISTS (SELECT 1 FROM areas a WHERE a.compound_id = v_compound AND lower(a.name) = lower(i.area_name)) THEN 'unknown_area'
      WHEN NOT EXISTS (SELECT 1 FROM unit_types t WHERE t.compound_id = v_compound AND lower(t.name) = lower(i.type_name)) THEN 'unknown_type'
      WHEN i.owner_mobile !~ '^\+[1-9][0-9]{7,14}$' THEN 'bad_mobile'
      WHEN d.again > 1 OR EXISTS (SELECT 1 FROM units u WHERE u.compound_id = v_compound AND u.removed_at IS NULL AND lower(u.number) = lower(i.number)) THEN 'duplicate_number' END
    FROM (SELECT n.row_no, row_number() OVER (PARTITION BY lower(n.number) ORDER BY n.row_no) AS again FROM unit_import_rows n WHERE n.import_id = v_import) d
   WHERE i.import_id = v_import AND d.row_no = i.row_no;
  IF NOT p_save OR EXISTS (SELECT 1 FROM unit_import_rows i WHERE i.import_id = v_import AND i.error IS NOT NULL) THEN
    RETURN QUERY SELECT i.row_no, i.error FROM unit_import_rows i WHERE i.import_id = v_import AND i.error IS NOT NULL ORDER BY i.row_no;
    DELETE FROM unit_imports WHERE id = v_import;
    RETURN;
  END IF;
  INSERT INTO units (compound_id, area_id, unit_type_id, number, owner_name, owner_mobile)
  SELECT v_compound, a.id, t.id, i.number, i.owner_name, i.owner_mobile FROM unit_import_rows i
    JOIN areas a ON a.compound_id = v_compound AND lower(a.name) = lower(i.area_name) JOIN unit_types t ON t.compound_id = v_compound AND lower(t.name) = lower(i.type_name)
   WHERE i.import_id = v_import ORDER BY i.row_no;
  FOR r IN SELECT u.id, i.owner_name, i.owner_mobile, p.id AS person FROM unit_import_rows i
             JOIN units u ON u.compound_id = v_compound AND u.removed_at IS NULL AND lower(u.number) = lower(i.number)
             LEFT JOIN users p ON p.mobile = i.owner_mobile AND p.mobile_proven AND p.deleted_at IS NULL
            WHERE i.import_id = v_import AND i.owner_mobile IS NOT NULL ORDER BY u.id LOOP
    PERFORM add_owner(r.id, r.person, r.owner_name, r.owner_mobile, p_staff);
  END LOOP;
  UPDATE unit_imports SET confirmed_at = now() WHERE id = v_import;
  INSERT INTO activity_log (compound_id, staff_id, section, action, about) VALUES (v_compound, p_staff, 'units', 'Imported apartments', v_count || ', ' || p_file);
END $$;

-- One line in the bell of every employee who may open that page and didn't turn this alert off, in their own language.
CREATE FUNCTION tell_staff(p_compound bigint, p_page dash_page, p_alert staff_alert, p_link text, p_en text, p_ar text, p_once text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO staff_notifications (staff_id, alert, title, link, once_key)
  SELECT s.id, p_alert, CASE s.language WHEN 'ar' THEN p_ar ELSE p_en END, p_link, p_once
    FROM staff s JOIN staff_permissions p ON p.staff_id = s.id AND p.page = p_page
    LEFT JOIN staff_alert_settings a ON a.staff_id = s.id AND a.alert = p_alert
   WHERE s.compound_id = p_compound AND s.kind = 'office' AND s.status = 'active' AND coalesce(a.enabled, true)
  ON CONFLICT (staff_id, once_key) WHERE once_key IS NOT NULL DO NOTHING;
$$;

CREATE FUNCTION tell_staff_new() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_name text; v_unit text;
BEGIN
  CASE TG_TABLE_NAME
  WHEN 'access_requests' THEN
    PERFORM tell_staff(NEW.compound_id, 'access_requests', 'new_request', '/apartments?id=' || NEW.id,
      NEW.full_name || ' asks to join ' || NEW.unit_number, NEW.full_name || ' يطلب الانضمام إلى ' || NEW.unit_number);
  WHEN 'ownership_transfers' THEN
    SELECT number INTO v_unit FROM units WHERE id = NEW.unit_id;
    PERFORM tell_staff(NEW.compound_id, 'access_requests', 'new_request', '/apartments?kind=transfers&id=' || NEW.id,
      v_unit || ' is being sold to ' || NEW.buyer_name, 'بيع ' || v_unit || ' إلى ' || NEW.buyer_name);
  WHEN 'profile_changes' THEN
    SELECT full_name INTO v_name FROM unit_members WHERE user_id = NEW.user_id AND unit_id = NEW.unit_id AND status = 'active';
    PERFORM tell_staff(NEW.compound_id, 'profile_changes', 'new_request', '/profiles?id=' || NEW.id,
      coalesce(v_name, 'A resident') || ' changed their profile', coalesce(v_name, 'أحد السكان') || ' عدّل بياناته');
  WHEN 'household_requests' THEN
    SELECT m.full_name, u.number INTO v_name, v_unit FROM unit_members m JOIN units u ON u.id = m.unit_id WHERE m.id = NEW.member_id;
    PERFORM tell_staff(NEW.compound_id, 'household', 'new_request', '/household?id=' || NEW.id,
      CASE NEW.kind WHEN 'new_member' THEN 'New household member in ' ELSE 'Household change in ' END || v_unit || ': ' || v_name,
      CASE NEW.kind WHEN 'new_member' THEN 'فرد جديد في ' ELSE 'تعديل بيانات فرد في ' END || v_unit || ': ' || v_name);
  WHEN 'maintenance_requests' THEN
    SELECT number INTO v_unit FROM units WHERE id = NEW.unit_id;
    PERFORM tell_staff(NEW.compound_id, 'maintenance', 'new_request', '/maintenance?id=' || NEW.id,
      'New repair in ' || v_unit || ': ' || left(coalesce(NEW.title, NEW.description), 60), 'طلب صيانة في ' || v_unit || ': ' || left(coalesce(NEW.title, NEW.description), 60));
  WHEN 'posts' THEN
    PERFORM tell_staff(NEW.compound_id, 'news', 'neighbour_post', '/news?tab=waiting',
      'A neighbour''s post is waiting: ' || left(coalesce(NEW.title_en, NEW.title_ar), 60), 'منشور جار ينتظر المراجعة: ' || left(coalesce(NEW.title_ar, NEW.title_en), 60));
  END CASE;
  RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['access_requests','ownership_transfers','profile_changes','household_requests','maintenance_requests'] LOOP
    EXECUTE format('CREATE TRIGGER z_tell_staff AFTER INSERT ON %I FOR EACH ROW EXECUTE FUNCTION tell_staff_new()', t);
  END LOOP; END $$;
CREATE TRIGGER z_tell_staff AFTER INSERT ON posts FOR EACH ROW WHEN (NEW.status = 'waiting') EXECUTE FUNCTION tell_staff_new();

-- 5 refused scans at one gate within 10 minutes: somebody may need help there. Told once an hour at most.
CREATE FUNCTION watch_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_gate text;
BEGIN
  IF (SELECT count(*) FROM (SELECT 1 FROM gate_entries WHERE compound_id = NEW.compound_id AND gate_id = NEW.gate_id AND NOT accepted
                               AND occurred_at > NEW.occurred_at - interval '10 minutes' AND occurred_at <= NEW.occurred_at LIMIT 5) q) >= 5 THEN
    SELECT name INTO v_gate FROM gates WHERE id = NEW.gate_id;
    PERFORM tell_staff(NEW.compound_id, 'gate_entries', 'gate_problem', '/entries?result=refused&gate_id=' || NEW.gate_id,
      'Many refused scans at ' || v_gate, 'رفض متكرر عند ' || v_gate, 'gate:' || NEW.gate_id || ':' || to_char(NEW.occurred_at, 'YYYYMMDDHH24'));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER gate_entries_watch AFTER INSERT ON gate_entries FOR EACH ROW WHEN (NOT NEW.accepted) EXECUTE FUNCTION watch_gate();

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT oid FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('staff_extend_rental','import_units','tell_staff','tell_staff_new','watch_gate') LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public, pg_temp', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP; END $$;
GRANT EXECUTE ON FUNCTION staff_extend_rental, import_units TO gatex_dash;
-- Only ones nothing points to: the foreign keys refuse the rest.
GRANT DELETE ON areas, unit_types TO gatex_dash;
