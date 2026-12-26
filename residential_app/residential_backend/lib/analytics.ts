import type { Db } from "./db";

/** The days somebody asked about and the same number of days before them. Both ends included, in the compound's own calendar. */
export interface Period { compound: number; zone: string; from: string; to: string; before: string; bucket: "day" | "month"; area: number | null }

const base = (p: Period) => [p.compound, p.zone, p.from, p.to, p.before, p.area];
/** $1 compound, $2 zone, $3 from, $4 to, $5 where the earlier period starts, $6 area. */
const local = (column: string) => `(${column} AT TIME ZONE $2)::date`;
const since = (column: string, day: string) => `${column} >= ${day}::date::timestamp AT TIME ZONE $2`;
const until = (column: string) => `${column} < ($4::date + 1)::timestamp AT TIME ZONE $2`;
/** One point for every day or month, also when nothing happened. */
const points = (p: Period, sums: string, from: string) =>
  `SELECT b::date AS day, ${sums} FROM generate_series(date_trunc('${p.bucket}', $3::timestamp), $4::timestamp, '1 ${p.bucket}') b LEFT JOIN ${from} ON date_trunc('${p.bucket}', q.day::timestamp) = b GROUP BY b ORDER BY b`;

export async function gate(db: Db, p: Period) {
  // Days that are over come from the small table; today is counted from the entries themselves
  const all = `WITH e AS MATERIALIZED (
      SELECT day, hour, area_id, gate_id, kind, accepted, rejected FROM gate_hourly WHERE compound_id = $1 AND day BETWEEN $5 AND $4 AND day < ${local("now()")} AND ($6::bigint IS NULL OR area_id = $6)
      UNION ALL
      SELECT ${local("g.occurred_at")}, extract(hour FROM g.occurred_at AT TIME ZONE $2)::smallint, u.area_id, g.gate_id, g.kind, count(*) FILTER (WHERE g.accepted)::integer, count(*) FILTER (WHERE NOT g.accepted)::integer
        FROM gate_entries g LEFT JOIN units u ON u.id = g.unit_id
       WHERE g.compound_id = $1 AND g.occurred_at >= ${local("now()")}::timestamp AT TIME ZONE $2 AND ${until("g.occurred_at")} AND ($6::bigint IS NULL OR u.area_id = $6) GROUP BY 1, 2, 3, 4, 5)`;
  const totals = (when: string) => `(SELECT jsonb_build_object('residents', coalesce(sum(accepted) FILTER (WHERE kind = 'resident'), 0), 'guests', coalesce(sum(accepted) FILTER (WHERE kind = 'guest'), 0), 'refused', coalesce(sum(rejected), 0)) FROM e WHERE ${when})`;
  const missed = (when: string) => `(SELECT jsonb_build_object('missed', count(*) FILTER (WHERE g.status = 'missed'), 'over', count(*)) FROM guest_passes g JOIN units u ON u.id = g.unit_id
      WHERE g.compound_id = $1 AND g.status IN ('entered', 'missed') AND ${when} AND ($6::bigint IS NULL OR u.area_id = $6))`;
  const [row] = await db(
    `${all} SELECT ${totals("day >= $3")} AS now, ${totals("day < $3")} AS before, ${missed("g.visit_date BETWEEN $3 AND $4")} AS passes, ${missed("g.visit_date >= $5 AND g.visit_date < $3")} AS passes_before,
       (SELECT jsonb_agg(x) FROM (${points(p, "coalesce(sum(q.accepted) FILTER (WHERE q.kind = 'resident'), 0) AS residents, coalesce(sum(q.accepted) FILTER (WHERE q.kind = 'guest'), 0) AS guests", "(SELECT * FROM e WHERE day >= $3) q")}) x) AS points,
       (SELECT jsonb_agg(x) FROM (SELECT g.id, g.name, sum(e.accepted) AS n FROM e JOIN gates g ON g.id = e.gate_id WHERE e.day >= $3 GROUP BY g.id ORDER BY 3 DESC) x) AS gates,
       (SELECT jsonb_agg(x) FROM (SELECT a.id, a.name, sum(e.accepted) AS n FROM e JOIN areas a ON a.id = e.area_id WHERE e.day >= $3 GROUP BY a.id ORDER BY 3 DESC) x) AS areas,
       (SELECT jsonb_agg(x) FROM (SELECT extract(dow FROM day)::integer AS dow, hour, sum(accepted) AS n FROM e WHERE day >= $3 GROUP BY 1, 2 HAVING sum(accepted) > 0) x) AS heat`, base(p));
  return row;
}

export async function approvals(db: Db, p: Period) {
  const part = (type: string, table: string, unit: string) =>
    `SELECT '${type}'::text AS type, q.created_at, q.decided_at, q.status, q.reason_code, extract(epoch FROM q.decided_at - q.created_at) / 3600 AS hours FROM ${table} q LEFT JOIN units u ON u.id = ${unit}
      WHERE q.compound_id = $1 AND q.status <> 'cancelled' AND ${since("q.created_at", "$5")} AND ${until("q.created_at")} AND ($6::bigint IS NULL OR u.area_id = $6)`;
  const sums = `count(*) AS received, count(*) FILTER (WHERE status = 'approved') AS approved, count(*) FILTER (WHERE status = 'rejected') AS rejected, round(avg(hours) FILTER (WHERE status IN ('approved', 'rejected')), 1)::float AS hours,
       count(*) FILTER (WHERE coalesce(hours, extract(epoch FROM now() - created_at) / 3600) > 24) AS late`;
  const start = "$3::date::timestamp AT TIME ZONE $2";
  const [row] = await db(
    `WITH r AS MATERIALIZED (${part("access", "access_requests", "q.unit_id")} UNION ALL ${part("transfer", "ownership_transfers", "q.unit_id")} UNION ALL ${part("profile", "profile_changes", "q.unit_id")}
       UNION ALL ${part("household", "household_requests", "(SELECT unit_id FROM unit_members m WHERE m.id = q.member_id)")})
     SELECT (SELECT to_jsonb(x) FROM (SELECT ${sums} FROM r WHERE created_at >= ${start}) x) AS now, (SELECT to_jsonb(x) FROM (SELECT ${sums} FROM r WHERE created_at < ${start}) x) AS before,
       (SELECT jsonb_agg(x) FROM (${points(p, "count(q.day) AS n", `(SELECT ${local("created_at")} AS day FROM r WHERE created_at >= ${start}) q`)}) x) AS points,
       (SELECT jsonb_agg(x) FROM (SELECT type, ${sums} FROM r WHERE created_at >= ${start} GROUP BY type ORDER BY 2 DESC) x) AS types,
       (SELECT jsonb_agg(x) FROM (SELECT width_bucket(hours, ARRAY[1, 4, 12, 24]::numeric[]) AS step, count(*) AS n FROM r WHERE created_at >= ${start} AND status IN ('approved', 'rejected') GROUP BY 1) x) AS speed,
       (SELECT jsonb_agg(x) FROM (SELECT d.label_en, d.label_ar, count(*) AS n FROM r JOIN decision_reasons d ON d.code = r.reason_code WHERE r.created_at >= ${start} AND r.status = 'rejected' GROUP BY d.code ORDER BY 3 DESC LIMIT 8) x) AS reasons`, base(p));
  return row;
}

export async function maintenance(db: Db, p: Period) {
  const start = "$3::date::timestamp AT TIME ZONE $2", days = "round(avg(extract(epoch FROM closed_at - created_at) / 86400), 1)::float";
  const totals = (when: string, closed: string) => `jsonb_build_object('received', (SELECT count(*) FROM r WHERE ${when}), 'days', (SELECT ${days} FROM r WHERE ${closed}), 'rating', (SELECT round(avg(rating), 1)::float FROM r WHERE ${closed}))`;
  const [row] = await db(
    `WITH r AS MATERIALIZED (SELECT q.*, u.area_id FROM maintenance_requests q JOIN units u ON u.id = q.unit_id
        WHERE q.compound_id = $1 AND ${until("q.created_at")} AND (${since("q.created_at", "$5")} OR (q.status = 'closed' AND ${since("q.closed_at", "$5")})) AND ($6::bigint IS NULL OR u.area_id = $6))
     SELECT ${totals(`created_at >= ${start}`, `closed_at >= ${start}`)} AS now, ${totals(`created_at >= $5::date::timestamp AT TIME ZONE $2 AND created_at < ${start}`, `closed_at >= $5::date::timestamp AT TIME ZONE $2 AND closed_at < ${start}`)} AS before,
       (SELECT count(*) FROM maintenance_requests q JOIN units u ON u.id = q.unit_id WHERE q.compound_id = $1 AND q.status <> 'closed' AND ($6::bigint IS NULL OR u.area_id = $6)) AS open,
       (SELECT jsonb_agg(x) FROM (${points(p, "count(q.day) AS n", `(SELECT ${local("created_at")} AS day FROM r WHERE created_at >= ${start}) q`)}) x) AS points,
       (SELECT jsonb_agg(x) FROM (SELECT a.id, a.name, count(*) AS n FROM r JOIN areas a ON a.id = r.area_id WHERE r.created_at >= ${start} GROUP BY a.id ORDER BY 3 DESC) x) AS areas,
       (SELECT jsonb_agg(x) FROM (SELECT category, count(*) AS n FROM r WHERE created_at >= ${start} GROUP BY 1 ORDER BY 2 DESC) x) AS categories,
       (SELECT jsonb_agg(x) FROM (SELECT s.id, s.full_name AS name, count(r.id) AS closed, ${days.replaceAll("closed_at", "r.closed_at").replace("- created_at", "- r.created_at")} AS days, round(avg(r.rating), 1)::float AS rating,
            (SELECT count(*) FROM maintenance_requests o WHERE o.technician_id = s.id AND o.status <> 'closed') AS open
          FROM staff s LEFT JOIN r ON r.technician_id = s.id AND r.closed_at >= ${start} WHERE s.kind = 'technician' AND s.status <> 'stopped' GROUP BY s.id ORDER BY 3 DESC, 2) x) AS technicians`, base(p));
  return row;
}

export async function facilities(db: Db, p: Period) {
  const totals = (when: string) => `(SELECT jsonb_build_object('booked', count(*) FILTER (WHERE status = 'booked'), 'people', coalesce(sum(people) FILTER (WHERE status = 'booked'), 0), 'cancelled', count(*) FILTER (WHERE status = 'cancelled'), 'units', count(DISTINCT unit_id) FILTER (WHERE status = 'booked')) FROM r WHERE ${when})`;
  const [row] = await db(
    `WITH r AS MATERIALIZED (SELECT b.* FROM bookings b JOIN units u ON u.id = b.unit_id WHERE b.compound_id = $1 AND b.day BETWEEN $5 AND $4 AND ($6::bigint IS NULL OR u.area_id = $6) AND $2::text IS NOT NULL)
     SELECT ${totals("day >= $3")} AS now, ${totals("day < $3")} AS before,
       (SELECT jsonb_agg(x) FROM (${points(p, "count(q.day) AS n", "(SELECT day FROM r WHERE day >= $3 AND status = 'booked') q")}) x) AS points,
       (SELECT jsonb_agg(x) FROM (SELECT f.id, f.name_en, f.name_ar, count(*) FILTER (WHERE r.status = 'booked') AS n, count(*) FILTER (WHERE r.status = 'cancelled') AS cancelled FROM r JOIN facilities f ON f.id = r.facility_id WHERE r.day >= $3 GROUP BY f.id ORDER BY 4 DESC) x) AS facilities,
       (SELECT jsonb_agg(x) FROM (SELECT extract(dow FROM day)::integer AS dow, extract(hour FROM start_time)::integer AS hour, count(*) AS n FROM r WHERE day >= $3 AND status = 'booked' GROUP BY 1, 2) x) AS heat`, base(p));
  return row;
}

export async function residents(db: Db, p: Period) {
  const [row] = await db(
    `SELECT (SELECT jsonb_agg(x) FROM (SELECT DISTINCT ON (date_trunc('${p.bucket}', day::timestamp)) day, sum(owner_lives + rented) AS occupied, sum(using_app) AS using_app FROM units_daily
               WHERE compound_id = $1 AND day BETWEEN $3 AND $4 AND ($6::bigint IS NULL OR area_id = $6) GROUP BY day ORDER BY date_trunc('${p.bucket}', day::timestamp), day DESC) x) AS points,
       (SELECT jsonb_build_object('units', count(*), 'owner_lives', count(*) FILTER (WHERE status = 'owner_lives'), 'rented', count(*) FILTER (WHERE status = 'rented'), 'empty', count(*) FILTER (WHERE status = 'empty'), 'people', coalesce(sum(people_count), 0))
          FROM units WHERE compound_id = $1 AND removed_at IS NULL AND ($6::bigint IS NULL OR area_id = $6)) AS now,
       (SELECT count(*) FROM residencies d JOIN units u ON u.id = d.unit_id WHERE d.compound_id = $1 AND d.kind = 'tenant' AND d.ended_at IS NULL AND d.contract_ends_on BETWEEN ${local("now()")} AND ${local("now()")} + 30 AND ($6::bigint IS NULL OR u.area_id = $6)) AS ending,
       (SELECT jsonb_agg(x) FROM (SELECT least(people_count, 5) AS people, count(*) AS n FROM units WHERE compound_id = $1 AND removed_at IS NULL AND people_count > 0 AND ($6::bigint IS NULL OR area_id = $6) GROUP BY 1 ORDER BY 1) x) AS sizes,
       (SELECT jsonb_agg(x) FROM (SELECT a.id, a.name, d.units, d.owner_lives, d.rented, d.empty, d.using_app, d.residents FROM units_daily d JOIN areas a ON a.id = d.area_id
          WHERE d.compound_id = $1 AND d.day = (SELECT max(day) FROM units_daily WHERE compound_id = $1) AND ($6::bigint IS NULL OR d.area_id = $6) ORDER BY a.sort_order, a.name) x) AS areas
     WHERE $5::date IS NOT NULL`, base(p));
  return row;
}
