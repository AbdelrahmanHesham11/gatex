-- Facilities, their hours and one-hour bookings.
CREATE TYPE booking_mode AS ENUM ('whole','shared');

CREATE TABLE facilities (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id     bigint NOT NULL REFERENCES compounds,
  name_en         text NOT NULL,
  name_ar         text NOT NULL,
  is_on           boolean NOT NULL DEFAULT true,  -- off = hidden from residents
  mode            booking_mode NOT NULL,          -- whole: one booking takes it (padel). shared: people share it (pool)
  capacity        smallint NOT NULL CHECK (capacity > 0),          -- people per hour
  max_per_booking smallint NOT NULL,              -- so one apartment can't take the whole pool
  max_per_unit_day smallint DEFAULT 2 CHECK (max_per_unit_day > 0), -- bookings per apartment per day; empty = no limit
  book_days_ahead smallint NOT NULL DEFAULT 6 CHECK (book_days_ahead >= 0),  -- the app shows 7 days
  open_weekdays   smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'
                  CHECK (open_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),   -- 0 = Sunday
  start_times     time[] NOT NULL,                -- bookable one-hour starts
  photo_file_id   bigint REFERENCES files,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compound_id, id),
  CHECK (max_per_booking BETWEEN 1 AND capacity)
);
CREATE UNIQUE INDEX facilities_name_uq    ON facilities (compound_id, lower(name_en));
CREATE UNIQUE INDEX facilities_name_ar_uq ON facilities (compound_id, name_ar);

-- One row per facility, day and hour once somebody books or closes it.
-- Places are taken here in one step, so an hour can't be overfilled.
CREATE TABLE facility_slots (
  facility_id bigint NOT NULL REFERENCES facilities ON DELETE CASCADE,
  day         date NOT NULL,
  start_time  time NOT NULL,
  used        smallint NOT NULL DEFAULT 0 CHECK (used >= 0),
  is_closed   boolean NOT NULL DEFAULT false,
  closed_by   bigint REFERENCES staff,
  PRIMARY KEY (facility_id, day, start_time),
  CHECK (NOT is_closed OR used = 0)
);

-- How many bookings each apartment has in a facility for a day, shared by owners and tenant.
CREATE TABLE facility_day_counts (
  unit_id     bigint NOT NULL REFERENCES units,
  facility_id bigint NOT NULL REFERENCES facilities ON DELETE CASCADE,
  day         date NOT NULL,
  used        smallint NOT NULL CHECK (used >= 0),
  PRIMARY KEY (unit_id, facility_id, day)
);

CREATE TYPE booking_status AS ENUM ('booked','cancelled');
CREATE SEQUENCE booking_no_seq START 1001;

CREATE TABLE bookings (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_no         bigint NOT NULL DEFAULT nextval('booking_no_seq') UNIQUE,
  compound_id        bigint NOT NULL,
  facility_id        bigint NOT NULL,
  unit_id            bigint NOT NULL,
  residency_id       bigint NOT NULL,           -- the household; filled by the database
  user_id            bigint NOT NULL REFERENCES users,
  day                date NOT NULL,
  start_time         time NOT NULL,
  people             smallint NOT NULL DEFAULT 1 CHECK (people > 0),
  places             smallint NOT NULL,         -- filled by the database: people, or the whole facility
  status             booking_status NOT NULL DEFAULT 'booked',
  cancelled_at       timestamptz,
  cancelled_by_staff bigint REFERENCES staff,   -- empty = the resident cancelled it
  reason_code        text REFERENCES decision_reasons,
  note               text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, facility_id) REFERENCES facilities (compound_id, id),
  FOREIGN KEY (compound_id, unit_id)     REFERENCES units (compound_id, id),
  FOREIGN KEY (unit_id, residency_id)    REFERENCES residencies (unit_id, id),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CHECK (cancelled_by_staff IS NULL OR reason_code IS NOT NULL),
  FOREIGN KEY (compound_id, cancelled_by_staff) REFERENCES staff (compound_id, id)
);
-- A household books an hour once; to bring more people it changes that booking.
CREATE UNIQUE INDEX bookings_once_uq ON bookings (facility_id, day, start_time, residency_id) WHERE status = 'booked';
CREATE INDEX bookings_home_ix ON bookings (residency_id, day DESC, start_time);   -- resident app
CREATE INDEX bookings_unit_ix ON bookings (unit_id, day DESC, start_time);        -- dashboard
CREATE INDEX bookings_day_ix  ON bookings (compound_id, day, start_time);

-- Everything here locks in one order, so two actions never wait for each other:
-- booking, then hour (facility_slots), then the apartment's count (facility_day_counts).
CREATE FUNCTION take_places() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f facilities; v_count boolean := true; v_now timestamp;
BEGIN
  SELECT now() AT TIME ZONE timezone INTO v_now FROM compounds WHERE id = NEW.compound_id;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'cancelled' THEN RAISE EXCEPTION 'booking_is_cancelled' USING ERRCODE = 'P0001'; END IF;
    IF OLD.day + OLD.start_time < v_now + interval '2 hours' AND NEW.reason_code IS NULL THEN   -- management gives a reason
      RAISE EXCEPTION 'too_late_to_change' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.status = 'booked' THEN
      INSERT INTO facility_slots (facility_id, day, start_time) VALUES (NEW.facility_id, NEW.day, NEW.start_time)
      ON CONFLICT DO NOTHING;
    END IF;
    PERFORM 1 FROM facility_slots WHERE (facility_id, day, start_time) IN
      ((OLD.facility_id, OLD.day, OLD.start_time), (NEW.facility_id, NEW.day, NEW.start_time))
      ORDER BY facility_id, day, start_time FOR UPDATE;            -- same order for everyone: no deadlock
    UPDATE facility_slots SET used = used - OLD.places
     WHERE facility_id = OLD.facility_id AND day = OLD.day AND start_time = OLD.start_time;
    v_count := NEW.status = 'cancelled' OR (NEW.facility_id, NEW.day) <> (OLD.facility_id, OLD.day);
    IF v_count THEN                                -- give the booking back, unless its hour has started
      PERFORM 1 FROM facility_day_counts WHERE unit_id = OLD.unit_id AND (facility_id, day) IN
        ((OLD.facility_id, OLD.day), (NEW.facility_id, NEW.day)) ORDER BY facility_id, day FOR UPDATE;
      UPDATE facility_day_counts SET used = used - 1
       WHERE unit_id = OLD.unit_id AND facility_id = OLD.facility_id AND day = OLD.day
         AND OLD.day + OLD.start_time > v_now;
    END IF;
    IF NEW.status = 'cancelled' THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO f FROM facilities WHERE id = NEW.facility_id;
  IF NOT f.is_on OR NOT (extract(dow FROM NEW.day)::smallint = ANY (f.open_weekdays))
     OR NOT (NEW.start_time = ANY (f.start_times)) THEN
    RAISE EXCEPTION 'slot_is_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.day + NEW.start_time <= v_now OR NEW.day > v_now::date + f.book_days_ahead THEN
    RAISE EXCEPTION 'day_not_allowed' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.people > f.max_per_booking THEN
    RAISE EXCEPTION 'too_many_people' USING ERRCODE = 'P0001', DETAIL = 'max=' || f.max_per_booking;
  END IF;
  NEW.places := CASE f.mode WHEN 'whole' THEN f.capacity ELSE NEW.people END;
  INSERT INTO facility_slots AS s (facility_id, day, start_time, used)
  VALUES (NEW.facility_id, NEW.day, NEW.start_time, NEW.places)
  ON CONFLICT (facility_id, day, start_time) DO UPDATE SET used = s.used + NEW.places
    WHERE NOT s.is_closed AND s.used + NEW.places <= f.capacity;
  IF NOT FOUND THEN
    IF (SELECT is_closed FROM facility_slots WHERE facility_id = NEW.facility_id AND day = NEW.day
         AND start_time = NEW.start_time) THEN RAISE EXCEPTION 'slot_is_closed' USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'not_enough_places' USING ERRCODE = 'P0001';
  END IF;
  IF v_count THEN
    INSERT INTO facility_day_counts AS c (unit_id, facility_id, day, used)
    VALUES (NEW.unit_id, NEW.facility_id, NEW.day, 1)
    ON CONFLICT (unit_id, facility_id, day) DO UPDATE SET used = c.used + 1
      WHERE f.max_per_unit_day IS NULL OR c.used < f.max_per_unit_day;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'daily_booking_limit' USING ERRCODE = 'P0001', DETAIL = 'limit=' || f.max_per_unit_day;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bookings_access BEFORE INSERT ON bookings
  FOR EACH ROW EXECUTE FUNCTION set_residency();
CREATE TRIGGER bookings_places BEFORE INSERT OR UPDATE OF facility_id, day, start_time, people, status ON bookings
  FOR EACH ROW EXECUTE FUNCTION take_places();

-- Closes one hour and cancels whoever booked it, in one step.
CREATE FUNCTION close_slot(p_facility bigint, p_day date, p_time time, p_staff bigint, p_reason text)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v_count integer;
BEGIN
  PERFORM 1 FROM bookings WHERE facility_id = p_facility AND day = p_day AND start_time = p_time AND status = 'booked'
    ORDER BY id FOR UPDATE;
  INSERT INTO facility_slots (facility_id, day, start_time) VALUES (p_facility, p_day, p_time) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM facility_slots WHERE facility_id = p_facility AND day = p_day AND start_time = p_time FOR UPDATE;
  PERFORM 1 FROM facility_day_counts WHERE facility_id = p_facility AND day = p_day AND unit_id IN     -- same order: no deadlock
    (SELECT unit_id FROM bookings WHERE facility_id = p_facility AND day = p_day AND start_time = p_time AND status = 'booked')
    ORDER BY unit_id FOR UPDATE;
  UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by_staff = p_staff, reason_code = p_reason
   WHERE facility_id = p_facility AND day = p_day AND start_time = p_time AND status = 'booked';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE facility_slots SET is_closed = true, closed_by = p_staff
   WHERE facility_id = p_facility AND day = p_day AND start_time = p_time;
  RETURN v_count;
END $$;
