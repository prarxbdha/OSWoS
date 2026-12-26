-- Scans are requested by GitHub username instead of by a signed-in account.
-- A profile is the scanned GitHub user; scans.user_id, pull_requests.user_id and
-- scan_scores.user_id now point at profiles.id.
CREATE TABLE profiles (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  github_username text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE UNIQUE INDEX profiles_github_username_key ON profiles (LOWER(github_username));

-- Existing accounts keep their id as the profile id, so their scans, pull requests
-- and scores stay attached. Accounts without a usable handle stay off the wall.
INSERT INTO profiles (id, github_username)
SELECT id, CASE WHEN handle_rank = 1 THEN "githubUsername" END
FROM (
  SELECT id, "githubUsername",
    row_number() OVER (PARTITION BY LOWER("githubUsername") ORDER BY "updatedAt" DESC, id) AS handle_rank
  FROM "user"
) AS accounts;

ALTER TABLE scans
  DROP CONSTRAINT scans_user_id_fkey,
  ADD CONSTRAINT scans_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles (id) ON DELETE CASCADE;

ALTER TABLE pull_requests
  DROP CONSTRAINT pull_requests_user_id_fkey,
  ADD CONSTRAINT pull_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles (id) ON DELETE CASCADE;

ALTER TABLE scan_scores
  DROP CONSTRAINT scan_scores_user_id_fkey,
  ADD CONSTRAINT scan_scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles (id) ON DELETE CASCADE;
