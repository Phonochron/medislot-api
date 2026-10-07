-- Audit and notification intent commit together, including transaction retries.
-- SECURITY INVOKER preserves the runtime role's explicit table permissions.
CREATE TABLE notification_outbox (
  event_id uuid PRIMARY KEY REFERENCES appointment_audits(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PUBLISHED','DEAD')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  published_at timestamptz,
  dead_lettered_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_outbox_pending_idx ON notification_outbox(available_at, created_at) WHERE status='PENDING';

CREATE FUNCTION enqueue_appointment_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO notification_outbox(event_id, payload)
  SELECT NEW.id, jsonb_build_object(
    'eventId', NEW.id,
    'eventType', 'appointment.' || lower(NEW.action::text),
    'appointmentId', NEW.appointment_id,
    'occurredAt', NEW.created_at,
    'schemaVersion', 1,
    'payload', jsonb_build_object('status', a.status, 'startTime', a.start_time, 'endTime', a.end_time)
  ) FROM appointments a WHERE a.id=NEW.appointment_id;
  RETURN NEW;
END $$;
CREATE TRIGGER appointment_notification_outbox AFTER INSERT ON appointment_audits
FOR EACH ROW EXECUTE FUNCTION enqueue_appointment_notification();
