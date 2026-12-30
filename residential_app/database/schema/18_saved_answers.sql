-- When an answer gets lost on bad signal, the app or the website sends the same request again with the same key.
-- The first answer is kept here for a day and given back, so nothing is paid, made or asked for twice.
CREATE TABLE saved_answers (
  who        text NOT NULL CHECK (who IN ('user','staff')),
  person     bigint NOT NULL,
  key        uuid NOT NULL,
  request    bytea NOT NULL,          -- a hash of what was asked: a key can't be used for something else
  status     smallint,                -- filled in the same step as the work itself
  body       jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (who, person, key)      -- of one person: somebody else's key means nothing
);
CREATE INDEX saved_answers_old_ix ON saved_answers (created_at);
ALTER TABLE saved_answers ENABLE ROW LEVEL SECURITY;              -- no rules: only the functions below touch it

CREATE FUNCTION caller(OUT who text, OUT person bigint) LANGUAGE plpgsql STABLE AS $$
BEGIN
  person := actor('user'); who := 'user';
  IF person IS NULL THEN person := actor('staff'); who := 'staff'; END IF;
  IF person IS NULL THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001'; END IF;
END $$;

-- The earlier answer, or no row when this is new.
CREATE FUNCTION earlier_answer(p_key uuid, p_request bytea) RETURNS TABLE (status smallint, body jsonb) LANGUAGE plpgsql STABLE AS $$
#variable_conflict use_column
DECLARE a saved_answers;
BEGIN
  SELECT s.* INTO a FROM saved_answers s, caller() c WHERE s.who = c.who AND s.person = c.person AND s.key = p_key;
  IF NOT FOUND THEN RETURN; END IF;
  IF a.request <> p_request THEN RAISE EXCEPTION 'key_used_before' USING ERRCODE = 'P0001'; END IF;
  RETURN QUERY SELECT a.status, a.body;
END $$;

-- True = do the work now, in this same transaction. The same request at the same moment waits here until the first one is
-- saved, and then gets false. If the first one failed, nothing stays and this one does the work.
CREATE FUNCTION claim_answer(p_key uuid, p_request bytea) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO saved_answers (who, person, key, request) SELECT c.who, c.person, p_key, p_request FROM caller() c ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $$;

CREATE FUNCTION save_answer(p_key uuid, p_status smallint, p_body jsonb) RETURNS void LANGUAGE sql AS $$
  UPDATE saved_answers s SET status = p_status, body = p_body FROM caller() c WHERE s.who = c.who AND s.person = c.person AND s.key = p_key;
$$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT oid FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('caller','earlier_answer','claim_answer','save_answer') LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public, pg_temp', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP; END $$;
GRANT EXECUTE ON FUNCTION earlier_answer, claim_answer, save_answer TO gatex_app, gatex_dash;
