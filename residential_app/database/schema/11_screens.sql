-- The two busiest screens, each in one call instead of 5 to 12.

-- App home, in the person's own language. Empty result = this person has no access to this apartment.
CREATE FUNCTION app_home(p_user bigint, p_unit bigint) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'residency_id', m.residency_id,
    'units', (SELECT jsonb_agg(jsonb_build_object('id', x.unit_id, 'number', n.number, 'compound', c.name, 'role', x.role) ORDER BY x.id)
                FROM unit_members x JOIN units n ON n.id = x.unit_id JOIN compounds c ON c.id = x.compound_id AND c.status <> 'stopped'
               WHERE x.user_id = p_user AND x.status = 'active'),
    'unread', (SELECT count(*) FROM (SELECT 1 FROM notifications WHERE user_id = p_user AND read_at IS NULL LIMIT 100) q),
    'news',   (SELECT jsonb_agg(q) FROM (SELECT id, kind,
                     CASE p.language WHEN 'ar' THEN coalesce(title_ar, title_en) ELSE coalesce(title_en, title_ar) END AS title,
                     CASE p.language WHEN 'ar' THEN coalesce(body_ar, body_en) ELSE coalesce(body_en, body_ar) END AS body, published_at FROM posts
                WHERE compound_id = m.compound_id AND status = 'published' AND kind IN ('announcement','event')
                  AND (area_id IS NULL OR area_id = u.area_id) ORDER BY published_at DESC, id DESC LIMIT 3) q),
    'around', (SELECT jsonb_agg(q) FROM (SELECT id, kind,
                     CASE p.language WHEN 'ar' THEN coalesce(title_ar, title_en) ELSE coalesce(title_en, title_ar) END AS title, event_at, published_at FROM posts
                WHERE compound_id = m.compound_id AND status = 'published' AND kind <> 'announcement'
                  AND (area_id IS NULL OR area_id = u.area_id) ORDER BY published_at DESC, id DESC LIMIT 3) q))
  FROM unit_members m JOIN units u ON u.id = m.unit_id JOIN users p ON p.id = m.user_id
  JOIN compounds k ON k.id = m.compound_id AND k.status <> 'stopped'
  WHERE m.user_id = p_user AND m.unit_id = p_unit AND m.status = 'active';
$$;

-- Dashboard Overview. "Today" is the compound's own calendar day.
CREATE FUNCTION dash_overview(p_compound bigint) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE v_zone text; v_today date; v_from timestamptz; v_to timestamptz;
BEGIN
  SELECT timezone, (now() AT TIME ZONE timezone)::date INTO v_zone, v_today FROM compounds WHERE id = p_compound;
  v_from := v_today::timestamp AT TIME ZONE v_zone;
  v_to   := (v_today + 1)::timestamp AT TIME ZONE v_zone;
  RETURN jsonb_build_object(
    'waiting', (SELECT to_jsonb(w) FROM count_waiting(p_compound) w),
    'late',    (SELECT w.access + w.transfers + w.profiles + w.household FROM count_waiting(p_compound, now() - interval '24 hours') w),
    'jobs',    (SELECT jsonb_build_object('open', count(*), 'nobody', count(*) FILTER (WHERE technician_id IS NULL),
                       'oldest_nobody', min(created_at) FILTER (WHERE technician_id IS NULL))
                  FROM maintenance_requests WHERE compound_id = p_compound AND status <> 'closed'),
    'guests',  (SELECT jsonb_build_object('today', count(*), 'arrived', count(*) FILTER (WHERE status = 'entered'))
                  FROM guest_passes WHERE compound_id = p_compound AND visit_date = v_today AND status <> 'cancelled'),
    'today',   (SELECT jsonb_agg(q) FROM (SELECT extract(hour FROM occurred_at AT TIME ZONE v_zone) AS hour, gate_id, kind, count(*) AS n
                  FROM gate_entries WHERE compound_id = p_compound AND occurred_at >= v_from AND occurred_at < v_to AND accepted
                 GROUP BY 1, 2, 3) q),
    'before',  (SELECT jsonb_agg(q) FROM (SELECT day, hour, sum(accepted) AS n FROM gate_hourly
                 WHERE compound_id = p_compound AND day IN (v_today - 1, v_today - 7) GROUP BY 1, 2) q),
    'week',    (SELECT jsonb_agg(to_jsonb(d) - 'compound_id' ORDER BY d.day) FROM compound_daily d
                 WHERE d.compound_id = p_compound AND d.day >= v_today - 7),
    'technicians', (SELECT jsonb_agg(q) FROM (SELECT s.id, s.full_name, count(r.id) AS open FROM staff s
                  LEFT JOIN maintenance_requests r ON r.technician_id = s.id AND r.status <> 'closed'
                 WHERE s.compound_id = p_compound AND s.kind = 'technician' AND s.status <> 'stopped' GROUP BY s.id) q));
END $$;
