import { tierForScore, type ScoreMetrics, type StoredScoreResult } from '@oswos/shared'
import type pg from 'pg'

export interface ResultService {
  findLatestByUserId(userId: string): Promise<StoredScoreResult | null>
  findLatestByGitHubUsername(username: string): Promise<StoredScoreResult | null>
}

interface ScoreRow {
  scan_id: string
  github_username: string
  score: number
  roast: string
  metrics: ScoreMetrics
  created_at: Date
}

function toStoredScoreResult(row: ScoreRow): StoredScoreResult {
  return {
    scanId: row.scan_id,
    profile: {
      platform: 'github',
      username: row.github_username,
    },
    score: row.score,
    tier: tierForScore(row.score),
    roast: row.roast,
    scoredAt: row.created_at.toISOString(),
    metrics: row.metrics,
  }
}

export function createResultService(pool: pg.Pool): ResultService {
  return {
    async findLatestByUserId(userId) {
      const { rows } = await pool.query<ScoreRow>(
        `SELECT s.scan_id, u."githubUsername" AS github_username, s.score, s.roast, s.metrics, s.created_at
         FROM scan_scores s
         JOIN "user" u ON u.id = s.user_id
         WHERE s.user_id = $1 AND u."githubUsername" IS NOT NULL
         ORDER BY s.created_at DESC
         LIMIT 1`,
        [userId],
      )
      return rows[0] ? toStoredScoreResult(rows[0]) : null
    },

    async findLatestByGitHubUsername(username) {
      const { rows } = await pool.query<ScoreRow>(
        `SELECT s.scan_id, u."githubUsername" AS github_username, s.score, s.roast, s.metrics, s.created_at
         FROM scan_scores s
         JOIN "user" u ON u.id = s.user_id
         WHERE LOWER(u."githubUsername") = LOWER($1)
         ORDER BY s.created_at DESC
         LIMIT 1`,
        [username],
      )
      return rows[0] ? toStoredScoreResult(rows[0]) : null
    },
  }
}
