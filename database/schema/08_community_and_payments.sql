CREATE TYPE post_kind   AS ENUM ('announcement','event','mall_news','neighbour');
CREATE TYPE post_status AS ENUM ('draft','scheduled','waiting','published','rejected','hidden');

CREATE TABLE posts (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id       bigint NOT NULL REFERENCES compounds,
  kind              post_kind NOT NULL,
  status            post_status NOT NULL,
  title_en          text,
  title_ar          text,
  body_en           text,
  body_ar           text,
  photo_file_id     bigint REFERENCES files,
  tag_en            text,                      -- 'Amenities'
  tag_ar            text,
  details           jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(details) = 'array'),  -- [{"label_en":"Hours","label_ar":"…","value_en":"…","value_ar":"…"}]
  action_label_en   text,
  action_label_ar   text,
  action_url        text,
  area_id           bigint,                    -- empty = everyone
  event_at          timestamptz,
  send_notification boolean NOT NULL DEFAULT false,
  author_staff_id   bigint REFERENCES staff,
  author_user_id    bigint REFERENCES users,
  publish_at        timestamptz,               -- scheduled for
  published_at      timestamptz,
  reason_code       text REFERENCES decision_reasons,
  note              text,
  decided_by        bigint REFERENCES staff,
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, area_id) REFERENCES areas (compound_id, id),
  CHECK (num_nonnulls(author_staff_id, author_user_id) = 1),
  -- Management writes both languages; a draft may be unfinished. A neighbour writes one,
  -- and management can add the other when approving.
  CHECK ((title_en IS NULL) = (body_en IS NULL) AND (title_ar IS NULL) = (body_ar IS NULL) OR status = 'draft'),
  CHECK (coalesce(title_en, title_ar) IS NOT NULL),
  CHECK (action_url ~ '^https://[^[:space:]]+$'),           -- never javascript: or data:
  CHECK (kind <> 'neighbour' OR (action_url IS NULL AND action_label_en IS NULL AND action_label_ar IS NULL)),
  CHECK (status = 'draft' OR kind = 'neighbour' OR
         (title_en IS NOT NULL AND title_ar IS NOT NULL
          AND (tag_en IS NULL) = (tag_ar IS NULL) AND (action_label_en IS NULL) = (action_label_ar IS NULL))),
  CHECK ((kind = 'neighbour') = (author_user_id IS NOT NULL)),
  CHECK (kind <> 'event' OR event_at IS NOT NULL),
  CHECK (status <> 'scheduled' OR publish_at IS NOT NULL),
  CHECK (status <> 'published' OR published_at IS NOT NULL),
  CHECK (status <> 'rejected' OR reason_code IS NOT NULL),
  FOREIGN KEY (compound_id, author_staff_id) REFERENCES staff (compound_id, id),
  FOREIGN KEY (compound_id, decided_by) REFERENCES staff (compound_id, id)
);
CREATE INDEX posts_feed_ix      ON posts (compound_id, published_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX posts_manage_ix    ON posts (compound_id, status, created_at DESC);
CREATE INDEX posts_scheduled_ix ON posts (publish_at) WHERE status = 'scheduled';
CREATE INDEX posts_author_ix    ON posts (author_user_id, created_at DESC) WHERE author_user_id IS NOT NULL;

CREATE TABLE post_reads (                      -- "Got it"
  post_id bigint NOT NULL REFERENCES posts ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE service_fees (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id bigint NOT NULL,
  unit_id     bigint NOT NULL,
  residency_id bigint,                         -- the owners' household, also during a rental; filled by the database
  month       date NOT NULL CHECK (extract(day FROM month) = 1),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  due_on      date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compound_id, id),
  UNIQUE (unit_id, month),                     -- one fee per unit per month
  FOREIGN KEY (compound_id, unit_id) REFERENCES units (compound_id, id),
  FOREIGN KEY (unit_id, residency_id) REFERENCES residencies (unit_id, id)
);
CREATE INDEX service_fees_home_ix  ON service_fees (residency_id, month DESC);
CREATE INDEX service_fees_month_ix ON service_fees (compound_id, month);

-- Fees always belong to the owners. Empty only while no owner has an account.
CREATE FUNCTION bill_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM units WHERE id = NEW.unit_id FOR SHARE;       -- wait for a sale happening at the same moment
  NEW.residency_id := (SELECT id FROM residencies WHERE unit_id = NEW.unit_id AND kind = 'owner' AND ended_at IS NULL);
  RETURN NEW;
END $$;
CREATE TRIGGER service_fees_owner BEFORE INSERT ON service_fees
  FOR EACH ROW EXECUTE FUNCTION bill_owner();

-- A fee can have many payments. What is left to pay is worked out, never stored.
CREATE TYPE payment_status AS ENUM ('pending','succeeded','failed','refunded');
CREATE SEQUENCE receipt_no_seq START 1001;
CREATE TABLE payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compound_id     bigint NOT NULL,
  service_fee_id  bigint NOT NULL,
  amount          numeric(12,2) NOT NULL CHECK (amount > 0),
  refunded_amount numeric(12,2) NOT NULL DEFAULT 0,
  method          text NOT NULL CHECK (method IN ('office','in_app')),
  status          payment_status NOT NULL,
  receipt_no      bigint UNIQUE,                -- filled by the database when it succeeds
  provider_ref    text UNIQUE,                  -- the payment company's id: the same message twice counts once
  recorded_by     bigint REFERENCES staff,
  paid_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_id, service_fee_id) REFERENCES service_fees (compound_id, id),
  CHECK (method <> 'office' OR recorded_by IS NOT NULL),
  CHECK (refunded_amount BETWEEN 0 AND amount),
  CHECK ((status = 'refunded') = (refunded_amount = amount)),
  CHECK (status IN ('succeeded','refunded') OR refunded_amount = 0),
  CHECK ((status IN ('succeeded','refunded')) = (paid_at IS NOT NULL)),
  FOREIGN KEY (compound_id, recorded_by) REFERENCES staff (compound_id, id)
);
CREATE INDEX payments_fee_ix     ON payments (service_fee_id);
CREATE INDEX payments_pending_ix ON payments (created_at) WHERE status = 'pending';

CREATE FUNCTION check_payment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_fee numeric; v_taken numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT amount INTO v_fee FROM service_fees WHERE id = NEW.service_fee_id FOR NO KEY UPDATE;  -- one at a time per fee
    SELECT coalesce(sum(amount - refunded_amount), 0) INTO v_taken FROM payments
     WHERE service_fee_id = NEW.service_fee_id AND status IN ('pending','succeeded');
    IF NEW.status <> 'failed' AND v_taken + NEW.amount > v_fee THEN
      RAISE EXCEPTION 'more_than_remaining' USING ERRCODE = 'P0001', DETAIL = 'remaining=' || v_fee - v_taken;
    END IF;
  ELSIF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN   -- failed to succeeded: the bank answered late
     (('pending','succeeded'), ('pending','failed'), ('failed','succeeded'), ('succeeded','refunded')) THEN
    RAISE EXCEPTION 'payment_step_not_allowed' USING ERRCODE = 'P0001';
  ELSIF NEW.amount <> OLD.amount OR NEW.service_fee_id <> OLD.service_fee_id
     OR NEW.refunded_amount < OLD.refunded_amount THEN
    RAISE EXCEPTION 'payment_is_fixed' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'succeeded' AND NEW.receipt_no IS NULL THEN NEW.receipt_no := nextval('receipt_no_seq'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_check BEFORE INSERT OR UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION check_payment();

-- What every screen reads. Only money that arrived, minus refunds, counts.
CREATE VIEW fee_balances AS
SELECT f.*, p.paid, f.amount - p.paid AS remaining,
       CASE WHEN p.paid = 0 THEN 'unpaid' WHEN p.paid < f.amount THEN 'part_paid'
            WHEN p.paid = f.amount THEN 'paid' ELSE 'overpaid' END AS state
FROM service_fees f CROSS JOIN LATERAL (
  SELECT coalesce(sum(amount - refunded_amount) FILTER (WHERE status IN ('succeeded','refunded')), 0) AS paid
  FROM payments WHERE service_fee_id = f.id) p;

-- Bills every apartment whose type has a monthly fee. Safe to run again: one fee per unit per month.
CREATE FUNCTION create_monthly_fees(p_compound bigint, p_month date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO service_fees (compound_id, unit_id, month, amount, due_on)
  SELECT u.compound_id, u.id, p_month, t.monthly_fee, p_month + c.fee_due_day - 1
    FROM units u JOIN unit_types t ON t.id = u.unit_type_id JOIN compounds c ON c.id = u.compound_id
   WHERE u.compound_id = p_compound AND u.removed_at IS NULL AND t.monthly_fee IS NOT NULL
   ORDER BY u.id
  ON CONFLICT (unit_id, month) DO NOTHING;
$$;
