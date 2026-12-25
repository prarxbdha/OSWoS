CREATE TABLE scan_scores (
  scan_id uuid PRIMARY KEY REFERENCES scans (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  tier_id text NOT NULL,
  roast text NOT NULL,
  pr_count integer NOT NULL CHECK (pr_count >= 0),
  metrics jsonb NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX scan_scores_user_created_at_idx ON scan_scores (user_id, created_at DESC);
