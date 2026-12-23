-- Phone push notifications (lesson reminders) for the Android and iPhone apps.
-- One row per signed-in app on a phone. The token is the address Firebase (Android)
-- or Apple (iPhone) gives that app; it is not secret but is personal data (a device
-- identifier), so it is deleted with the user and when the push service rejects it.
CREATE TABLE push_devices (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL,
  platform      text NOT NULL CHECK (platform IN ('android','ios')),
  -- Android package / iPhone bundle id, e.g. com.drivolt.student (APNs needs it as "topic").
  app_id        text NOT NULL CHECK (app_id ~ '^[A-Za-z0-9._-]{3,100}$'),
  token         text NOT NULL CHECK (length(token) BETWEEN 10 AND 4096),
  -- iPhone only: test builds use Apple's sandbox push service.
  apns_env      text CHECK (apns_env IN ('sandbox','production')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, token),
  FOREIGN KEY (school_id, user_id) REFERENCES users(school_id, id) ON DELETE CASCADE
);
CREATE INDEX push_devices_user ON push_devices(user_id);
ALTER TABLE push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON push_devices USING (school_id = app_current_school_id()) WITH CHECK (school_id = app_current_school_id());

-- Push messages go through the same outbox as e-mails: to_address holds the user id.
ALTER TABLE notifications DROP CONSTRAINT notifications_channel_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_channel_check CHECK (channel IN ('email','whatsapp','sms','push'));
