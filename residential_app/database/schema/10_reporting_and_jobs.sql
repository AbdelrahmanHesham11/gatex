-- Analytics reads these small tables instead of counting millions of entries.
CREATE TABLE gate_hourly (
  compound_id bigint NOT NULL REFERENCES compounds,
  day         date NOT NULL,                   -- the compound's own calendar day
  hour        smallint NOT NULL CHECK (hour BETWEEN 0 AND 23),
  area_id     bigint REFERENCES areas,         -- empty = entry with no known unit
  gate_id     bigint NOT NULL REFERENCES gates,
  kind        entry_kind NOT NULL,
  accepted    integer NOT NULL,
  rejected    integer NOT NULL,
  UNIQUE NULLS NOT DISTINCT (compound_id, day, hour, area_id, gate_id, kind)
);

-- Unit figures only exist as "now", so each day is saved to draw the line over time.
CREATE TABLE units_daily (
  compound_id bigint NOT NULL REFERENCES compounds,
  day         date NOT NULL,
  area_id     bigint NOT NULL REFERENCES areas,
  units       integer NOT NULL,
  owner_lives integer NOT NULL,
  rented      integer NOT NULL,
  empty       integer NOT NULL,
  using_app   integer NOT NULL,
  residents   integer NOT NULL,
  PRIMARY KEY (compound_id, day, area_id)
);

-- Three Overview numbers that can't be worked out later, saved each night for the 7-day lines.
CREATE TABLE compound_daily (
  compound_id bigint NOT NULL REFERENCES compounds,
  day         date NOT NULL,
  waiting     integer NOT NULL,                -- requests waiting for a decision
  open_jobs   integer NOT NULL,
  guests      integer NOT NULL,                -- passes for that day, without cancelled ones
  PRIMARY KEY (compound_id, day)
);

CREATE FUNCTION count_waiting(p_compound bigint, p_before timestamptz DEFAULT 'infinity')
RETURNS TABLE (access bigint, transfers bigint, profiles bigint, household bigint) LANGUAGE sql STABLE AS $$
  SELECT (SELECT count(*) FROM access_requests     WHERE compound_id = p_compound AND status = 'waiting' AND created_at < p_before),
         (SELECT count(*) FROM ownership_transfers WHERE compound_id = p_compound AND status = 'waiting' AND created_at < p_before),
         (SELECT count(*) FROM profile_changes     WHERE compound_id = p_compound AND status = 'waiting' AND created_at < p_before),
         (SELECT count(*) FROM household_requests  WHERE compound_id = p_compound AND status = 'waiting' AND created_at < p_before);
$$;

CREATE FUNCTION snapshot_compound(p_compound bigint, p_day date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO compound_daily
  SELECT p_compound, p_day, w.access + w.transfers + w.profiles + w.household,
         (SELECT count(*) FROM maintenance_requests WHERE compound_id = p_compound AND status <> 'closed'),
         (SELECT count(*) FROM guest_passes WHERE compound_id = p_compound AND visit_date = p_day AND status <> 'cancelled')
    FROM count_waiting(p_compound) w
  ON CONFLICT (compound_id, day) DO UPDATE SET waiting = excluded.waiting, open_jobs = excluded.open_jobs, guests = excluded.guests;
$$;

-- Safe to run again for the same day.
CREATE FUNCTION rollup_gate_day(p_compound bigint, p_day date) RETURNS void LANGUAGE sql AS $$
  DELETE FROM gate_hourly WHERE compound_id = p_compound AND day = p_day;
  INSERT INTO gate_hourly
  SELECT e.compound_id, p_day, extract(hour FROM e.occurred_at AT TIME ZONE c.timezone)::smallint,
         u.area_id, e.gate_id, e.kind,
         count(*) FILTER (WHERE e.accepted), count(*) FILTER (WHERE NOT e.accepted)
  FROM compounds c
  JOIN gate_entries e ON e.compound_id = c.id
   AND e.occurred_at >= p_day::timestamp AT TIME ZONE c.timezone
   AND e.occurred_at <  (p_day + 1)::timestamp AT TIME ZONE c.timezone
  LEFT JOIN units u ON u.id = e.unit_id
  WHERE c.id = p_compound
  GROUP BY 1, 2, 3, 4, 5, 6;
$$;

CREATE FUNCTION snapshot_units(p_compound bigint, p_day date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO units_daily
  SELECT u.compound_id, p_day, u.area_id, count(*),
         count(*) FILTER (WHERE status = 'owner_lives'), count(*) FILTER (WHERE status = 'rented'),
         count(*) FILTER (WHERE status = 'empty'),
         count(*) FILTER (WHERE status <> 'empty' AND EXISTS (
           SELECT 1 FROM unit_members m JOIN users x ON x.id = m.user_id
            WHERE m.unit_id = u.id AND m.status = 'active' AND x.last_sign_in_at IS NOT NULL)),
         sum(people_count)
  FROM units u WHERE u.compound_id = p_compound AND u.removed_at IS NULL
  GROUP BY 1, 2, 3
  ON CONFLICT (compound_id, day, area_id) DO UPDATE SET
    units = excluded.units, owner_lives = excluded.owner_lives, rented = excluded.rented,
    empty = excluded.empty, using_app = excluded.using_app, residents = excluded.residents;
$$;

-- Creates monthly partitions from p_from up to p_months ahead. Skips ones that exist.
CREATE FUNCTION ensure_partitions(p_from date DEFAULT current_date, p_months int DEFAULT 3)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE t text; m date;
BEGIN
  FOREACH t IN ARRAY ARRAY['gate_entries','activity_log'] LOOP
    FOR m IN SELECT generate_series(date_trunc('month', p_from::timestamp),
                                    date_trunc('month', current_date::timestamp) + make_interval(months => p_months),
                                    interval '1 month')::date LOOP
      EXECUTE format('CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
        t || to_char(m, '_YYYY_MM'), t,
        m::timestamp AT TIME ZONE 'UTC', (m + interval '1 month')::timestamp AT TIME ZONE 'UTC');
    END LOOP;
  END LOOP;
END $$;
SELECT ensure_partitions((current_date - interval '1 month')::date);

-- The night's work for one compound. If a night is missed, the next run fills in the missing gate figures.
CREATE FUNCTION run_compound_day(p_compound bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c compounds; v_today date; v_from date;
BEGIN
  SELECT * INTO STRICT c FROM compounds WHERE id = p_compound;
  v_today := (now() AT TIME ZONE c.timezone)::date;
  SELECT greatest(max(day) + 1, v_today - 31) INTO v_from FROM units_daily WHERE compound_id = c.id;
  UPDATE guest_passes SET status = 'missed'
   WHERE compound_id = c.id AND status = 'active' AND visit_date < v_today;
  PERFORM rollup_gate_day(c.id, d::date)
     FROM generate_series(least(coalesce(v_from, v_today - 1), v_today - 1), v_today - 1, interval '1 day') d;
  PERFORM snapshot_units(c.id, v_today - 1);
  PERFORM snapshot_compound(c.id, v_today - 1);
  IF c.status = 'live' AND extract(day FROM v_today) <= c.fee_due_day THEN
    PERFORM create_monthly_fees(c.id, date_trunc('month', v_today)::date);
  END IF;
END $$;

CREATE PROCEDURE run_daily_cleanup() LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM web_sessions    WHERE expires_at < now();
  DELETE FROM app_devices     WHERE expires_at < now();
  DELETE FROM pass_day_counts WHERE day < current_date - 7;
  DELETE FROM facility_day_counts WHERE day < current_date - 7;
  COMMIT;
  LOOP                                          -- old notifications go in small steps
    DELETE FROM notifications WHERE id IN
      (SELECT id FROM notifications WHERE created_at < now() - interval '6 months' LIMIT 5000);
    EXIT WHEN NOT FOUND;
    COMMIT;
  END LOOP;
  DELETE FROM staff_notifications WHERE created_at < now() - interval '6 months';
END $$;

-- Everything the night needs, in one go: CALL run_daily_jobs();
-- Saves after each compound, so nothing stays locked for long and one failure doesn't stop the rest.
-- The backend runs the same steps one by one instead, because Hyperdrive stops any call after 60 seconds.
CREATE PROCEDURE run_daily_jobs() LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  PERFORM ensure_partitions();
  COMMIT;
  FOR v_id IN SELECT id FROM compounds ORDER BY id LOOP
    BEGIN PERFORM run_compound_day(v_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'daily job failed for compound %: %', v_id, SQLERRM;
    END;
    COMMIT;
  END LOOP;
  CALL run_daily_cleanup();
END $$;

-- Tells management once about each request that waited 24 hours, each repair without a technician for 4 hours and each rental ending in 30 days.
CREATE FUNCTION alert_management() RETURNS void LANGUAGE sql AS $$
  WITH due AS (
    SELECT compound_id, 'access_requests'::dash_page AS page, 'late_review'::staff_alert AS alert,
           full_name || ' has waited 24 hours' AS title,
           'طلب ' || full_name || ' ينتظر منذ 24 ساعة' AS title_ar, '/apartments?id=' || id AS link, 'late:access:' || id AS key
      FROM access_requests WHERE status = 'waiting' AND created_at < now() - interval '24 hours'
    UNION ALL
    SELECT compound_id, 'access_requests', 'late_review', 'A sale to ' || buyer_name || ' has waited 24 hours',
           'طلب نقل ملكية إلى ' || buyer_name || ' ينتظر منذ 24 ساعة', '/apartments?kind=transfers&id=' || id, 'late:transfer:' || id
      FROM ownership_transfers WHERE status = 'waiting' AND created_at < now() - interval '24 hours'
    UNION ALL
    SELECT compound_id, 'profile_changes', 'late_review', 'A profile change has waited 24 hours',
           'طلب تغيير بيانات ينتظر منذ 24 ساعة', '/profiles?id=' || id, 'late:profile:' || id
      FROM profile_changes WHERE status = 'waiting' AND created_at < now() - interval '24 hours'
    UNION ALL
    SELECT compound_id, 'household', 'late_review', 'A household request has waited 24 hours',
           'طلب خاص بأفراد الأسرة ينتظر منذ 24 ساعة', '/household?id=' || id, 'late:household:' || id
      FROM household_requests WHERE status = 'waiting' AND created_at < now() - interval '24 hours'
    UNION ALL
    SELECT d.compound_id, 'units', 'rental_ending', 'The rental of ' || u.number || ' ends on ' || to_char(d.contract_ends_on, 'FMDD FMMonth'),
           'ينتهي إيجار ' || u.number || ' في ' || to_char(d.contract_ends_on, 'FMDD/FMMM/YYYY'), '/units?id=' || u.id, 'rental:' || d.id || ':' || d.contract_ends_on
      FROM residencies d JOIN units u ON u.id = d.unit_id
     WHERE d.kind = 'tenant' AND d.ended_at IS NULL AND d.contract_ends_on BETWEEN current_date AND current_date + 30
    UNION ALL                                    -- nobody ended it, so the tenant still gets in
    SELECT d.compound_id, 'units', 'rental_ending', 'The rental of ' || u.number || ' is over, and the tenant still has access',
           'انتهى إيجار ' || u.number || ' وما زال المستأجر لديه صلاحية الدخول', '/units?id=' || u.id, 'rental_over:' || d.id || ':' || d.contract_ends_on
      FROM residencies d JOIN units u ON u.id = d.unit_id
     WHERE d.kind = 'tenant' AND d.ended_at IS NULL AND d.contract_ends_on < current_date
    UNION ALL
    SELECT q.compound_id, 'maintenance', 'no_technician', 'R-' || q.request_no || ' in ' || u.number || ' has no technician yet',
           'الطلب R-' || q.request_no || ' في ' || u.number || ' بدون فني حتى الآن', '/maintenance?id=' || q.id, 'nobody:' || q.id
      FROM maintenance_requests q JOIN units u ON u.id = q.unit_id
     WHERE q.status = 'received' AND q.technician_id IS NULL AND q.created_at < now() - interval '4 hours'
  ), reminded AS (
    INSERT INTO access_request_events (request_id, event)
    SELECT id, 'reminder' FROM access_requests r WHERE status = 'waiting' AND created_at < now() - interval '24 hours'
       AND NOT EXISTS (SELECT 1 FROM access_request_events e WHERE e.request_id = r.id AND e.event = 'reminder')
  )
  INSERT INTO staff_notifications (staff_id, alert, title, link, once_key)
  SELECT s.id, d.alert, CASE s.language WHEN 'ar' THEN d.title_ar ELSE d.title END, d.link, d.key
    FROM due d JOIN staff s ON s.compound_id = d.compound_id AND s.kind = 'office' AND s.status = 'active'
    JOIN staff_permissions p ON p.staff_id = s.id AND p.page = d.page
    LEFT JOIN staff_alert_settings a ON a.staff_id = s.id AND a.alert = d.alert
   WHERE coalesce(a.enabled, true)
  ON CONFLICT (staff_id, once_key) WHERE once_key IS NOT NULL DO NOTHING;
$$;

-- Run every hour. Codes are counted in otp_daily_usage, so expired ones can go at once.
CREATE FUNCTION run_hourly_jobs() RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_id bigint; v_user bigint; v_compound bigint;
BEGIN
  PERFORM alert_management();
  DELETE FROM saved_answers WHERE created_at < now() - interval '1 day';
  DELETE FROM otp_codes WHERE expires_at < now();
  DELETE FROM password_failures WHERE first_at < now() - interval '1 day';
  DELETE FROM otp_daily_usage WHERE day < current_date - 30 OR (scope LIKE 'ip:%' AND day < current_date - 1);
  UPDATE payments SET status = 'failed' WHERE status = 'pending' AND created_at < now() - interval '1 hour';
  FOR v_id IN SELECT id FROM login_changes WHERE status = 'open' AND apply_after <= now() LOOP
    BEGIN PERFORM complete_login_change(v_id);
    EXCEPTION WHEN unique_violation OR raise_exception THEN      -- the new number was taken meanwhile
      UPDATE login_changes SET status = 'stopped', finished_at = now() WHERE id = v_id RETURNING user_id, checked_compound_id INTO v_user, v_compound;
      PERFORM tell(v_user, v_compound, 'profile', NULL, 'Your sign-in number wasn''t changed', 'لم يتغير رقم دخولك',
        'The new number can''t be used. Ask again with another one', 'لا يمكن استخدام الرقم الجديد. اطلب التغيير برقم آخر');
    END;
  END LOOP;
  DELETE FROM login_changes WHERE status = 'open' AND apply_after IS NULL AND created_at < now() - interval '30 days';
END $$;
