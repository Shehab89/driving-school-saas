-- Platform owner console: platform-wide settings, internal notes per school,
-- a heartbeat for the background jobs, and two-factor sign-in (TOTP).

-- ---------------------------------------------------------------------------
-- Platform-wide settings: exactly one row (id = 1).
-- ---------------------------------------------------------------------------
CREATE TABLE platform_settings (
  id                    smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- A notice shown at the top of every school's portal (planned maintenance, news).
  notice_text           text CHECK (length(notice_text) <= 500),
  notice_tone           text NOT NULL DEFAULT 'info' CHECK (notice_tone IN ('info','warning')),
  notice_until          timestamptz,
  -- New schools created from the console start with this plan and trial length.
  default_plan_code     text NOT NULL DEFAULT 'starter',
  default_trial_days    integer NOT NULL DEFAULT 30 CHECK (default_trial_days BETWEEN 0 AND 365),
  -- Two-factor sign-in rules.
  require_mfa_platform  boolean NOT NULL DEFAULT true,
  require_mfa_owners    boolean NOT NULL DEFAULT false,
  -- Where schools are told to write for help (shown in the console and e-mails later).
  support_email         citext,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  updated_by            uuid REFERENCES users(id) ON DELETE SET NULL
);
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
-- Schools may read the notice (the portal shows it), only the platform changes it.
REVOKE INSERT, UPDATE, DELETE ON platform_settings FROM dsa_app;

-- ---------------------------------------------------------------------------
-- Internal notes about a school (calls, agreements, payment promises).
-- Never shown to the school; platform role only.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_school_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  author_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  body        text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  pinned      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_school_notes_school ON platform_school_notes(school_id, created_at DESC);
REVOKE ALL ON platform_school_notes FROM dsa_app;

-- ---------------------------------------------------------------------------
-- Heartbeat of the background jobs, for the health page.
-- ---------------------------------------------------------------------------
CREATE TABLE job_heartbeats (
  name         text PRIMARY KEY,
  last_run_at  timestamptz NOT NULL,
  last_ok_at   timestamptz,
  last_error   text,
  last_ms      integer,
  runs         bigint NOT NULL DEFAULT 0,
  failures     bigint NOT NULL DEFAULT 0
);
REVOKE ALL ON job_heartbeats FROM dsa_app;

-- ---------------------------------------------------------------------------
-- Two-factor sign-in (authenticator app, RFC 6238 TOTP).
-- The secret is encrypted with ENCRYPTION_KEY (AES-256-GCM). Recovery codes
-- are stored as SHA-256 hashes and each works once.
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN mfa_secret_enc   text;
ALTER TABLE users ADD COLUMN mfa_enabled_at   timestamptz;
ALTER TABLE users ADD COLUMN mfa_last_step    bigint;          -- last accepted 30-second step, so a code works once
ALTER TABLE users ADD COLUMN mfa_recovery     text[] NOT NULL DEFAULT '{}';

-- A pause on a school is explained once, so the next admin knows why.
ALTER TABLE schools ADD COLUMN status_reason text CHECK (length(status_reason) <= 300);
