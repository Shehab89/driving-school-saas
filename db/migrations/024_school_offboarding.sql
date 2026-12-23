-- GDPR art. 28(3)(g): at the end of the contract the processor deletes or returns
-- all of the school's personal data. The school owner (or the platform admin, for a
-- closed school) downloads everything; the platform admin then deletes the school.

-- When the school was closed (contract ended). Cleared when it is reopened.
ALTER TABLE schools ADD COLUMN closed_at timestamptz;
UPDATE schools SET closed_at = updated_at WHERE status = 'closed';

-- Proof that a school's data was deleted, kept after the school row is gone.
-- Holds no personal data: only the school's id and web address, who deleted it,
-- when, and how many rows were removed per table.
CREATE TABLE school_deletions (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id      uuid NOT NULL,
  slug           text NOT NULL,
  closed_at      timestamptz,
  deleted_at     timestamptz NOT NULL DEFAULT now(),
  deleted_by     uuid,
  reason         text NOT NULL,
  row_counts     jsonb NOT NULL
);
-- Only the platform role may write it, and only by adding rows.
REVOKE ALL ON school_deletions FROM dsa_app;
REVOKE UPDATE, DELETE ON school_deletions FROM dsa_platform;
