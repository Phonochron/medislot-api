BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE schedules ADD CONSTRAINT schedules_positive_interval CHECK (start_time < end_time);
ALTER TABLE appointments ADD CONSTRAINT appointments_positive_interval CHECK (start_time < end_time);
ALTER TABLE patients ADD CONSTRAINT patients_birth_date_not_future CHECK (birth_date <= CURRENT_DATE);
ALTER TABLE appointment_audits ADD CONSTRAINT audits_cancellation_reason_required
  CHECK (action <> 'CANCELLED' OR length(trim(cancellation_reason)) > 0 AND cancellation_reason IS NOT NULL);

ALTER TABLE schedules ADD CONSTRAINT schedules_doctor_no_overlap
  EXCLUDE USING gist (doctor_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&);
CREATE UNIQUE INDEX appointments_one_active_per_schedule ON appointments(schedule_id) WHERE status = 'CONFIRMED';
ALTER TABLE appointments ADD CONSTRAINT appointments_patient_no_overlap
  EXCLUDE USING gist (patient_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&)
  WHERE (status = 'CONFIRMED');

CREATE FUNCTION normalize_user_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.email := lower(trim(NEW.email));
  RETURN NEW;
END;
$$;
CREATE TRIGGER users_normalize_email BEFORE INSERT OR UPDATE OF email ON users
  FOR EACH ROW EXECUTE FUNCTION normalize_user_email();

-- Lock both old and new slots in stable order. Volatile trigger queries take fresh
-- READ COMMITTED snapshots after a concurrent slot writer releases its row lock.
CREATE FUNCTION synchronize_appointment_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE slot schedules%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM id FROM schedules WHERE id = NEW.schedule_id FOR UPDATE;
  ELSE
    PERFORM id FROM schedules WHERE id IN (OLD.schedule_id, NEW.schedule_id) ORDER BY id FOR UPDATE;
    IF NEW.schedule_id = OLD.schedule_id AND
       (NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time) THEN
      RAISE EXCEPTION 'Appointment snapshot is immutable' USING ERRCODE = '23514', CONSTRAINT = 'appointments_snapshot_immutable';
    END IF;
  END IF;
  SELECT * INTO slot FROM schedules WHERE id = NEW.schedule_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Schedule not found' USING ERRCODE = '23503', CONSTRAINT = 'appointments_schedule_id_fkey';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.schedule_id IS DISTINCT FROM OLD.schedule_id THEN
    -- A row-version write protects against stale REPEATABLE READ snapshots.
    UPDATE schedules SET updated_at = clock_timestamp()
      WHERE id = NEW.schedule_id OR (TG_OP = 'UPDATE' AND id = OLD.schedule_id);
    NEW.start_time := slot.start_time;
    NEW.end_time := slot.end_time;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER appointments_snapshot BEFORE INSERT OR UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION synchronize_appointment_snapshot();

CREATE FUNCTION guard_schedule_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE active boolean; history boolean; changes_time boolean;
BEGIN
  SELECT EXISTS(SELECT 1 FROM appointments WHERE schedule_id = OLD.id AND status = 'CONFIRMED') INTO active;
  IF TG_OP = 'DELETE' THEN
    changes_time := true;
  ELSE
    changes_time := NEW.doctor_id IS DISTINCT FROM OLD.doctor_id OR NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time;
  END IF;
  IF active AND (TG_OP = 'DELETE' OR changes_time OR NEW.status = 'UNAVAILABLE') THEN
    RAISE EXCEPTION 'Schedule has active appointment' USING ERRCODE = '23514', CONSTRAINT = 'schedules_has_active_appointment';
  END IF;
  IF changes_time THEN
    SELECT EXISTS(SELECT 1 FROM appointments WHERE schedule_id = OLD.id)
      OR EXISTS(SELECT 1 FROM appointment_audits WHERE old_schedule_id = OLD.id OR new_schedule_id = OLD.id) INTO history;
    IF history THEN
      RAISE EXCEPTION 'Schedule has appointment history' USING ERRCODE = '23514', CONSTRAINT = 'schedules_has_history';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER schedules_history_guard BEFORE UPDATE OR DELETE ON schedules
  FOR EACH ROW EXECUTE FUNCTION guard_schedule_history();

CREATE FUNCTION lock_audit_schedules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM schedules WHERE id IN (NEW.old_schedule_id, NEW.new_schedule_id) ORDER BY id FOR UPDATE;
  UPDATE schedules SET updated_at = clock_timestamp() WHERE id IN (NEW.old_schedule_id, NEW.new_schedule_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER audits_lock_schedules BEFORE INSERT ON appointment_audits
  FOR EACH ROW EXECUTE FUNCTION lock_audit_schedules();

CREATE FUNCTION forbid_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit records are append only' USING ERRCODE = '23514', CONSTRAINT = 'audits_append_only';
END;
$$;
CREATE TRIGGER audits_append_only BEFORE UPDATE OR DELETE ON appointment_audits
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();

CREATE FUNCTION guard_profile_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account_role user_role;
BEGIN
  SELECT role INTO account_role FROM users WHERE id = NEW.user_id FOR UPDATE;
  IF account_role IS DISTINCT FROM TG_ARGV[0]::user_role THEN
    RAISE EXCEPTION 'Profile role mismatch' USING ERRCODE = '23514', CONSTRAINT = 'profiles_role_match';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER doctors_role_guard BEFORE INSERT OR UPDATE OF user_id ON doctors FOR EACH ROW EXECUTE FUNCTION guard_profile_role('DOCTOR');
CREATE TRIGGER patients_role_guard BEFORE INSERT OR UPDATE OF user_id ON patients FOR EACH ROW EXECUTE FUNCTION guard_profile_role('PATIENT');
CREATE FUNCTION guard_account_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.role <> 'DOCTOR' AND EXISTS(SELECT 1 FROM doctors WHERE user_id = OLD.id)) OR
     (NEW.role <> 'PATIENT' AND EXISTS(SELECT 1 FROM patients WHERE user_id = OLD.id)) THEN
    RAISE EXCEPTION 'Profile role mismatch' USING ERRCODE = '23514', CONSTRAINT = 'profiles_role_match';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER users_role_guard BEFORE UPDATE OF role ON users FOR EACH ROW EXECUTE FUNCTION guard_account_role();

COMMIT;
