-- The three queues management decides: apartment access, profile changes, household members.
CREATE TYPE request_status AS ENUM ('waiting','document_needed','approved','rejected','cancelled');
CREATE TYPE document_kind  AS ENUM ('ownership_contract','rental_contract','id_card_front','id_card_back');

CREATE TABLE access_requests (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id        bigint NOT NULL REFERENCES compounds,
  user_id            bigint NOT NULL REFERENCES users,
  unit_number        text NOT NULL,           -- as the resident wrote it
  unit_id            bigint,                  -- the matching unit, if there is one
  role               member_role NOT NULL CHECK (role IN ('owner','tenant')),
  full_name          text NOT NULL,
  rental_ends_on     date,
  status             request_status NOT NULL DEFAULT 'waiting',
  needed_document    document_kind,           -- when management asks for another one
  notify_on_approval boolean NOT NULL DEFAULT false,
  reason_code        text REFERENCES decision_reasons,
  note               text,
  decided_by         bigint REFERENCES staff,
  decided_by_admin   bigint REFERENCES admins,   -- a GateX admin decided instead
  decided_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, unit_id)    REFERENCES units (compound_id, id),
  FOREIGN KEY (compound_id, decided_by) REFERENCES staff (compound_id, id),
  CHECK (role <> 'tenant' OR rental_ends_on IS NOT NULL),
  CHECK (status <> 'approved' OR unit_id IS NOT NULL),
  CHECK (status <> 'rejected' OR reason_code IS NOT NULL),
  CHECK (status NOT IN ('approved','rejected') OR (num_nonnulls(decided_by, decided_by_admin) = 1 AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX access_requests_open_uq ON access_requests (user_id, compound_id, lower(unit_number))
  WHERE status IN ('waiting','document_needed');
CREATE INDEX access_requests_queue_ix ON access_requests (compound_id, created_at)
  WHERE status IN ('waiting','document_needed');
CREATE INDEX access_requests_list_ix  ON access_requests (compound_id, created_at DESC);
CREATE INDEX access_requests_unit_ix  ON access_requests (unit_id);

CREATE TABLE access_request_documents (
  request_id bigint NOT NULL REFERENCES access_requests ON DELETE CASCADE,
  file_id    bigint NOT NULL REFERENCES files,
  kind       document_kind NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, file_id)
);

-- The history shown on the request page.
CREATE TABLE access_request_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES access_requests ON DELETE CASCADE,
  event      text NOT NULL CHECK (event IN ('sent','reminder','document_asked','document_sent',
                                            'unit_corrected','approved','rejected','cancelled')),
  staff_id   bigint REFERENCES staff,
  admin_id   bigint REFERENCES admins,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_request_events_ix ON access_request_events (request_id, created_at);

CREATE TYPE profile_field AS ENUM ('name','mobile','email','photo');

-- Approval changes unit_members in THIS compound only. It never touches the sign-in number.
CREATE TABLE profile_changes (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id        bigint NOT NULL REFERENCES compounds,
  user_id            bigint NOT NULL REFERENCES users,
  unit_id            bigint NOT NULL,         -- the apartment they sent it from
  field              profile_field NOT NULL,
  old_value          text,
  new_value          text,                    -- empty = remove (email)
  new_file_id        bigint REFERENCES files, -- photo; empty = remove
  mobile_verified_at timestamptz,             -- SMS code sent to the new number was right
  status             request_status NOT NULL DEFAULT 'waiting' CHECK (status <> 'document_needed'),
  reason_code        text REFERENCES decision_reasons,
  note               text,
  decided_by         bigint,
  decided_by_admin   bigint REFERENCES admins,   -- a GateX admin decided instead
  decided_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, unit_id)    REFERENCES units (compound_id, id),
  FOREIGN KEY (compound_id, decided_by) REFERENCES staff (compound_id, id),
  CHECK (field NOT IN ('name','mobile') OR new_value IS NOT NULL),
  CHECK (field <> 'mobile' OR mobile_verified_at IS NOT NULL),
  CHECK (status <> 'rejected' OR reason_code IS NOT NULL),
  CHECK (status NOT IN ('approved','rejected') OR (num_nonnulls(decided_by, decided_by_admin) = 1 AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX profile_changes_open_uq ON profile_changes (user_id, compound_id, field) WHERE status = 'waiting';
CREATE INDEX profile_changes_queue_ix ON profile_changes (compound_id, created_at) WHERE status = 'waiting';
CREATE INDEX profile_changes_list_ix  ON profile_changes (compound_id, created_at DESC);
CREATE INDEX profile_changes_user_ix  ON profile_changes (user_id, created_at DESC);

CREATE TYPE household_change AS ENUM ('new_member','pass_access','photo','mobile','name','relationship','email');

CREATE TABLE household_requests (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id           bigint NOT NULL,
  member_id             bigint NOT NULL,
  kind                  household_change NOT NULL,
  requested_by          bigint NOT NULL REFERENCES users,
  old_value             text,
  new_value             text,
  new_can_create_passes boolean,
  new_file_id           bigint REFERENCES files,
  mobile_verified_at    timestamptz,
  status                request_status NOT NULL DEFAULT 'waiting' CHECK (status <> 'document_needed'),
  reason_code           text REFERENCES decision_reasons,
  note                  text,
  decided_by            bigint,
  decided_by_admin   bigint REFERENCES admins,   -- a GateX admin decided instead
  decided_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, member_id)  REFERENCES unit_members (compound_id, id),
  FOREIGN KEY (compound_id, decided_by) REFERENCES staff (compound_id, id),
  CHECK (kind <> 'pass_access' OR new_can_create_passes IS NOT NULL),
  CHECK (kind <> 'name' OR new_value IS NOT NULL),
  CHECK (kind <> 'relationship' OR (new_value IS NOT NULL AND new_value IN ('family','domestic_staff','driver'))),
  CHECK (kind <> 'mobile' OR (new_value IS NOT NULL AND mobile_verified_at IS NOT NULL)),
  CHECK (status <> 'rejected' OR reason_code IS NOT NULL),
  CHECK (status NOT IN ('approved','rejected') OR (num_nonnulls(decided_by, decided_by_admin) = 1 AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX household_requests_open_uq ON household_requests (member_id, kind) WHERE status = 'waiting';
CREATE INDEX household_requests_queue_ix  ON household_requests (compound_id, created_at) WHERE status = 'waiting';
CREATE INDEX household_requests_list_ix   ON household_requests (compound_id, created_at DESC);
CREATE INDEX household_requests_member_ix ON household_requests (member_id);

-- An owner sells the apartment. They send the buyer's details, every other owner accepts, the fees
-- are paid, management checks the contract,
-- and approval ends the seller's household and starts an empty one for the buyer.
CREATE TABLE ownership_transfers (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id      bigint NOT NULL,
  unit_id          bigint NOT NULL,
  residency_id     bigint NOT NULL,           -- the seller's household; filled by the database
  requested_by     bigint NOT NULL REFERENCES users,
  buyer_name       text NOT NULL,
  buyer_mobile     text NOT NULL CHECK (buyer_mobile ~ '^\+[1-9][0-9]{7,14}$'),
  buyer_email      text,
  contract_file_id bigint NOT NULL REFERENCES files,
  buyer_id_file_id bigint REFERENCES files,
  status           request_status NOT NULL DEFAULT 'waiting' CHECK (status <> 'document_needed'),
  reason_code      text REFERENCES decision_reasons,
  note             text,
  decided_by       bigint,
  decided_by_admin   bigint REFERENCES admins,   -- a GateX admin decided instead
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, unit_id)    REFERENCES units (compound_id, id),
  FOREIGN KEY (unit_id, residency_id)   REFERENCES residencies (unit_id, id),
  FOREIGN KEY (compound_id, decided_by) REFERENCES staff (compound_id, id),
  CHECK (status <> 'rejected' OR reason_code IS NOT NULL),
  CHECK (status NOT IN ('approved','rejected') OR (num_nonnulls(decided_by, decided_by_admin) = 1 AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX ownership_transfers_open_uq ON ownership_transfers (unit_id) WHERE status = 'waiting';
CREATE INDEX ownership_transfers_queue_ix ON ownership_transfers (compound_id, created_at) WHERE status = 'waiting';
CREATE INDEX ownership_transfers_list_ix  ON ownership_transfers (compound_id, created_at DESC);

CREATE FUNCTION start_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT residency_id INTO NEW.residency_id FROM unit_members
   WHERE unit_id = NEW.unit_id AND user_id = NEW.requested_by AND role = 'owner' AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'only_an_owner_can_transfer' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ownership_transfers_start BEFORE INSERT ON ownership_transfers
  FOR EACH ROW EXECUTE FUNCTION start_transfer();

-- Each owner's answer. The owner who asked is counted as accepting. One "no" cancels the transfer.
CREATE TABLE transfer_answers (
  transfer_id bigint NOT NULL REFERENCES ownership_transfers,
  member_id   bigint NOT NULL REFERENCES unit_members,
  accepted    boolean NOT NULL,
  signed_file_id bigint REFERENCES files,     -- the signed paper, when management answers for the owner
  recorded_by bigint REFERENCES staff,        -- the employee who uploaded it, or
  recorded_by_admin bigint REFERENCES admins, -- the GateX admin who did
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (transfer_id, member_id),
  CHECK (num_nonnulls(recorded_by, recorded_by_admin) = num_nonnulls(signed_file_id)),
  CHECK (signed_file_id IS NULL OR accepted)      -- management can record a yes, never a no
);

CREATE FUNCTION check_transfer_answer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t ownership_transfers;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'answer_is_final' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO t FROM ownership_transfers WHERE id = NEW.transfer_id AND status = 'waiting' FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transfer_not_waiting' USING ERRCODE = 'P0001'; END IF;
  PERFORM 1 FROM unit_members WHERE id = NEW.member_id AND residency_id = t.residency_id
     AND role = 'owner' AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'only_an_owner_can_answer' USING ERRCODE = 'P0001'; END IF;
  IF num_nonnulls(NEW.recorded_by, NEW.recorded_by_admin) > 0 THEN
    PERFORM require_permission(NEW.recorded_by, NEW.recorded_by_admin, 'access_requests', t.compound_id);
    INSERT INTO notifications (user_id, compound_id, topic, title, body, link)      -- so a wrong record is noticed
    SELECT u.id, t.compound_id, 'profile',
           CASE u.language WHEN 'ar' THEN 'سجلت الإدارة موافقتك على نقل الملكية' ELSE 'Management recorded that you accept the transfer' END,
           CASE u.language WHEN 'ar' THEN 'إلى ' ELSE 'To ' END || t.buyer_name, '/transfers/' || t.id
      FROM unit_members m JOIN users u ON u.id = m.user_id WHERE m.id = NEW.member_id;
  END IF;
  IF NOT NEW.accepted THEN
    UPDATE ownership_transfers SET status = 'cancelled' WHERE id = t.id;
    INSERT INTO notifications (user_id, compound_id, topic, title, body, link)
    SELECT id, t.compound_id, 'profile',
           CASE language WHEN 'ar' THEN 'رفض مالك آخر نقل الملكية' ELSE 'Another owner declined the transfer' END,
           CASE language WHEN 'ar' THEN 'إلى ' ELSE 'To ' END || t.buyer_name, '/transfers/' || t.id
      FROM users WHERE id = t.requested_by;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transfer_answers_check BEFORE INSERT OR UPDATE OR DELETE ON transfer_answers
  FOR EACH ROW EXECUTE FUNCTION check_transfer_answer();

CREATE FUNCTION ask_owners() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO transfer_answers (transfer_id, member_id, accepted)
  SELECT NEW.id, id, true FROM unit_members
   WHERE residency_id = NEW.residency_id AND user_id = NEW.requested_by AND role = 'owner' AND status = 'active';
  INSERT INTO notifications (user_id, compound_id, topic, title, body, link)
  SELECT u.id, NEW.compound_id, 'profile',
         CASE u.language WHEN 'ar' THEN 'هل توافق على نقل ملكية هذه الشقة؟' ELSE 'Accept the transfer of this apartment?' END,
         CASE u.language WHEN 'ar' THEN 'إلى ' ELSE 'To ' END || NEW.buyer_name, '/transfers/' || NEW.id
    FROM unit_members m JOIN users u ON u.id = m.user_id
   WHERE m.residency_id = NEW.residency_id AND m.role = 'owner' AND m.status = 'active' AND m.user_id <> NEW.requested_by;
  RETURN NULL;
END $$;
CREATE TRIGGER ownership_transfers_ask AFTER INSERT ON ownership_transfers
  FOR EACH ROW EXECUTE FUNCTION ask_owners();

-- No approval until every current owner accepted and nothing is left to pay.
-- The unit is locked first, so a new owner or a new fee can't slip in between.
CREATE FUNCTION check_transfer_ready() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_left numeric;
BEGIN
  PERFORM 1 FROM units WHERE id = NEW.unit_id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM unit_members m WHERE m.residency_id = NEW.residency_id AND m.role = 'owner'
              AND m.status = 'active' AND NOT EXISTS (SELECT 1 FROM transfer_answers a
                WHERE a.transfer_id = NEW.id AND a.member_id = m.id AND a.accepted)) THEN
    RAISE EXCEPTION 'owners_must_accept' USING ERRCODE = 'P0001';
  END IF;
  SELECT sum(remaining) INTO v_left FROM fee_balances WHERE residency_id = NEW.residency_id AND remaining > 0;
  IF v_left > 0 THEN RAISE EXCEPTION 'fees_unpaid' USING ERRCODE = 'P0001', DETAIL = 'remaining=' || v_left; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ownership_transfers_ready BEFORE UPDATE ON ownership_transfers
  FOR EACH ROW WHEN (NEW.status = 'approved' AND OLD.status <> 'approved') EXECUTE FUNCTION check_transfer_ready();

CREATE FUNCTION approve_transfer(p_id bigint, p_staff bigint, p_admin bigint DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE t ownership_transfers; v_user bigint; v_rented bigint;
BEGIN
  SELECT * INTO t FROM ownership_transfers WHERE id = p_id AND status = 'waiting' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transfer_not_waiting' USING ERRCODE = 'P0001'; END IF;
  UPDATE ownership_transfers SET status = 'approved', decided_by = p_staff, decided_by_admin = p_admin, decided_at = now() WHERE id = p_id;
  SELECT id INTO v_user FROM users WHERE mobile = t.buyer_mobile AND mobile_proven;
  PERFORM end_residency(t.residency_id, p_staff);
  SELECT residency_id INTO v_rented FROM unit_members                       -- the tenant bought it
   WHERE unit_id = t.unit_id AND role = 'tenant' AND status = 'active'
     AND (user_id = v_user OR contract_mobile = t.buyer_mobile);
  IF FOUND THEN PERFORM end_residency(v_rented, p_staff); END IF;
  UPDATE units SET owner_name = t.buyer_name, owner_mobile = t.buyer_mobile WHERE id = t.unit_id;
  RETURN add_owner(t.unit_id, v_user, t.buyer_name, t.buyer_mobile, p_staff);
END $$;

-- People can only ask to join a compound that is live.
CREATE FUNCTION require_live_compound() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM compounds WHERE id = NEW.compound_id AND status = 'live') THEN
    RAISE EXCEPTION 'compound_not_live' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER access_requests_live BEFORE INSERT ON access_requests
  FOR EACH ROW EXECUTE FUNCTION require_live_compound();

-- Whoever decides, an employee or a GateX admin, needs the permission for that queue.
CREATE FUNCTION check_decider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM require_permission(NEW.decided_by, NEW.decided_by_admin, TG_ARGV[0]::dash_page, NEW.compound_id);
  RETURN NEW;
END $$;
CREATE TRIGGER access_requests_decider BEFORE UPDATE ON access_requests FOR EACH ROW
  WHEN (NEW.status IN ('approved','rejected') AND OLD.status <> NEW.status) EXECUTE FUNCTION check_decider('access_requests');
CREATE TRIGGER ownership_transfers_decider BEFORE UPDATE ON ownership_transfers FOR EACH ROW
  WHEN (NEW.status IN ('approved','rejected') AND OLD.status <> NEW.status) EXECUTE FUNCTION check_decider('access_requests');
CREATE TRIGGER profile_changes_decider BEFORE UPDATE ON profile_changes FOR EACH ROW
  WHEN (NEW.status IN ('approved','rejected') AND OLD.status <> NEW.status) EXECUTE FUNCTION check_decider('profile_changes');
CREATE TRIGGER household_requests_decider BEFORE UPDATE ON household_requests FOR EACH ROW
  WHEN (NEW.status IN ('approved','rejected') AND OLD.status <> NEW.status) EXECUTE FUNCTION check_decider('household');
