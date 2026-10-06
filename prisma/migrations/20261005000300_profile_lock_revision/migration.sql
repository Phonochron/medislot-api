BEGIN;
-- A row-version write protects profile/role invariants under REPEATABLE READ.
CREATE OR REPLACE FUNCTION guard_profile_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account_role user_role;
BEGIN
  SELECT role INTO account_role FROM users WHERE id = NEW.user_id FOR UPDATE;
  IF account_role IS DISTINCT FROM TG_ARGV[0]::user_role THEN
    RAISE EXCEPTION 'Profile role mismatch' USING ERRCODE = '23514', CONSTRAINT = 'profiles_role_match';
  END IF;
  UPDATE users SET updated_at = clock_timestamp() WHERE id = NEW.user_id;
  RETURN NEW;
END;
$$;
COMMIT;
