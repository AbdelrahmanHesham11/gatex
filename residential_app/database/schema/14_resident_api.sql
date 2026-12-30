-- What the resident API needs besides the tables. Each function shows or changes as little as possible.

-- Connects invitations sent to this person's number, once a code has reached it.
CREATE FUNCTION link_invitations(p_user bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE unit_members m SET user_id = u.id FROM users u
   WHERE u.id = p_user AND u.mobile_proven AND m.contract_mobile = u.mobile AND m.user_id IS NULL AND m.status IN ('active','waiting')
     AND NOT EXISTS (SELECT 1 FROM unit_members x WHERE x.unit_id = m.unit_id AND x.user_id = u.id AND x.status IN ('active','waiting'));
$$;

-- Creates the account and saves its password. An account that has a password keeps it, unless p_reset says that the person asked for a new one.
-- Only within a minute after verify_otp accepted this same code, and once: preparing a password is slow, so the API checks the code first.
-- Every phone and browser that was signed in has to sign in again. Empty = no such code.
CREATE FUNCTION register_with_code(p_mobile text, p_hash bytea, p_language app_language, p_password bytea, p_reset boolean) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user bigint;
BEGIN
  IF p_password IS NULL THEN RAISE EXCEPTION 'password_missing'; END IF;
  UPDATE otp_codes SET expires_at = now()
   WHERE destination = p_mobile AND purpose = 'sign_in' AND code_hash = p_hash AND used_at > now() - interval '1 minute' AND expires_at > now();
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- After the code, so nobody can find out which numbers have an account
  IF p_reset IS NOT TRUE AND EXISTS (SELECT 1 FROM users WHERE mobile = p_mobile AND password_hash IS NOT NULL) THEN
    RAISE EXCEPTION 'account_exists' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO users (mobile, language) VALUES (p_mobile, p_language) ON CONFLICT (mobile) DO NOTHING;
  UPDATE users SET password_hash = p_password, mobile_proven = true, last_sign_in_at = now() WHERE mobile = p_mobile RETURNING id INTO v_user;
  DELETE FROM app_devices  WHERE user_id = v_user;
  DELETE FROM web_sessions WHERE user_id = v_user;
  DELETE FROM password_failures WHERE scope = p_mobile OR scope LIKE p_mobile || '|%';
  PERFORM link_invitations(v_user);
  RETURN v_user;
END $$;

-- After a right password. p_checked is the saved password that was compared: false when it was replaced a moment ago.
CREATE FUNCTION finish_sign_in(p_user bigint, p_checked bytea) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE users SET last_sign_in_at = now() WHERE id = p_user AND deleted_at IS NULL AND password_hash = p_checked;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM link_invitations(p_user);
  RETURN true;
END $$;

-- WhatsApp or the SMS company refused the message, so it doesn't count and another channel can be tried at once.
CREATE FUNCTION otp_not_sent(p_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c otp_codes;
BEGIN
  DELETE FROM otp_codes WHERE id = p_id AND used_at IS NULL RETURNING * INTO c;
  IF NOT FOUND THEN RETURN; END IF;
  -- The network's own count stays, so a number that always fails can't be tried without end.
  UPDATE otp_daily_usage SET sent = greatest(sent - 1, 0), last_sent_at = last_sent_at - interval '1 minute'
   WHERE day = (c.created_at AT TIME ZONE 'Africa/Cairo')::date AND scope IN (c.channel, c.destination);
END $$;

-- Compounds a person can ask to join. Only the name.
CREATE FUNCTION open_compounds() RETURNS TABLE (id bigint, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT c.id, c.name FROM compounds c WHERE c.status = 'live' AND actor('user') IS NOT NULL ORDER BY c.name;
$$;

-- The page a guest opens from the link. No resident, no apartment, no mobile number.
CREATE FUNCTION public_pass(p_code text) RETURNS TABLE (pass_no bigint, guest_name text, visit_date date, status text, compound text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT g.pass_no, g.guest_name, g.visit_date, g.status::text, c.name
    FROM guest_passes g JOIN compounds c ON c.id = g.compound_id
   WHERE g.share_code = p_code AND c.status = 'live' AND g.visit_date >= (now() AT TIME ZONE c.timezone)::date - 1;
$$;

-- The name shown on a neighbour's post, only to people who can see that post.
CREATE FUNCTION post_author_name(p_post bigint) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.full_name FROM posts p JOIN unit_members m ON m.user_id = p.author_user_id AND m.compound_id = p.compound_id
   WHERE p.id = p_post AND (p.author_user_id = actor('user') OR (p.status = 'published' AND p.compound_id IN (SELECT my_compounds())))
   ORDER BY (m.status = 'active') DESC, m.id LIMIT 1;
$$;

-- The steps shown under a request are written here, so they can't be skipped or invented.
CREATE FUNCTION write_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME = 'access_request_documents' THEN
    INSERT INTO access_request_events (request_id, event) SELECT id, 'document_sent' FROM access_requests WHERE id = NEW.request_id AND status = 'document_needed';
    UPDATE access_requests SET status = 'waiting', needed_document = NULL WHERE id = NEW.request_id AND status = 'document_needed';
  ELSIF TG_TABLE_NAME = 'access_requests' THEN
    INSERT INTO access_request_events (request_id, event) VALUES (NEW.id, CASE TG_OP WHEN 'INSERT' THEN 'sent' ELSE 'cancelled' END);
  ELSE
    INSERT INTO maintenance_events (request_id, event) VALUES (NEW.id, CASE TG_OP WHEN 'INSERT' THEN 'sent' ELSE 'rated' END);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER history_sent      AFTER INSERT ON access_requests FOR EACH ROW EXECUTE FUNCTION write_history();
CREATE TRIGGER history_cancelled AFTER UPDATE ON access_requests FOR EACH ROW
  WHEN (NEW.status = 'cancelled' AND OLD.status <> 'cancelled') EXECUTE FUNCTION write_history();
CREATE TRIGGER history_document  AFTER INSERT ON access_request_documents FOR EACH ROW EXECUTE FUNCTION write_history();
CREATE TRIGGER history_sent      AFTER INSERT ON maintenance_requests FOR EACH ROW EXECUTE FUNCTION write_history();
CREATE TRIGGER history_rated     AFTER UPDATE OF rating ON maintenance_requests FOR EACH ROW
  WHEN (OLD.rating IS NULL AND NEW.rating IS NOT NULL) EXECUTE FUNCTION write_history();

-- Documents can only be added while the request is open.
CREATE FUNCTION request_is_open() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM access_requests WHERE id = NEW.request_id AND status IN ('waiting','document_needed') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_open' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM access_request_documents WHERE request_id = NEW.request_id) >= 10 THEN
    RAISE EXCEPTION 'too_many_documents' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_request_is_open BEFORE INSERT ON access_request_documents FOR EACH ROW EXECUTE FUNCTION request_is_open();

-- Everyone in the household can open the photos of its maintenance requests, not only the person who sent them.
CREATE INDEX maintenance_photos_file_ix ON maintenance_photos (file_id);
CREATE POLICY app_read_jobs ON files FOR SELECT TO gatex_app USING (EXISTS (SELECT 1 FROM maintenance_photos x WHERE x.file_id = files.id));

-- The first time someone opens their Digital ID, the API makes its secret.
CREATE POLICY app_add ON digital_ids FOR INSERT TO gatex_app WITH CHECK (EXISTS
  (SELECT 1 FROM unit_members m WHERE m.id = member_id AND m.status = 'active' AND m.user_id = (SELECT actor('user'))));
GRANT INSERT (member_id, secret) ON digital_ids TO gatex_app;

REVOKE ALL ON FUNCTION link_invitations, register_with_code, finish_sign_in, otp_not_sent, open_compounds, public_pass, post_author_name, write_history, request_is_open FROM PUBLIC;
GRANT EXECUTE ON FUNCTION register_with_code, finish_sign_in, otp_not_sent TO gatex_auth;
GRANT EXECUTE ON FUNCTION open_compounds, public_pass, post_author_name TO gatex_app;
