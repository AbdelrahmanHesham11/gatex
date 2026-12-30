-- Residents (users), employees (staff) and sign-in.
CREATE TYPE app_language AS ENUM ('en','ar');
CREATE TYPE app_theme    AS ENUM ('system','light','dark');

-- One account per person, across every compound. It holds ONLY what the person controls.
-- Name, contact number, email and photo are per compound, in unit_members.
CREATE TABLE users (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mobile            text UNIQUE CHECK (mobile ~ '^\+[1-9][0-9]{7,14}$'),  -- empty only after deletion
  current_unit_id   bigint,                   -- foreign key added in 03
  language          app_language NOT NULL DEFAULT 'en',
  theme             app_theme NOT NULL DEFAULT 'system',
  terms_accepted_at timestamptz,
  mobile_proven     boolean NOT NULL DEFAULT true,  -- false after a change confirmed only from the old number, until a code reaches this one
  password_hash     bytea,                    -- scrypt with its own salt, then encrypted with a key only the API has
  last_sign_in_at   timestamptz,
  deleted_at        timestamptz,              -- the person deleted their account
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((mobile IS NULL) = (deleted_at IS NOT NULL)),
  CHECK (deleted_at IS NULL OR password_hash IS NULL)
);

-- Everything a role can allow. Most are pages. add_facilities and add_employees are actions.
-- compounds, roles and code_limits exist only on the admin dashboard.
CREATE TYPE dash_page AS ENUM ('analytics','access_requests','profile_changes','household','units',
  'maintenance','facilities','gate_entries','guest_passes','news','settings','team','activity_log','fees',
  'add_facilities','add_employees','compounds','roles','code_limits');

-- kind compound: for a compound's employees, shared by every compound.
-- kind admin:    for GateX's own team.
CREATE TABLE roles (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('compound','admin')),
  name_en    text NOT NULL,
  name_ar    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX roles_name_uq ON roles (kind, lower(name_en));

-- No row = no access. 1 = can view, 2 = can manage.
CREATE TABLE role_permissions (
  role_id bigint NOT NULL REFERENCES roles ON DELETE CASCADE,
  page    dash_page NOT NULL,
  level   smallint NOT NULL CHECK (level IN (1,2)),
  PRIMARY KEY (role_id, page),
  CHECK (level = 1 OR page NOT IN ('analytics','gate_entries','activity_log')),
  CHECK (level = 2 OR page NOT IN ('add_facilities','add_employees'))
);

CREATE FUNCTION check_role_page() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_kind text;
BEGIN
  SELECT kind INTO v_kind FROM roles WHERE id = NEW.role_id;
  IF (v_kind = 'compound' AND NEW.page IN ('compounds','roles','code_limits'))
     OR (v_kind = 'admin' AND NEW.page NOT IN ('compounds','roles','code_limits','facilities','add_facilities',
         'team','add_employees','access_requests','profile_changes','household','activity_log')) THEN
    RAISE EXCEPTION 'not_for_this_kind_of_role' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER role_permissions_check BEFORE INSERT OR UPDATE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION check_role_page();

CREATE FUNCTION keep_role_kind() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'role_kind_is_final' USING ERRCODE = 'P0001'; END $$;
CREATE TRIGGER roles_kind_final BEFORE UPDATE OF kind ON roles FOR EACH ROW
  WHEN (NEW.kind <> OLD.kind) EXECUTE FUNCTION keep_role_kind();

-- GateX's own team, who use the admin dashboard. They belong to no compound.
CREATE TABLE admins (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name       text NOT NULL,
  email           text NOT NULL,
  password_hash   text,
  totp_secret     bytea,                      -- authenticator app; encrypt in the API before storing
  totp_last_step  bigint,                     -- the last code used, so it can't be used twice
  is_super        boolean NOT NULL DEFAULT false,  -- can do everything; the only one who changes admins and their roles
  role_id         bigint REFERENCES roles,    -- everyone else: what they can do. Empty = nothing
  status          text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','stopped')),
  language        app_language NOT NULL DEFAULT 'en',
  invited_by      bigint REFERENCES admins,
  last_sign_in_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_super OR role_id IS NULL),
  CHECK (status <> 'active' OR (password_hash IS NOT NULL AND totp_secret IS NOT NULL))
);
CREATE UNIQUE INDEX admins_email_uq ON admins (lower(email));
CREATE INDEX admins_role_ix ON admins (role_id) WHERE role_id IS NOT NULL;

CREATE FUNCTION check_admin_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT kind FROM roles WHERE id = NEW.role_id) <> 'admin' THEN
    RAISE EXCEPTION 'not_an_admin_role' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER admins_role_check BEFORE INSERT OR UPDATE OF role_id ON admins FOR EACH ROW
  WHEN (NEW.role_id IS NOT NULL) EXECUTE FUNCTION check_admin_role();

CREATE TYPE staff_kind   AS ENUM ('office','technician');
CREATE TYPE staff_status AS ENUM ('invited','active','stopped');
CREATE TYPE service_category AS ENUM
  ('air_conditioning','plumbing','electrical','doors_locks','carpentry','painting','other');

CREATE TABLE staff (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id     bigint NOT NULL REFERENCES compounds,
  kind            staff_kind NOT NULL,
  status          staff_status NOT NULL DEFAULT 'invited',
  full_name       text NOT NULL,
  job_title       text,
  email           text,
  mobile          text CHECK (mobile ~ '^\+[1-9][0-9]{7,14}$'),
  password_hash   text,                       -- office only; argon2id/bcrypt, never plain
  totp_secret     bytea,                      -- office only: their authenticator app, encrypted by the API. Empty = set up at the next sign-in
  totp_last_step  bigint,                     -- the last code used, so it can't be used twice
  role_id         bigint REFERENCES roles,    -- office only; empty = custom permissions
  photo_file_id   bigint REFERENCES files,
  language        app_language NOT NULL DEFAULT 'en',
  theme           app_theme NOT NULL DEFAULT 'system',
  invited_by      bigint REFERENCES staff,
  invited_by_admin bigint REFERENCES admins,  -- the first manager of a compound
  last_sign_in_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compound_id, id),
  CHECK (kind <> 'office' OR email IS NOT NULL),
  CHECK (kind = 'office' OR role_id IS NULL),
  CHECK (num_nonnulls(invited_by, invited_by_admin) <= 1),
  CHECK (kind = 'office' OR mobile IS NOT NULL)
);
CREATE UNIQUE INDEX staff_office_email_uq ON staff (lower(email)) WHERE kind = 'office';
CREATE UNIQUE INDEX staff_field_mobile_uq ON staff (mobile) WHERE kind <> 'office';
CREATE INDEX staff_role_ix ON staff (role_id) WHERE role_id IS NOT NULL;

ALTER TABLE files
  ADD FOREIGN KEY (uploaded_by_user_id)  REFERENCES users,
  ADD FOREIGN KEY (uploaded_by_staff_id) REFERENCES staff,
  ADD FOREIGN KEY (uploaded_by_admin_id) REFERENCES admins;

-- No row = no access. 1 = can view, 2 = can manage.
CREATE TABLE staff_permissions (
  staff_id bigint NOT NULL REFERENCES staff ON DELETE CASCADE,
  page     dash_page NOT NULL,
  level    smallint NOT NULL CHECK (level IN (1,2)),
  PRIMARY KEY (staff_id, page),
  CHECK (level = 1 OR page NOT IN ('analytics','gate_entries','activity_log')),
  CHECK (level = 2 OR page NOT IN ('add_facilities','add_employees')),
  CHECK (page NOT IN ('compounds','roles','code_limits'))
);

-- staff_permissions is the only place the API checks. The rows of someone with a role are
-- kept equal to that role by these triggers. Someone without a role has their own rows.
CREATE FUNCTION copy_role_to_staff() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role_id IS NULL THEN RETURN NULL; END IF;            -- custom: keep the rows they had
  PERFORM 1 FROM roles WHERE id = NEW.role_id AND kind = 'compound' FOR SHARE;   -- wait for an edit of this role
  IF NOT FOUND THEN RAISE EXCEPTION 'not_a_compound_role' USING ERRCODE = 'P0001'; END IF;
  DELETE FROM staff_permissions WHERE staff_id = NEW.id;
  INSERT INTO staff_permissions SELECT NEW.id, page, level FROM role_permissions WHERE role_id = NEW.role_id;
  RETURN NULL;
END $$;
CREATE TRIGGER staff_role_new     AFTER INSERT ON staff FOR EACH ROW
  WHEN (NEW.role_id IS NOT NULL) EXECUTE FUNCTION copy_role_to_staff();
CREATE TRIGGER staff_role_changed AFTER UPDATE OF role_id ON staff FOR EACH ROW
  WHEN (NEW.role_id IS DISTINCT FROM OLD.role_id) EXECUTE FUNCTION copy_role_to_staff();

CREATE FUNCTION copy_role_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM roles WHERE id = coalesce(NEW.role_id, OLD.role_id) FOR NO KEY UPDATE;
  IF TG_OP IN ('UPDATE','DELETE') THEN
    DELETE FROM staff_permissions p USING staff s
     WHERE s.role_id = OLD.role_id AND p.staff_id = s.id AND p.page = OLD.page;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    INSERT INTO staff_permissions SELECT id, NEW.page, NEW.level FROM staff WHERE role_id = NEW.role_id
    ON CONFLICT (staff_id, page) DO UPDATE SET level = excluded.level;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER role_permissions_copy AFTER INSERT OR UPDATE OR DELETE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION copy_role_change();

CREATE FUNCTION guard_role_rows() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND EXISTS (SELECT 1 FROM staff
       WHERE id = coalesce(NEW.staff_id, OLD.staff_id) AND role_id IS NOT NULL) THEN
    RAISE EXCEPTION 'permissions_come_from_role' USING ERRCODE = 'P0001';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER staff_permissions_guard BEFORE INSERT OR UPDATE OR DELETE ON staff_permissions
  FOR EACH ROW EXECUTE FUNCTION guard_role_rows();

INSERT INTO roles (kind, name_en, name_ar) VALUES ('compound','Manager','مدير'), ('compound','Approvals','الموافقات'),
  ('compound','Maintenance','الصيانة'), ('compound','Community','المجتمع'), ('compound','View only','عرض فقط'),
  ('admin','Setup','الإعداد'), ('admin','Support','الدعم');
INSERT INTO role_permissions
SELECT r.id, p, CASE WHEN r.name_en = 'View only' OR p IN ('analytics','gate_entries','activity_log') THEN 1 ELSE 2 END
  FROM roles r CROSS JOIN unnest(enum_range(NULL::dash_page)) p
 WHERE (r.name_en = 'Manager'     AND p NOT IN ('compounds','roles','code_limits'))
    OR (r.name_en = 'Approvals'   AND p IN ('access_requests','profile_changes','household','units'))
    OR (r.name_en = 'Maintenance' AND p IN ('maintenance','facilities'))
    OR (r.name_en = 'Community'   AND p IN ('news'))
    OR (r.name_en = 'View only'   AND p < 'settings')
    OR (r.name_en = 'Setup'       AND p IN ('compounds','facilities','add_facilities','team','add_employees'))
    OR (r.name_en = 'Support'     AND p IN ('access_requests','profile_changes','household'));

-- Who is calling. The API signs 'user:12:1767000000' with a key only it and the database know, and sends it with
-- each request. Someone who gets SQL into a query still can't become another person without the key.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA private;
CREATE TABLE private.signing_key (id boolean PRIMARY KEY DEFAULT true CHECK (id), secret bytea NOT NULL CHECK (length(secret) >= 32));

CREATE FUNCTION actor(p_kind text) RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
DECLARE a text[] := string_to_array(coalesce(current_setting('app.actor', true), ''), ':');
BEGIN
  IF array_length(a, 1) = 4 AND a[1] = p_kind AND a[2] ~ '^[0-9]{1,18}$' AND a[3] ~ '^[0-9]{1,12}$'
     AND a[3]::bigint > extract(epoch FROM now())
     AND a[4] = (SELECT encode(hmac(convert_to(a[1] || ':' || a[2] || ':' || a[3], 'UTF8'), secret, 'sha256'), 'hex') FROM private.signing_key)
  THEN
    IF p_kind = 'user' AND NOT EXISTS (SELECT 1 FROM users WHERE id = a[2]::bigint AND deleted_at IS NULL) THEN RETURN NULL; END IF;
    RETURN a[2]::bigint;
  END IF;
  RETURN NULL;
END $$;

-- An API account can only act as the person it signed in. The owner and the jobs account are trusted.
CREATE FUNCTION is_api() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT session_user::text LIKE 'gatex\_%' AND session_user <> 'gatex_jobs' $$;
CREATE FUNCTION check_caller(p_staff bigint, p_admin bigint) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF is_api() AND (p_staff IS DISTINCT FROM actor('staff') OR p_admin IS DISTINCT FROM actor('admin')) THEN
    RAISE EXCEPTION 'not_you' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- The one permission check. Give the employee or the admin, never both. p_level 1 = view, 2 = manage.
CREATE FUNCTION require_permission(p_staff bigint, p_admin bigint, p_page dash_page, p_compound bigint, p_level smallint DEFAULT 2::smallint)
RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  PERFORM check_caller(p_staff, p_admin);
  IF num_nonnulls(p_staff, p_admin) = 1 AND (
       EXISTS (SELECT 1 FROM staff s JOIN staff_permissions p ON p.staff_id = s.id AND p.page = p_page AND p.level >= p_level
                WHERE s.id = p_staff AND s.status = 'active' AND s.compound_id = p_compound)
    OR EXISTS (SELECT 1 FROM admins a WHERE a.id = p_admin AND a.status = 'active' AND (a.is_super OR EXISTS
                (SELECT 1 FROM role_permissions p WHERE p.role_id = a.role_id AND p.page = p_page AND p.level >= p_level)))) THEN
    RETURN;
  END IF;
  RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001', DETAIL = p_page::text;
END $$;

CREATE TABLE staff_skills (
  staff_id bigint NOT NULL REFERENCES staff ON DELETE CASCADE,
  category service_category NOT NULL,
  PRIMARY KEY (staff_id, category)
);

CREATE TYPE staff_alert AS ENUM
  ('new_request','late_review','no_technician','neighbour_post','gate_problem','rental_ending','login_change');
CREATE TABLE staff_alert_settings (            -- no row = the app's default for that alert
  staff_id bigint NOT NULL REFERENCES staff ON DELETE CASCADE,
  alert    staff_alert NOT NULL,
  enabled  boolean NOT NULL,
  PRIMARY KEY (staff_id, alert)
);

-- One-time sign-in codes. The message is never stored, only a keyed hash of the code.
CREATE TABLE otp_codes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel     text NOT NULL CHECK (channel IN ('whatsapp','sms')),
  destination text NOT NULL,                  -- mobile number it was sent to
  purpose     text NOT NULL CHECK (purpose IN ('sign_in','login_old','login_new','contract_mobile')),
  code_hash   bytea NOT NULL,
  attempts    smallint NOT NULL DEFAULT 0 CHECK (attempts <= 5),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_codes_latest_ix  ON otp_codes (destination, purpose, created_at DESC);
CREATE INDEX otp_codes_cleanup_ix ON otp_codes (expires_at);

-- The most codes we pay for in a day. Change a number here at any time; 0 turns a channel off.
CREATE TABLE otp_limits (
  scope       text PRIMARY KEY CHECK (scope IN ('whatsapp','sms','per_number','per_ip','per_number_ip')),
  max_per_day integer NOT NULL CHECK (max_per_day >= 0)
);
-- per_ip is high because a whole compound can sign up on one Wi-Fi, and phone companies share addresses too.
INSERT INTO otp_limits VALUES ('whatsapp', 1000), ('sms', 100), ('per_number', 8), ('per_ip', 300), ('per_number_ip', 4);

-- Codes sent today: one row per channel and one per mobile number.
CREATE TABLE otp_daily_usage (
  day          date NOT NULL,
  scope        text NOT NULL,                 -- 'whatsapp', 'sms', a mobile number or 'ip:…'
  sent         integer NOT NULL,
  last_sent_at timestamptz NOT NULL,
  PRIMARY KEY (day, scope)
);

-- The last 20% of a channel is kept for numbers we know, so a stranger asking for codes to
-- random numbers can't stop residents from signing in.
-- Call this BEFORE sending. If it raises an error, nothing is saved and nothing may be sent.
CREATE FUNCTION create_otp(p_channel text, p_mobile text, p_purpose text, p_hash bytea, p_ip text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_day date := (now() AT TIME ZONE 'Africa/Cairo')::date; v_max integer; v_id bigint;
BEGIN
  SELECT max_per_day INTO STRICT v_max FROM otp_limits WHERE scope = 'per_number';
  INSERT INTO otp_daily_usage AS u VALUES (v_day, p_mobile, 1, clock_timestamp())
  ON CONFLICT (day, scope) DO UPDATE SET sent = u.sent + 1, last_sent_at = clock_timestamp()
    WHERE u.sent < v_max AND u.last_sent_at <= clock_timestamp() - interval '45 seconds';
  IF NOT FOUND THEN
    IF (SELECT sent FROM otp_daily_usage WHERE day = v_day AND scope = p_mobile) >= v_max
    THEN RAISE EXCEPTION 'number_daily_limit'; ELSE RAISE EXCEPTION 'wait_before_resend'; END IF;
  END IF;
  IF p_ip IS NOT NULL THEN
    SELECT max_per_day INTO STRICT v_max FROM otp_limits WHERE scope = 'per_ip';
    INSERT INTO otp_daily_usage AS u VALUES (v_day, 'ip:' || p_ip, 1, clock_timestamp())
    ON CONFLICT (day, scope) DO UPDATE SET sent = u.sent + 1, last_sent_at = clock_timestamp() WHERE u.sent < v_max;
    IF NOT FOUND THEN RAISE EXCEPTION 'network_daily_limit'; END IF;
    SELECT max_per_day INTO STRICT v_max FROM otp_limits WHERE scope = 'per_number_ip';   -- a stranger can't use up your codes
    INSERT INTO otp_daily_usage AS u VALUES (v_day, 'ip:' || p_ip || '|' || p_mobile, 1, clock_timestamp())
    ON CONFLICT (day, scope) DO UPDATE SET sent = u.sent + 1, last_sent_at = clock_timestamp() WHERE u.sent < v_max;
    IF NOT FOUND THEN RAISE EXCEPTION 'network_daily_limit'; END IF;
  END IF;
  SELECT max_per_day INTO STRICT v_max FROM otp_limits WHERE scope = p_channel;
  IF NOT EXISTS (SELECT 1 FROM users WHERE mobile = p_mobile)
     AND NOT EXISTS (SELECT 1 FROM unit_members WHERE contract_mobile = p_mobile AND user_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM units WHERE owner_mobile = p_mobile)
     AND NOT EXISTS (SELECT 1 FROM staff WHERE mobile = p_mobile AND kind <> 'office') THEN
    v_max := v_max * 8 / 10;
  END IF;
  IF v_max = 0 THEN RAISE EXCEPTION 'channel_daily_limit'; END IF;
  INSERT INTO otp_daily_usage AS u VALUES (v_day, p_channel, 1, clock_timestamp())
  ON CONFLICT (day, scope) DO UPDATE SET sent = u.sent + 1, last_sent_at = clock_timestamp()
    WHERE u.sent < v_max;
  IF NOT FOUND THEN RAISE EXCEPTION 'channel_daily_limit'; END IF;
  INSERT INTO otp_codes (channel, destination, purpose, code_hash, expires_at)
  VALUES (p_channel, p_mobile, p_purpose, p_hash, now() + interval '5 minutes') RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Checks a code. Only the newest one counts, 5 tries at most, and it works once. The row is locked,
-- so sending 1,000 guesses at the same moment gives no extra tries.
CREATE FUNCTION verify_otp(p_mobile text, p_purpose text, p_hash bytea) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE c otp_codes;
BEGIN
  SELECT * INTO c FROM otp_codes WHERE destination = p_mobile AND purpose = p_purpose ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR c.used_at IS NOT NULL OR c.expires_at <= now() OR c.attempts >= 5 THEN RETURN false; END IF;
  UPDATE otp_codes SET attempts = attempts + 1, used_at = CASE WHEN code_hash = p_hash THEN now() END WHERE id = c.id;
  RETURN c.code_hash = p_hash;
END $$;

-- Wrong passwords. 5 from one network, or 50 in all, pause that email (or resident's mobile number) for 15 minutes.
CREATE TABLE password_failures (
  scope      text PRIMARY KEY,                  -- 'heba@x.com', 'heba@x.com|197.1.2.3' or 'ip:197.1.2.3'
  failed     integer NOT NULL,
  first_at   timestamptz NOT NULL
);
-- Call BEFORE checking the password. It counts first, so parallel guesses can't slip through.
-- The last one stops a network that tries many people. Right passwords are taken off again, so a busy Wi-Fi isn't stopped.
-- p_device = a computer that signed in as this person before. It has its own 5 tries, so strangers who type wrong passwords
-- from elsewhere can't lock the person out. p_most = tries from all other places together.
CREATE FUNCTION start_password_check(p_email text, p_ip text, p_device text DEFAULT NULL, p_most integer DEFAULT 50) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_ok boolean := true; v_n integer; x record;
BEGIN
  FOR x IN SELECT * FROM (VALUES (lower(p_email), p_most, false), (lower(p_email) || '|' || p_ip, 5, false), ('ip:' || p_ip, 300, false),
                                 (lower(p_email) || '|device:' || p_device, 5, true)) v(scope, most, known) WHERE known = (p_device IS NOT NULL) LOOP
    INSERT INTO password_failures AS f VALUES (x.scope, 1, clock_timestamp())
    ON CONFLICT (scope) DO UPDATE SET
      failed   = CASE WHEN f.first_at < clock_timestamp() - interval '15 minutes' THEN 1 ELSE f.failed + 1 END,
      first_at = CASE WHEN f.first_at < clock_timestamp() - interval '15 minutes' THEN clock_timestamp() ELSE f.first_at END
    RETURNING failed INTO v_n;
    v_ok := v_ok AND v_n <= x.most;
  END LOOP;
  RETURN v_ok;
END $$;
-- Call after a right password, and again (with 'code:…') after a right code.
CREATE FUNCTION clear_password_failures(p_email text, p_ip text, p_device text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  DELETE FROM password_failures WHERE p_device IS NOT NULL AND scope = lower(p_email) || '|device:' || p_device;
  DELETE FROM password_failures WHERE p_device IS NULL AND scope IN (lower(p_email), lower(p_email) || '|' || p_ip);
  UPDATE password_failures SET failed = failed - 1 WHERE p_device IS NULL AND scope = 'ip:' || p_ip AND failed > 0;
$$;

-- Links in emails: first password after an invitation, or a password reset (1 hour).
CREATE TABLE staff_links (
  token_hash bytea PRIMARY KEY,
  staff_id   bigint REFERENCES staff ON DELETE CASCADE,
  admin_id   bigint REFERENCES admins ON DELETE CASCADE,
  purpose    text NOT NULL CHECK (purpose IN ('invite','reset_password')),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  CHECK (num_nonnulls(staff_id, admin_id) = 1)
);
CREATE INDEX staff_links_admin_ix ON staff_links (admin_id) WHERE admin_id IS NOT NULL;
CREATE INDEX staff_links_staff_ix ON staff_links (staff_id);

-- Browsers: random token in an HttpOnly cookie, looked up on each web request.
CREATE TABLE web_sessions (
  token_hash bytea PRIMARY KEY,
  user_id    bigint REFERENCES users ON DELETE CASCADE,
  staff_id   bigint REFERENCES staff ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  admin_id   bigint REFERENCES admins ON DELETE CASCADE,
  CHECK (num_nonnulls(user_id, staff_id, admin_id) = 1),
  CHECK (admin_id IS NULL OR expires_at <= created_at + interval '12 hours')
);
CREATE INDEX web_sessions_admin_ix   ON web_sessions (admin_id) WHERE admin_id IS NOT NULL;
CREATE INDEX web_sessions_user_ix    ON web_sessions (user_id)  WHERE user_id  IS NOT NULL;
CREATE INDEX web_sessions_staff_ix   ON web_sessions (staff_id) WHERE staff_id IS NOT NULL;
CREATE INDEX web_sessions_cleanup_ix ON web_sessions (expires_at);

-- Mobile apps: the short-lived JWT is not stored. This row is what renews it.
-- One row per installed app; the hash is replaced at every renewal.
CREATE TABLE app_devices (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id            bigint REFERENCES users ON DELETE CASCADE,
  staff_id           bigint REFERENCES staff ON DELETE CASCADE,
  refresh_hash       bytea NOT NULL UNIQUE,
  previous_hash      bytea UNIQUE,            -- seen again before `received` = the answer got lost; after it = a copied token
  received           boolean NOT NULL DEFAULT false,  -- the phone has used what came with refresh_hash, so it has it
  push_token         text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  last_used_at       timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,
  CHECK (num_nonnulls(user_id, staff_id) = 1)
);
-- One phone, one owner of its pushes: the previous person on this phone stops getting them.
CREATE UNIQUE INDEX app_devices_push_uq ON app_devices (push_token) WHERE push_token IS NOT NULL;
CREATE INDEX app_devices_user_ix    ON app_devices (user_id)  WHERE user_id  IS NOT NULL;
CREATE INDEX app_devices_staff_ix   ON app_devices (staff_id) WHERE staff_id IS NOT NULL;
CREATE INDEX app_devices_cleanup_ix ON app_devices (expires_at);

-- Changing the number a person signs in with. The person does it, not a compound.
--   old_code:   a code to the old number and one to the new. Without the second, a typing mistake gives the account to a stranger.
--   id_check:   the old number is lost. Management checks an ID, everyone is told,
--               and it only takes effect after 2 days, so it can still be stopped.
CREATE TABLE login_changes (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id             bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  old_mobile          text NOT NULL,
  new_mobile          text NOT NULL CHECK (new_mobile ~ '^\+[1-9][0-9]{7,14}$'),
  method              text NOT NULL CHECK (method IN ('old_code','id_check')),
  status              text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','stopped')),
  old_verified_at     timestamptz,
  new_verified_at     timestamptz,
  id_file_id          bigint REFERENCES files,
  checked_compound_id bigint,
  checked_by          bigint,
  apply_after         timestamptz,
  stopped_by_staff    bigint REFERENCES staff,  -- empty = the resident stopped it
  finished_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (checked_compound_id, checked_by) REFERENCES staff (compound_id, id),
  CHECK (new_mobile <> old_mobile),
  CHECK (num_nonnulls(checked_compound_id, checked_by, apply_after) IN (0, 3)),
  CHECK ((status = 'open') = (finished_at IS NULL)),
  CHECK (status <> 'done' OR (
    new_verified_at IS NOT NULL AND CASE method WHEN 'old_code' THEN old_verified_at IS NOT NULL
                ELSE id_file_id IS NOT NULL AND apply_after IS NOT NULL AND finished_at >= apply_after END))
);
CREATE UNIQUE INDEX login_changes_open_uq ON login_changes (user_id) WHERE status = 'open';
CREATE INDEX login_changes_due_ix ON login_changes (apply_after) WHERE status = 'open';

-- The only way users.mobile can change is through a finished row above.
CREATE FUNCTION guard_login_mobile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mobile IS NULL AND NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;      -- delete_account
  IF NOT EXISTS (SELECT 1 FROM login_changes WHERE user_id = NEW.id AND new_mobile = NEW.mobile
                  AND status = 'done' AND finished_at = now()) THEN
    RAISE EXCEPTION 'login_number_is_protected' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_login_guard BEFORE UPDATE OF mobile ON users
  FOR EACH ROW WHEN (OLD.mobile IS DISTINCT FROM NEW.mobile) EXECUTE FUNCTION guard_login_mobile();

CREATE FUNCTION complete_login_change(p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c login_changes;
BEGIN
  SELECT * INTO c FROM login_changes WHERE id = p_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'login_change_not_open' USING ERRCODE = 'P0001'; END IF;
  IF c.new_verified_at IS NULL
     OR (c.method = 'old_code' AND (c.old_verified_at IS NULL OR least(c.old_verified_at, c.new_verified_at) < now() - interval '15 minutes'))
     OR (c.method = 'id_check' AND (c.apply_after IS NULL OR c.apply_after > now())) THEN
    RAISE EXCEPTION 'login_change_not_ready' USING ERRCODE = 'P0001';
  END IF;
  UPDATE login_changes SET status = 'done', finished_at = now() WHERE id = c.id;
  UPDATE users SET mobile = c.new_mobile, mobile_proven = true WHERE id = c.user_id AND mobile = c.old_mobile;
  IF NOT FOUND THEN RAISE EXCEPTION 'login_change_is_old' USING ERRCODE = 'P0001'; END IF;
  DELETE FROM web_sessions WHERE user_id = c.user_id;           -- sign in again with the new number
  DELETE FROM app_devices  WHERE user_id = c.user_id;
END $$;

-- Management saw the ID. Starts the 2 days and tells every compound the person belongs to.
CREATE FUNCTION approve_login_by_id(p_id bigint, p_staff bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c login_changes; s staff;
BEGIN
  SELECT * INTO c FROM login_changes WHERE id = p_id AND status = 'open' AND method = 'id_check'
     AND apply_after IS NULL AND id_file_id IS NOT NULL AND new_verified_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'login_change_not_ready' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO s FROM staff WHERE id = p_staff AND kind = 'office' AND status = 'active';
  IF NOT EXISTS (SELECT 1 FROM unit_members WHERE user_id = c.user_id AND compound_id = s.compound_id
                  AND status = 'active') THEN
    RAISE EXCEPTION 'not_your_resident' USING ERRCODE = 'P0001';
  END IF;
  UPDATE login_changes SET checked_by = s.id, checked_compound_id = s.compound_id,
         apply_after = now() + interval '2 days' WHERE id = c.id;
  INSERT INTO staff_notifications (staff_id, alert, title, link)
  SELECT DISTINCT x.id, 'login_change'::staff_alert,
         CASE x.language WHEN 'ar' THEN 'سيتغير رقم دخول أحد السكان خلال يومين' ELSE 'A resident''s sign-in number will change in 2 days' END, '/profiles?kind=numbers'
    FROM unit_members m JOIN staff x ON x.compound_id = m.compound_id AND x.status = 'active'
    JOIN staff_permissions p ON p.staff_id = x.id AND p.page = 'profile_changes' AND p.level = 2
   WHERE m.user_id = c.user_id AND m.status = 'active';
  INSERT INTO notifications (user_id, compound_id, topic, title, link)
  SELECT id, s.compound_id, 'profile',
         CASE language WHEN 'ar' THEN 'سيتغير رقم دخولك خلال يومين. لست أنت؟ أوقف التغيير من هنا.'
                       ELSE 'Your sign-in number will change in 2 days. Not you? Stop it here.' END, '/login-changes/' || c.id
    FROM users WHERE id = c.user_id;
END $$;

-- p_staff empty = the resident, from a device that is still signed in.
CREATE FUNCTION stop_login_change(p_id bigint, p_staff bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE login_changes c SET status = 'stopped', finished_at = now(), stopped_by_staff = p_staff
   WHERE c.id = p_id AND c.status = 'open' AND (p_staff IS NULL OR EXISTS (
     SELECT 1 FROM staff s JOIN unit_members m ON m.compound_id = s.compound_id
      WHERE s.id = p_staff AND m.user_id = c.user_id AND m.status = 'active'));
  IF NOT FOUND THEN RAISE EXCEPTION 'cannot_stop' USING ERRCODE = 'P0001'; END IF;
END $$;

-- Stopping an employee signs them out everywhere at once.
CREATE FUNCTION sign_out_staff() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM web_sessions WHERE staff_id = NEW.id;
  DELETE FROM app_devices  WHERE staff_id = NEW.id;
  DELETE FROM staff_links  WHERE staff_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER staff_stopped AFTER UPDATE OF status ON staff
  FOR EACH ROW WHEN (NEW.status = 'stopped' AND OLD.status <> 'stopped') EXECUTE FUNCTION sign_out_staff();

-- A stopped admin is signed out at once, and GateX can never lose its last super admin.
CREATE FUNCTION guard_admins() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.is_super AND OLD.status = 'active'
     AND (TG_OP = 'DELETE' OR NOT NEW.is_super OR NEW.status <> 'active') THEN
    PERFORM pg_advisory_xact_lock(hashtext('last_super_admin'));
    IF NOT EXISTS (SELECT 1 FROM admins WHERE is_super AND status = 'active' AND id <> OLD.id) THEN
      RAISE EXCEPTION 'last_super_admin' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.status = 'stopped' THEN
    DELETE FROM web_sessions WHERE admin_id = OLD.id;
    DELETE FROM staff_links  WHERE admin_id = OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER admins_guard BEFORE UPDATE OR DELETE ON admins FOR EACH ROW EXECUTE FUNCTION guard_admins();
