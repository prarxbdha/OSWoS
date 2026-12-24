CREATE TABLE scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'done', 'failed')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  started_at timestamptz,
  finished_at timestamptz,
  dispatch_expires_at timestamptz DEFAULT (statement_timestamp() + interval '1 minute')
);

CREATE UNIQUE INDEX scans_one_active_per_user
  ON scans (user_id) WHERE status IN ('pending', 'running');

CREATE INDEX scans_user_created_at_idx ON scans (user_id, created_at DESC);
