CREATE TABLE pull_requests (
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  github_id text NOT NULL,
  repository text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  title text NOT NULL,
  url text NOT NULL,
  state text NOT NULL CHECK (state IN ('OPEN', 'CLOSED', 'MERGED')),
  description text,
  additions integer NOT NULL CHECK (additions >= 0),
  deletions integer NOT NULL CHECK (deletions >= 0),
  changed_files integer NOT NULL CHECK (changed_files >= 0),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  closed_at timestamptz,
  merged_at timestamptz,
  reviews jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(reviews) = 'array'),
  comments jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(comments) = 'array'),
  PRIMARY KEY (user_id, github_id)
);

CREATE INDEX pull_requests_user_created_at_idx ON pull_requests (user_id, created_at DESC);
