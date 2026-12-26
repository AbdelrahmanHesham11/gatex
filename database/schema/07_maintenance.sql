CREATE TYPE job_status AS ENUM ('received','in_progress','closed');
CREATE SEQUENCE job_no_seq START 1001;

CREATE TABLE maintenance_requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_no    bigint NOT NULL DEFAULT nextval('job_no_seq') UNIQUE,   -- R-1001
  compound_id   bigint NOT NULL,
  unit_id       bigint NOT NULL,
  residency_id  bigint NOT NULL,              -- the household; filled by the database
  user_id       bigint NOT NULL REFERENCES users,
  category      service_category NOT NULL,
  title         text,
  description   text NOT NULL CHECK (length(btrim(description)) >= 5 AND length(description) <= 300),
  status        job_status NOT NULL DEFAULT 'received',
  technician_id bigint,
  assigned_at   timestamptz,
  closed_at     timestamptz,
  rating        smallint CHECK (rating BETWEEN 1 AND 5),
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, unit_id)       REFERENCES units (compound_id, id),
  FOREIGN KEY (unit_id, residency_id)      REFERENCES residencies (unit_id, id),
  FOREIGN KEY (compound_id, technician_id) REFERENCES staff (compound_id, id),
  CHECK (status = 'received' OR technician_id IS NOT NULL),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CHECK (rating IS NULL OR status = 'closed')
);
CREATE INDEX maintenance_home_ix  ON maintenance_requests (residency_id, created_at DESC);
CREATE INDEX maintenance_unit_ix  ON maintenance_requests (unit_id, created_at DESC);
CREATE INDEX maintenance_list_ix  ON maintenance_requests (compound_id, created_at DESC);
CREATE INDEX maintenance_open_ix  ON maintenance_requests (compound_id, created_at) WHERE status <> 'closed';
CREATE INDEX maintenance_tech_ix  ON maintenance_requests (technician_id, created_at) WHERE status <> 'closed';
CREATE INDEX maintenance_closed_ix ON maintenance_requests (compound_id, closed_at) WHERE status = 'closed';

CREATE TABLE maintenance_photos (
  request_id bigint NOT NULL REFERENCES maintenance_requests ON DELETE CASCADE,
  position   smallint NOT NULL CHECK (position BETWEEN 1 AND 3),        -- at most 3 photos
  file_id    bigint NOT NULL REFERENCES files,
  PRIMARY KEY (request_id, position)
);

CREATE TABLE maintenance_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES maintenance_requests ON DELETE CASCADE,
  event      text NOT NULL CHECK (event IN ('sent','assigned','called','in_progress','closed','rated')),
  staff_id   bigint REFERENCES staff,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_events_ix ON maintenance_events (request_id, created_at);

CREATE FUNCTION check_maintenance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'closed' AND NEW.status <> 'closed' THEN
    RAISE EXCEPTION 'request_is_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.technician_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM staff WHERE id = NEW.technician_id AND kind = 'technician') THEN
    RAISE EXCEPTION 'not_a_technician' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER maintenance_access BEFORE INSERT ON maintenance_requests
  FOR EACH ROW EXECUTE FUNCTION set_residency();
CREATE TRIGGER maintenance_check BEFORE INSERT OR UPDATE OF status, technician_id ON maintenance_requests
  FOR EACH ROW EXECUTE FUNCTION check_maintenance();
