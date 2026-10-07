CREATE TABLE IF NOT EXISTS notification_inbox (
  event_id uuid PRIMARY KEY,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELIVERED','DEAD')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  last_error text,
  dead_lettered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_inbox_pending_idx ON notification_inbox(available_at,created_at) WHERE status='PENDING';
CREATE TABLE IF NOT EXISTS notification_receipts (
  event_id uuid PRIMARY KEY REFERENCES notification_inbox(event_id),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL DEFAULT 'demo' CHECK(provider='demo')
);
