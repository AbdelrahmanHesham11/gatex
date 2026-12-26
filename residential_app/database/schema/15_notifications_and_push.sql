-- Tells residents what happened, and sends it to their phones.
-- The notification is written in the same step as the event itself, so neither can exist without the other.

ALTER TABLE notifications ADD COLUMN push_at timestamptz DEFAULT now();     -- empty = only in the app, no push

-- Pushes that still have to go out, and those we don't have a result for yet. Finished ones are deleted.
CREATE TABLE push_messages (
  notification_id bigint NOT NULL REFERENCES notifications ON DELETE CASCADE,
  device_id       bigint NOT NULL REFERENCES app_devices ON DELETE CASCADE,
  next_at         timestamptz NOT NULL,          -- when to send it, try again, or ask for the result
  attempts        smallint NOT NULL DEFAULT 0,
  push_token      text CHECK (length(push_token) <= 1000),        -- where it was sent
  ticket_id       text UNIQUE CHECK (length(ticket_id) <= 100),   -- Expo's number for it. Empty = not sent yet
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, device_id)
);
CREATE INDEX push_messages_send_ix    ON push_messages (next_at) WHERE ticket_id IS NULL;
CREATE INDEX push_messages_receipt_ix ON push_messages (next_at) WHERE ticket_id IS NOT NULL;
CREATE INDEX push_messages_device_ix  ON push_messages (device_id);
ALTER TABLE push_messages ENABLE ROW LEVEL SECURITY;              -- no rules: only the functions below touch it

CREATE FUNCTION queue_pushes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO push_messages (notification_id, device_id, next_at)
  SELECT n.id, d.id, n.push_at FROM added n JOIN app_devices d ON d.user_id = n.user_id
   WHERE n.push_at IS NOT NULL AND d.push_token IS NOT NULL AND d.expires_at > now();
  RETURN NULL;
END $$;
CREATE TRIGGER notifications_push AFTER INSERT ON notifications REFERENCING NEW TABLE AS added
  FOR EACH STATEMENT EXECUTE FUNCTION queue_pushes();

-- News from the night job waits until 9 in the morning.
CREATE FUNCTION in_daytime(p_compound bigint) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN l.t::time < '09:00' THEN (l.t::date + time '09:00') AT TIME ZONE c.timezone
              WHEN l.t::time > '21:00' THEN (l.t::date + 1 + time '09:00') AT TIME ZONE c.timezone ELSE now() END
    FROM compounds c, LATERAL (SELECT now() AT TIME ZONE c.timezone AS t) l WHERE c.id = p_compound;
$$;

-- One notification, in the person's own language.
CREATE FUNCTION tell(p_user bigint, p_compound bigint, p_topic resident_topic, p_link text,
                     p_en text, p_ar text, p_body_en text, p_body_ar text, p_push_at timestamptz DEFAULT now()) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO notifications (user_id, compound_id, topic, title, body, link, push_at)
  SELECT id, p_compound, p_topic, CASE language WHEN 'ar' THEN p_ar ELSE p_en END, CASE language WHEN 'ar' THEN p_body_ar ELSE p_body_en END, p_link, p_push_at
    FROM users WHERE id = p_user AND deleted_at IS NULL;
$$;

CREATE FUNCTION tell_about_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r decision_reasons; v_name text; v_ar text; v_joined boolean; v_no text;
BEGIN
  SELECT * INTO r FROM decision_reasons WHERE code = NEW.reason_code;
  CASE TG_TABLE_NAME
  WHEN 'guest_passes' THEN
    IF NEW.status = 'entered' THEN
      SELECT name INTO v_name FROM gates WHERE id = NEW.entered_gate_id;
      PERFORM tell(NEW.created_by, NEW.compound_id, 'gate', '/passes/' || NEW.id, NEW.guest_name || ' arrived', 'وصول ' || NEW.guest_name,
        'Entered at ' || coalesce(v_name, 'the gate') || ' with your guest pass', 'تم الدخول من ' || coalesce(v_name, 'البوابة') || ' بتصريح الزيارة');
    ELSIF NEW.status = 'missed' THEN
      PERFORM tell(NEW.created_by, NEW.compound_id, 'gate', '/passes/' || NEW.id, NEW.guest_name || '''s pass ended', 'انتهى تصريح ' || NEW.guest_name,
        'The pass wasn''t used', 'لم يُستخدم التصريح', in_daytime(NEW.compound_id));
    ELSIF NEW.status = 'cancelled' AND NEW.reason_code NOT IN ('pass.moved_out', 'pass.member_removed') THEN   -- empty = the resident did it
      PERFORM tell(NEW.created_by, NEW.compound_id, 'gate', '/passes/' || NEW.id, 'Management cancelled ' || NEW.guest_name || '''s pass',
        'ألغت الإدارة تصريح ' || NEW.guest_name, r.label_en, r.label_ar);
    END IF;
  WHEN 'bookings' THEN
    IF NEW.status = 'cancelled' AND NEW.reason_code <> 'booking.moved_out' THEN
      SELECT name_en, name_ar INTO v_name, v_ar FROM facilities WHERE id = NEW.facility_id;
      PERFORM tell(NEW.user_id, NEW.compound_id, 'news', '/bookings/' || NEW.id, 'Your ' || v_name || ' booking was cancelled', 'تم إلغاء حجز ' || v_ar,
        to_char(NEW.day, 'FMDD/FMMM') || ', ' || to_char(NEW.start_time, 'HH24:MI') || '. ' || r.label_en,
        to_char(NEW.day, 'FMDD/FMMM') || '، ' || to_char(NEW.start_time, 'HH24:MI') || '. ' || r.label_ar);
    END IF;
  WHEN 'access_requests' THEN
    SELECT name INTO v_name FROM compounds WHERE id = NEW.compound_id;
    v_name := NEW.unit_number || ', ' || v_name;
    IF NEW.status = 'document_needed' THEN
      PERFORM tell(NEW.user_id, NEW.compound_id, 'profile', '/access-requests/' || NEW.id, 'Management needs a document', 'تحتاج الإدارة إلى مستند', v_name, v_name);
    ELSIF NEW.status = 'approved' THEN           -- a push only when the person asked for it
      PERFORM tell(NEW.user_id, NEW.compound_id, 'profile', '/units/' || NEW.unit_id, 'Your apartment is approved', 'تمت الموافقة على شقتك', v_name, v_name,
        CASE WHEN NEW.notify_on_approval THEN now() END);
    ELSIF NEW.status = 'rejected' THEN
      PERFORM tell(NEW.user_id, NEW.compound_id, 'profile', '/access-requests/' || NEW.id, 'Your apartment request wasn''t approved', 'لم تتم الموافقة على طلب شقتك', r.label_en, r.label_ar);
    END IF;
  WHEN 'profile_changes' THEN
    v_name := CASE NEW.field WHEN 'mobile' THEN 'mobile number' ELSE NEW.field::text END;
    v_ar := CASE NEW.field WHEN 'name' THEN 'الاسم الجديد' WHEN 'mobile' THEN 'رقم الهاتف الجديد' WHEN 'email' THEN 'البريد الإلكتروني الجديد' ELSE 'الصورة الجديدة' END;
    IF NEW.status = 'approved' THEN
      PERFORM tell(NEW.user_id, NEW.compound_id, 'profile', '/profile-changes/' || NEW.id, 'Your new ' || v_name || ' is approved', 'تمت الموافقة على ' || v_ar, NULL, NULL);
    ELSIF NEW.status = 'rejected' THEN
      PERFORM tell(NEW.user_id, NEW.compound_id, 'profile', '/profile-changes/' || NEW.id, 'Your new ' || v_name || ' wasn''t approved', 'لم تتم الموافقة على ' || v_ar, r.label_en, r.label_ar);
    END IF;
  WHEN 'household_requests' THEN
    SELECT full_name, user_id IS NOT NULL INTO v_name, v_joined FROM unit_members WHERE id = NEW.member_id;
    IF NEW.status = 'approved' AND NEW.kind = 'new_member' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/members/' || NEW.member_id, v_name || ' is approved', 'تمت الموافقة على ' || v_name,
        CASE WHEN NOT v_joined THEN 'Copy the link and send it to them' END, CASE WHEN NOT v_joined THEN 'انسخ الرابط وأرسله' END);
    ELSIF NEW.status = 'approved' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/members/' || NEW.member_id, 'The change for ' || v_name || ' is approved', 'تمت الموافقة على تعديل بيانات ' || v_name, NULL, NULL);
    ELSIF NEW.status = 'rejected' AND NEW.kind = 'new_member' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/members/' || NEW.member_id, v_name || ' wasn''t approved', 'لم تتم الموافقة على ' || v_name, r.label_en, r.label_ar);
    ELSIF NEW.status = 'rejected' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/members/' || NEW.member_id, 'The change for ' || v_name || ' wasn''t approved', 'لم تتم الموافقة على تعديل بيانات ' || v_name, r.label_en, r.label_ar);
    END IF;
  WHEN 'ownership_transfers' THEN
    SELECT number INTO v_no FROM units WHERE id = NEW.unit_id;
    IF NEW.status = 'approved' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/transfers/' || NEW.id, 'The transfer of ' || v_no || ' is approved', 'تمت الموافقة على نقل ملكية ' || v_no, 'To ' || NEW.buyer_name, 'إلى ' || NEW.buyer_name);
      PERFORM tell(u.id, NEW.compound_id, 'profile', '/units/' || NEW.unit_id, v_no || ' is now yours', 'أصبحت ' || v_no || ' ملكك', NULL, NULL) FROM users u WHERE u.mobile = NEW.buyer_mobile AND u.mobile_proven;
    ELSIF NEW.status = 'rejected' THEN
      PERFORM tell(NEW.requested_by, NEW.compound_id, 'profile', '/transfers/' || NEW.id, 'The transfer of ' || v_no || ' wasn''t approved', 'لم تتم الموافقة على نقل ملكية ' || v_no, r.label_en, r.label_ar);
    END IF;
  END CASE;
  RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['guest_passes','bookings','access_requests','profile_changes','household_requests','ownership_transfers'] LOOP
    EXECUTE format('CREATE TRIGGER z_tell AFTER UPDATE OF status ON %I FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION tell_about_change()', t);
  END LOOP; END $$;

CREATE FUNCTION tell_about_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_name text;
BEGIN
  IF NEW.status = 'in_progress' THEN
    SELECT full_name INTO v_name FROM staff WHERE id = NEW.technician_id;
    PERFORM tell(NEW.user_id, NEW.compound_id, 'request', '/maintenance/' || NEW.id, 'Request R-' || NEW.request_no || ' is in progress', 'بدأ العمل على الطلب R-' || NEW.request_no,
      'Technician: ' || v_name, 'الفني: ' || v_name);
  ELSIF NEW.status = 'closed' THEN
    PERFORM tell(NEW.user_id, NEW.compound_id, 'request', '/maintenance/' || NEW.id, 'Request R-' || NEW.request_no || ' is done', 'تم الانتهاء من الطلب R-' || NEW.request_no,
      'Tell us how it went', 'أخبرنا برأيك في الخدمة');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER z_tell AFTER UPDATE OF status ON maintenance_requests FOR EACH ROW WHEN (NEW.status <> OLD.status) EXECUTE FUNCTION tell_about_job();

CREATE FUNCTION tell_about_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r decision_reasons;
BEGIN
  IF NEW.author_user_id IS NOT NULL AND NEW.status = 'published' THEN
    PERFORM tell(NEW.author_user_id, NEW.compound_id, 'news', '/posts/' || NEW.id, 'Your post is published', 'تم نشر منشورك', coalesce(NEW.title_en, NEW.title_ar), coalesce(NEW.title_ar, NEW.title_en));
  ELSIF NEW.author_user_id IS NOT NULL AND NEW.status = 'rejected' THEN
    SELECT * INTO r FROM decision_reasons WHERE code = NEW.reason_code;
    PERFORM tell(NEW.author_user_id, NEW.compound_id, 'news', '/posts/' || NEW.id, 'Your post wasn''t published', 'لم يتم نشر منشورك', r.label_en, r.label_ar);
  END IF;
  IF NEW.status = 'published' AND NEW.send_notification THEN
    INSERT INTO notifications (user_id, compound_id, topic, title, link)
    SELECT DISTINCT p.id, NEW.compound_id, 'news'::resident_topic,
           CASE p.language WHEN 'ar' THEN coalesce(NEW.title_ar, NEW.title_en) ELSE coalesce(NEW.title_en, NEW.title_ar) END, '/posts/' || NEW.id
      FROM unit_members m JOIN users p ON p.id = m.user_id JOIN units u ON u.id = m.unit_id
     WHERE m.compound_id = NEW.compound_id AND m.status = 'active' AND (NEW.area_id IS NULL OR u.area_id = NEW.area_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER z_tell_new AFTER INSERT ON posts FOR EACH ROW WHEN (NEW.status = 'published') EXECUTE FUNCTION tell_about_post();
CREATE TRIGGER z_tell AFTER UPDATE OF status ON posts FOR EACH ROW WHEN (NEW.status <> OLD.status AND OLD.status <> 'hidden') EXECUTE FUNCTION tell_about_post();

-- Thousands of fees are made at once, so this runs once for all of them.
CREATE FUNCTION tell_about_fees() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ar text[] := ARRAY['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
BEGIN
  INSERT INTO notifications (user_id, compound_id, topic, title, body, link, push_at)
  SELECT p.id, f.compound_id, 'money',
         CASE p.language WHEN 'ar' THEN 'رسوم خدمة ' || ar[extract(month FROM f.month)::int] || ' جاهزة' ELSE to_char(f.month, 'FMMonth') || ' service fee is ready' END,
         CASE p.language WHEN 'ar' THEN 'تستحق في ' || extract(day FROM f.due_on) || ' ' || ar[extract(month FROM f.due_on)::int] || '، ' || u.number
                         ELSE 'Due by ' || to_char(f.due_on, 'FMMonth FMDD') || ', ' || u.number END,
         '/fees/' || f.unit_id, c.at
    FROM added f JOIN units u ON u.id = f.unit_id JOIN unit_members m ON m.residency_id = f.residency_id AND m.role = 'owner' AND m.status = 'active'
    JOIN users p ON p.id = m.user_id JOIN (SELECT compound_id, in_daytime(compound_id) AS at FROM (SELECT DISTINCT compound_id FROM added) q) c ON c.compound_id = f.compound_id;
  RETURN NULL;
END $$;
CREATE TRIGGER z_tell AFTER INSERT ON service_fees REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION tell_about_fees();

CREATE FUNCTION tell_about_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM tell(m.user_id, NEW.compound_id, 'money', '/fees/' || f.unit_id, 'Payment received', 'تم استلام الدفعة',
               c.currency || ' ' || NEW.amount || ', receipt ' || NEW.receipt_no, NEW.amount || ' ' || c.currency || '، إيصال رقم ' || NEW.receipt_no)
     FROM service_fees f JOIN compounds c ON c.id = f.compound_id JOIN unit_members m ON m.residency_id = f.residency_id AND m.role = 'owner' AND m.status = 'active'
    WHERE f.id = NEW.service_fee_id AND m.user_id IS NOT NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER z_tell_new AFTER INSERT ON payments FOR EACH ROW WHEN (NEW.status = 'succeeded') EXECUTE FUNCTION tell_about_payment();
CREATE TRIGGER z_tell AFTER UPDATE OF status ON payments FOR EACH ROW WHEN (NEW.status = 'succeeded' AND OLD.status <> 'succeeded') EXECUTE FUNCTION tell_about_payment();

-- Hands out pushes to send. Two jobs at the same moment never get the same one. One that isn't reported back is
-- handed out again after 1, 2, 4, 8 and 16 minutes, then dropped. Nothing older than a day is sent.
CREATE FUNCTION take_pushes(p_most integer) RETURNS TABLE (notification_id bigint, device_id bigint, push_token text, title text, body text, link text, urgent boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
BEGIN
  DELETE FROM push_messages p WHERE p.ticket_id IS NULL AND p.next_at <= now() AND (p.attempts >= 6 OR p.created_at < now() - interval '1 day'
     OR NOT EXISTS (SELECT 1 FROM app_devices d WHERE d.id = p.device_id AND d.push_token IS NOT NULL));
  RETURN QUERY
  UPDATE push_messages p SET attempts = p.attempts + 1, next_at = now() + interval '1 minute' * power(2, p.attempts), push_token = d.push_token
    FROM (SELECT q.notification_id AS n, q.device_id AS d FROM push_messages q WHERE q.ticket_id IS NULL AND q.next_at <= now()
           ORDER BY q.next_at LIMIT least(p_most, 1000) FOR UPDATE SKIP LOCKED) w
    JOIN notifications n ON n.id = w.n JOIN app_devices d ON d.id = w.d AND d.push_token IS NOT NULL
   WHERE p.notification_id = w.n AND p.device_id = w.d
  RETURNING p.notification_id, p.device_id, p.push_token, n.title, n.body, n.link, n.topic = 'gate';
END $$;

-- What Expo answered: [{"n":1,"d":2,"ticket":"…"}] sent, {"n":1,"d":2,"gone":true} the app isn't on that phone any more,
-- {"n":1,"d":2} refused for another reason.
CREATE FUNCTION pushes_answered(p_answers jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE push_messages p SET ticket_id = a.ticket, next_at = now() + interval '15 minutes'
    FROM jsonb_to_recordset(p_answers) AS a(n bigint, d bigint, ticket text) WHERE p.notification_id = a.n AND p.device_id = a.d AND a.ticket IS NOT NULL;
  UPDATE app_devices x SET push_token = NULL FROM jsonb_to_recordset(p_answers) AS a(n bigint, d bigint, gone boolean)
    JOIN push_messages p ON p.notification_id = a.n AND p.device_id = a.d WHERE a.gone AND x.push_token = p.push_token;    -- not a newer one
  DELETE FROM push_messages p USING jsonb_to_recordset(p_answers) AS a(n bigint, d bigint, ticket text)
   WHERE p.notification_id = a.n AND p.device_id = a.d AND a.ticket IS NULL;
END $$;

-- 15 minutes later: did they arrive at Apple and Google? Expo forgets the results after a day.
CREATE FUNCTION take_receipts(p_most integer) RETURNS SETOF text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM push_messages WHERE ticket_id IS NOT NULL AND next_at <= now() AND created_at < now() - interval '2 days';
  RETURN QUERY UPDATE push_messages p SET next_at = now() + interval '15 minutes'
    FROM (SELECT ticket_id FROM push_messages WHERE ticket_id IS NOT NULL AND next_at <= now() ORDER BY next_at LIMIT least(p_most, 1000) FOR UPDATE SKIP LOCKED) w
   WHERE p.ticket_id = w.ticket_id RETURNING p.ticket_id;
END $$;
CREATE FUNCTION receipts_answered(p_done text[], p_gone text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE app_devices x SET push_token = NULL FROM push_messages p WHERE p.ticket_id = ANY (p_gone) AND x.push_token = p.push_token;
  DELETE FROM push_messages WHERE ticket_id = ANY (p_done || p_gone);
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['queue_pushes','in_daytime','tell','tell_about_change','tell_about_job','tell_about_post','tell_about_fees','tell_about_payment',
                           'take_pushes','pushes_answered','take_receipts','receipts_answered'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %I FROM PUBLIC', f);
  END LOOP; END $$;
GRANT EXECUTE ON FUNCTION take_pushes, pushes_answered, take_receipts, receipts_answered TO gatex_jobs;
