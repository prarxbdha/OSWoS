import { randomUUID } from 'node:crypto'
import type { ScanJobData } from '@oswos/shared'
import type pg from 'pg'
import { fetchRecentPullRequests, type GitHubPullRequestDetails } from './github.js'
import { scorePullRequests } from './scorer.js'

const scanIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function isScanJobData(value: unknown): value is ScanJobData {
  if (!value || typeof value !== 'object') return false
  const { scanId, userId } = value as Partial<ScanJobData>
  return (
    typeof scanId === 'string' &&
    scanId.length === 36 &&
    scanIdPattern.test(scanId) &&
    typeof userId === 'string' &&
    userId.length > 0
  )
}

export async function markScanJobFailed(pool: pg.Pool, { scanId, userId }: ScanJobData) {
  await pool.query(
    `UPDATE scans SET status = 'failed', finished_at = statement_timestamp(),
       processing_attempt_id = NULL, dispatch_expires_at = NULL
     WHERE id = $1 AND user_id = $2 AND status IN ('pending', 'running')`,
    [scanId, userId],
  )
}

async function savePullRequests(
  pool: pg.Pool,
  { scanId, userId }: ScanJobData,
  attemptId: string,
  pullRequests: GitHubPullRequestDetails[],
): Promise<boolean> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Fence a stale worker from updating a scan already reclaimed after a stall.
    const completion = await client.query(
      `UPDATE scans SET status = 'done', finished_at = statement_timestamp(), processing_attempt_id = NULL
       WHERE id = $1 AND user_id = $2 AND status = 'running' AND processing_attempt_id = $3`,
      [scanId, userId, attemptId],
    )
    if (completion.rowCount) {
      if (pullRequests.length > 0) {
        await client.query(
          `INSERT INTO pull_requests (
             user_id, github_id, repository, number, title, url, state, description, additions,
             deletions, changed_files, created_at, updated_at, closed_at, merged_at, reviews, comments
           )
           SELECT $1, "githubId", repository, number, title, url, state, description, additions,
             deletions, "changedFiles", "createdAt", "updatedAt", "closedAt", "mergedAt", reviews, comments
           FROM jsonb_to_recordset($2::jsonb) AS pr(
             "githubId" text, repository text, number integer, title text, url text, state text,
             description text, additions integer, deletions integer, "changedFiles" integer,
             "createdAt" timestamptz, "updatedAt" timestamptz, "closedAt" timestamptz,
             "mergedAt" timestamptz, reviews jsonb, comments jsonb
           )
           ON CONFLICT (user_id, github_id) DO UPDATE SET
             repository = EXCLUDED.repository, number = EXCLUDED.number, title = EXCLUDED.title,
             url = EXCLUDED.url, state = EXCLUDED.state, description = EXCLUDED.description,
             additions = EXCLUDED.additions, deletions = EXCLUDED.deletions,
             changed_files = EXCLUDED.changed_files, created_at = EXCLUDED.created_at,
             updated_at = EXCLUDED.updated_at, closed_at = EXCLUDED.closed_at,
             merged_at = EXCLUDED.merged_at, reviews = EXCLUDED.reviews, comments = EXCLUDED.comments`,
          [userId, JSON.stringify(pullRequests)],
        )
      }

      const { rows: users } = await client.query<{ githubUsername: string | null }>(
        `SELECT github_username AS "githubUsername" FROM profiles WHERE id = $1`,
        [userId],
      )
      const computed = scorePullRequests(pullRequests, users[0]?.githubUsername)
      await client.query(
        `INSERT INTO scan_scores (scan_id, user_id, score, tier_id, roast, pr_count, metrics)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (scan_id) DO UPDATE SET
           score = EXCLUDED.score, tier_id = EXCLUDED.tier_id, roast = EXCLUDED.roast,
           pr_count = EXCLUDED.pr_count, metrics = EXCLUDED.metrics,
           created_at = statement_timestamp()`,
        [
          scanId,
          userId,
          computed.score,
          computed.tier.id,
          computed.roast,
          computed.metrics.prCount,
          JSON.stringify(computed.metrics),
        ],
      )
    }
    await client.query('COMMIT')
    return completion.rowCount === 1
  } catch {
    await client.query('ROLLBACK').catch(() => {})
    throw new Error('Could not store GitHub pull requests')
  } finally {
    client.release()
  }
}

export function createScanProcessor(
  pool: pg.Pool,
  getToken: (userId: string) => Promise<string>,
  fetchPullRequests: typeof fetchRecentPullRequests = fetchRecentPullRequests,
) {
  return async (
    job: ScanJobData,
    signal?: AbortSignal,
  ): Promise<'done' | 'ignored' | 'awaiting-dispatch'> => {
    const { scanId, userId } = job
    const attemptId = randomUUID()
    const params = [scanId, userId, attemptId]
    const claim = await pool.query(
      `UPDATE scans SET status = 'running', started_at = COALESCE(started_at, statement_timestamp()),
         processing_attempt_id = $3
       WHERE id = $1 AND user_id = $2 AND status IN ('pending', 'running') AND dispatch_expires_at IS NULL`,
      params,
    )
    if (!claim.rowCount) {
      const waiting = await pool.query(
        `SELECT 1 FROM scans WHERE id = $1 AND user_id = $2 AND status = 'pending'
         AND (dispatch_expires_at IS NULL OR dispatch_expires_at > statement_timestamp())`,
        [scanId, userId],
      )
      return waiting.rowCount ? 'awaiting-dispatch' : 'ignored'
    }

    try {
      signal?.throwIfAborted()
      const { rows: profiles } = await pool.query<{ github_username: string | null }>(
        'SELECT github_username FROM profiles WHERE id = $1',
        [userId],
      )
      const login = profiles[0]?.github_username
      if (!login) throw new Error('Profile has no GitHub username')
      const token = await getToken(userId)
      const prs = await fetchPullRequests(token, { signal, login })
      signal?.throwIfAborted()
      return (await savePullRequests(pool, job, attemptId, prs)) ? 'done' : 'ignored'
    } catch {
      // A lost BullMQ lock causes a redelivery. Leave the scan claimable.
      if (signal?.aborted) return 'ignored'

      await pool.query(
        `UPDATE scans SET status = 'failed', finished_at = statement_timestamp(), processing_attempt_id = NULL
         WHERE id = $1 AND user_id = $2 AND status = 'running' AND processing_attempt_id = $3`,
        params,
      )
      throw new Error('GitHub PR ingestion failed')
    }
  }
}
