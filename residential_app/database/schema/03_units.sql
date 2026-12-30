-- Apartments, who lives in them, and rentals.
CREATE TYPE unit_status AS ENUM ('owner_lives','rented','empty');

CREATE TABLE units (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id  bigint NOT NULL REFERENCES compounds,
  area_id      bigint NOT NULL,
  unit_type_id bigint NOT NULL,
  number       text NOT NULL,                 -- 'A1-06', 'Villa 7'
  owner_name   text,                          -- main owner on paper; owner accounts are in unit_members
  owner_mobile text CHECK (owner_mobile ~ '^\+[1-9][0-9]{7,14}$'),
  status       unit_status NOT NULL DEFAULT 'empty',  -- kept by trigger, see below
  people_count smallint NOT NULL DEFAULT 0,           -- kept by trigger, see below
  created_at   timestamptz NOT NULL DEFAULT now(),
  removed_at   timestamptz,
  UNIQUE (compound_id, id),
  FOREIGN KEY (compound_id, area_id)      REFERENCES areas (compound_id, id),
  FOREIGN KEY (compound_id, unit_type_id) REFERENCES unit_types (compound_id, id)
);
CREATE UNIQUE INDEX units_number_uq ON units (compound_id, lower(number)) WHERE removed_at IS NULL;
CREATE INDEX units_area_ix       ON units (compound_id, area_id, status) WHERE removed_at IS NULL;
CREATE INDEX units_type_ix       ON units (compound_id, unit_type_id);
CREATE INDEX units_list_ix       ON units (compound_id, number) WHERE removed_at IS NULL;
CREATE INDEX units_owner_mobile_ix ON units (owner_mobile) WHERE owner_mobile IS NOT NULL;

ALTER TABLE users ADD FOREIGN KEY (current_unit_id) REFERENCES units;
CREATE INDEX users_current_unit_ix ON users (current_unit_id) WHERE current_unit_id IS NOT NULL;

CREATE TYPE residency_kind AS ENUM ('owner','tenant');

-- One household living in (or owning) a unit, from a start to an end. Passes, bookings,
-- requests and fees point here, so the next household never sees them.
-- The owners and their family share one row. A tenant and their family have another.
CREATE TABLE residencies (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id      bigint NOT NULL,
  unit_id          bigint NOT NULL,
  kind             residency_kind NOT NULL,
  started_at       timestamptz NOT NULL DEFAULT now(),
  contract_ends_on date,                      -- tenants only
  ended_at         timestamptz,
  started_by       bigint REFERENCES staff,
  ended_by         bigint REFERENCES staff,
  UNIQUE (compound_id, id),
  UNIQUE (unit_id, id),
  FOREIGN KEY (compound_id, unit_id) REFERENCES units (compound_id, id),
  CHECK ((kind = 'tenant') = (contract_ends_on IS NOT NULL)),
  CHECK (ended_at >= started_at),
  FOREIGN KEY (compound_id, started_by) REFERENCES staff (compound_id, id),
  FOREIGN KEY (compound_id, ended_by) REFERENCES staff (compound_id, id)
);
CREATE UNIQUE INDEX residencies_open_uq ON residencies (unit_id, kind) WHERE ended_at IS NULL;
CREATE INDEX residencies_ending_ix ON residencies (compound_id, contract_ends_on)
  WHERE ended_at IS NULL AND kind = 'tenant';

CREATE TYPE member_role   AS ENUM ('owner','tenant','household');
CREATE TYPE member_status AS ENUM ('waiting','active','rejected','removed');
CREATE TYPE relationship  AS ENUM ('family','domestic_staff','driver');

-- The link between a person and a unit. status = 'active' is the ONLY thing that
-- grants access: Digital ID, passes, bookings and requests all check this row.
CREATE TABLE unit_members (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id       bigint NOT NULL,
  unit_id           bigint NOT NULL,
  user_id           bigint REFERENCES users,  -- empty until they first sign in
  residency_id      bigint NOT NULL,          -- whose history they can see
  role              member_role NOT NULL,
  status            member_status NOT NULL,
  full_name         text NOT NULL,            -- as on this compound's contract
  contract_mobile   text NOT NULL CHECK (contract_mobile ~ '^\+[1-9][0-9]{7,14}$'),  -- contact number; NOT the sign-in number
  email             text,
  relationship      relationship,             -- household only
  can_create_passes boolean NOT NULL DEFAULT true,
  photo_file_id     bigint REFERENCES files,
  invite_code       text UNIQUE CHECK (length(invite_code) >= 20),              -- gatex.app/j/<code>
  added_by_user_id  bigint REFERENCES users,
  added_by_staff_id bigint REFERENCES staff,
  created_at        timestamptz NOT NULL DEFAULT now(),
  approved_at       timestamptz,
  removed_at        timestamptz,
  UNIQUE (compound_id, id),
  FOREIGN KEY (compound_id, unit_id)   REFERENCES units (compound_id, id),
  FOREIGN KEY (unit_id, residency_id)  REFERENCES residencies (unit_id, id),
  CHECK ((role = 'household') = (relationship IS NOT NULL)),
  CHECK ((status = 'removed') = (removed_at IS NOT NULL)),
  FOREIGN KEY (compound_id, added_by_staff_id) REFERENCES staff (compound_id, id)
);
CREATE UNIQUE INDEX unit_members_mobile_uq ON unit_members (unit_id, contract_mobile)
  WHERE status IN ('waiting','active');
CREATE UNIQUE INDEX unit_members_person_uq ON unit_members (unit_id, user_id)
  WHERE status IN ('waiting','active');
-- A unit can have several owners. Limits are counted per unit, never per owner.
CREATE UNIQUE INDEX unit_members_tenant_uq ON unit_members (unit_id)
  WHERE role = 'tenant' AND status = 'active';
CREATE INDEX unit_members_user_ix   ON unit_members (user_id, status) INCLUDE (unit_id, compound_id, role, residency_id);
CREATE INDEX unit_members_unit_ix   ON unit_members (unit_id, status);
CREATE INDEX unit_members_mobile_ix ON unit_members (contract_mobile) WHERE user_id IS NULL;  -- link on first sign-in
CREATE INDEX unit_members_residency_ix ON unit_members (residency_id);

-- Secret behind the 60-second Digital ID code. Kept apart so a normal member query can't leak it.
CREATE TABLE digital_ids (
  member_id  bigint PRIMARY KEY REFERENCES unit_members ON DELETE CASCADE,
  secret     bytea NOT NULL,                  -- encrypt in the API before storing
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Keeps units.status and units.people_count right, so the unit list needs no counting.
CREATE FUNCTION refresh_unit_summary() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_unit bigint := coalesce(NEW.unit_id, OLD.unit_id);
BEGIN
  PERFORM 1 FROM units WHERE id = v_unit FOR NO KEY UPDATE;   -- one refresh at a time per unit
  UPDATE units u SET people_count = m.people, status = m.status
  FROM (SELECT (CASE WHEN count(*) FILTER (WHERE d.kind = 'tenant') > 0     -- rented: the tenant's side lives there
                     THEN count(*) FILTER (WHERE d.kind = 'tenant') ELSE count(*) END)::smallint AS people,
               (CASE WHEN count(*) FILTER (WHERE role = 'tenant') > 0 THEN 'rented'
                     WHEN count(*) FILTER (WHERE role = 'owner')  > 0 THEN 'owner_lives'
                     ELSE 'empty' END)::unit_status AS status
        FROM unit_members x JOIN residencies d ON d.id = x.residency_id
        WHERE x.unit_id = v_unit AND x.status = 'active') m
  WHERE u.id = v_unit AND (u.people_count, u.status) IS DISTINCT FROM (m.people, m.status);
  RETURN NULL;
END $$;
CREATE TRIGGER unit_members_summary AFTER INSERT OR DELETE OR UPDATE OF status, role ON unit_members
  FOR EACH ROW EXECUTE FUNCTION refresh_unit_summary();

-- Adds an owner. If the unit has owners already, the new one joins them and shares their history.
-- Selling the unit is different: see ownership_transfers.
CREATE FUNCTION add_owner(p_unit bigint, p_user bigint, p_name text, p_mobile text, p_staff bigint)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE u units; v_res bigint; v_member bigint;
BEGIN
  SELECT * INTO u FROM units WHERE id = p_unit AND removed_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT id INTO v_res FROM residencies WHERE unit_id = p_unit AND kind = 'owner' AND ended_at IS NULL;
  IF v_res IS NULL THEN
    INSERT INTO residencies (compound_id, unit_id, kind, started_by)
    VALUES (u.compound_id, p_unit, 'owner', p_staff) RETURNING id INTO v_res;
    -- the first owner ever to use the app also gets the fees billed before they joined
    IF NOT EXISTS (SELECT 1 FROM residencies WHERE unit_id = p_unit AND kind = 'owner' AND id <> v_res) THEN
      UPDATE service_fees SET residency_id = v_res WHERE unit_id = p_unit AND residency_id IS NULL;
    END IF;
  END IF;
  INSERT INTO unit_members (compound_id, unit_id, user_id, residency_id, role, status, full_name,
                            contract_mobile, added_by_staff_id, approved_at)
  VALUES (u.compound_id, p_unit, p_user, v_res, 'owner', 'active', p_name, p_mobile, p_staff, now())
  RETURNING id INTO v_member;
  RETURN v_member;
END $$;

-- Starts a rental. The tenant gets their own household. The owners keep the app and pay the fees.
CREATE FUNCTION start_rental(p_unit bigint, p_name text, p_mobile text, p_ends date, p_staff bigint)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_compound bigint; v_res bigint;
BEGIN
  SELECT compound_id INTO v_compound FROM units
   WHERE id = p_unit AND removed_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO residencies (compound_id, unit_id, kind, contract_ends_on, started_by)
  VALUES (v_compound, p_unit, 'tenant', p_ends, p_staff) RETURNING id INTO v_res;
  INSERT INTO unit_members (compound_id, unit_id, user_id, residency_id, role, status, full_name,
                            contract_mobile, added_by_staff_id, approved_at)
  VALUES (v_compound, p_unit, (SELECT id FROM users WHERE mobile = p_mobile AND mobile_proven), v_res, 'tenant', 'active',
          p_name, p_mobile, p_staff, now());
  RETURN v_res;
END $$;

-- The household leaves. Everyone in it loses access, and their future passes and bookings
-- are cancelled. The other household in the unit, if there is one, is not touched.
CREATE FUNCTION end_residency(p_residency bigint, p_staff bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d residencies; v_local timestamp;
BEGIN
  SELECT * INTO d FROM residencies WHERE id = p_residency;
  PERFORM 1 FROM units WHERE id = d.unit_id FOR NO KEY UPDATE;
  SELECT now() AT TIME ZONE timezone INTO v_local FROM compounds WHERE id = d.compound_id;
  UPDATE residencies SET ended_at = now(), ended_by = p_staff WHERE id = p_residency AND ended_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'residency_not_open' USING ERRCODE = 'P0002'; END IF;
  UPDATE household_requests q SET status = 'cancelled' FROM unit_members m
   WHERE m.id = q.member_id AND m.residency_id = p_residency AND q.status = 'waiting';
  UPDATE ownership_transfers SET status = 'cancelled' WHERE residency_id = p_residency AND status = 'waiting';
  UPDATE unit_members SET status = 'removed', removed_at = now()
   WHERE residency_id = p_residency AND status IN ('active','waiting');
  UPDATE guest_passes SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = p_staff,
         reason_code = 'pass.moved_out' WHERE residency_id = p_residency AND status = 'active';
  PERFORM 1 FROM bookings WHERE residency_id = p_residency AND status = 'booked' AND day + start_time > v_local
    ORDER BY id FOR UPDATE;
  PERFORM 1 FROM facility_slots s JOIN bookings b USING (facility_id, day, start_time)      -- same order: no deadlock
    WHERE b.residency_id = p_residency AND b.status = 'booked' AND s.day + s.start_time > v_local
    ORDER BY s.facility_id, s.day, s.start_time FOR UPDATE OF s;
  PERFORM 1 FROM facility_day_counts WHERE unit_id = d.unit_id AND day >= v_local::date
    ORDER BY facility_id, day FOR UPDATE;
  UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = p_staff,
         reason_code = 'booking.moved_out'
   WHERE residency_id = p_residency AND status = 'booked' AND day + start_time > v_local;
END $$;

-- Removes one person. The tenant, or the last owner, takes the whole household with them.
-- Otherwise only that person goes, and the passes they made stop working.
CREATE FUNCTION remove_member(p_member bigint, p_staff bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m unit_members;
BEGIN
  SELECT * INTO m FROM unit_members WHERE id = p_member;
  PERFORM 1 FROM units WHERE id = m.unit_id FOR NO KEY UPDATE;
  SELECT * INTO m FROM unit_members WHERE id = p_member AND status IN ('active','waiting') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'member_not_active' USING ERRCODE = 'P0002'; END IF;
  IF m.role = 'tenant' OR (m.role = 'owner' AND NOT EXISTS (SELECT 1 FROM unit_members
       WHERE residency_id = m.residency_id AND role = 'owner' AND status = 'active' AND id <> m.id)) THEN
    PERFORM end_residency(m.residency_id, p_staff);
    RETURN;
  END IF;
  UPDATE household_requests SET status = 'cancelled' WHERE member_id = m.id AND status = 'waiting';
  UPDATE unit_members SET status = 'removed', removed_at = now() WHERE id = m.id;
  UPDATE guest_passes SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = p_staff,
         reason_code = 'pass.member_removed'
   WHERE residency_id = m.residency_id AND created_by = m.user_id AND status = 'active';
END $$;

-- Removes an apartment. Everyone linked to it loses access at once; its history stays.
CREATE FUNCTION remove_unit(p_unit bigint, p_staff bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM 1 FROM units WHERE id = p_unit AND removed_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002'; END IF;
  FOR v_id IN SELECT id FROM residencies WHERE unit_id = p_unit AND ended_at IS NULL ORDER BY id LOOP
    PERFORM end_residency(v_id, p_staff);
  END LOOP;
  UPDATE access_requests SET status = 'cancelled' WHERE unit_id = p_unit AND status IN ('waiting','document_needed');
  UPDATE units SET removed_at = now() WHERE id = p_unit;
END $$;

-- The person deletes their account from the app, which the app stores require.
-- Access ends and personal details go. The compound keeps its own records of the apartment.
CREATE FUNCTION delete_account(p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_id bigint; v_mobile text;
BEGIN
  SELECT mobile INTO v_mobile FROM users WHERE id = p_user AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'user_not_found' USING ERRCODE = 'P0002'; END IF;
  FOR v_id IN SELECT id FROM unit_members WHERE user_id = p_user AND status IN ('active','waiting') ORDER BY unit_id LOOP
    PERFORM remove_member(v_id, NULL);
  END LOOP;
  DELETE FROM digital_ids WHERE member_id IN (SELECT id FROM unit_members WHERE user_id = p_user);
  UPDATE unit_members    SET email = NULL, photo_file_id = NULL WHERE user_id = p_user;
  UPDATE access_requests SET status = 'cancelled' WHERE user_id = p_user AND status IN ('waiting','document_needed');
  UPDATE profile_changes SET status = 'cancelled' WHERE user_id = p_user AND status = 'waiting';
  UPDATE posts           SET status = 'hidden'    WHERE author_user_id = p_user AND status IN ('waiting','published');
  DELETE FROM login_changes WHERE user_id = p_user;
  DELETE FROM saved_answers WHERE who = 'user' AND person = p_user;
  DELETE FROM notifications WHERE user_id = p_user;
  DELETE FROM web_sessions  WHERE user_id = p_user;
  DELETE FROM app_devices   WHERE user_id = p_user;
  DELETE FROM otp_codes     WHERE destination = v_mobile;
  UPDATE users SET mobile = NULL, password_hash = NULL, deleted_at = now(), current_unit_id = NULL WHERE id = p_user;
END $$;

-- Fills residency_id from who is creating the row, so the API can't get it wrong.
-- FOR SHARE makes it wait for a move-out that is happening at the same moment.
CREATE FUNCTION set_residency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_user bigint; v_passes boolean;
BEGIN
  IF TG_TABLE_NAME = 'guest_passes' THEN v_user := NEW.created_by; ELSE v_user := NEW.user_id; END IF;
  SELECT residency_id, can_create_passes INTO NEW.residency_id, v_passes FROM unit_members
   WHERE unit_id = NEW.unit_id AND user_id = v_user AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no_access_to_unit' USING ERRCODE = 'P0001'; END IF;
  IF TG_TABLE_NAME = 'guest_passes' AND NOT v_passes THEN       -- 'Digital ID only' members
    RAISE EXCEPTION 'passes_not_allowed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM compounds WHERE id = NEW.compound_id AND status = 'live') THEN
    RAISE EXCEPTION 'compound_not_live' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- Excel import: rows are checked here first and only become units after "confirm".
CREATE TABLE unit_imports (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id  bigint NOT NULL REFERENCES compounds,
  staff_id     bigint NOT NULL REFERENCES staff,
  file_name    text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  FOREIGN KEY (compound_id, staff_id) REFERENCES staff (compound_id, id)
);
CREATE INDEX unit_imports_compound_ix ON unit_imports (compound_id, created_at DESC);
CREATE TABLE unit_import_rows (
  import_id    bigint NOT NULL REFERENCES unit_imports ON DELETE CASCADE,
  row_no       smallint NOT NULL CHECK (row_no BETWEEN 1 AND 2000),
  number       text,
  area_name    text,
  type_name    text,
  owner_name   text,
  owner_mobile text,
  error        text CHECK (error IN ('duplicate_number','bad_mobile','unknown_area','unknown_type','missing_value')),
  PRIMARY KEY (import_id, row_no)
);
