import { tierForScore, type LeaderboardEntry } from '@oswos/shared'
import type pg from 'pg'

interface LeaderboardRow {
  github_username: string
  score: number
  roast: string
}

function toLeaderboardEntry(row: LeaderboardRow, index: number): LeaderboardEntry {
  return {
    profile: { platform: 'github', username: row.github_username },
    score: row.score,
    tier: tierForScore(row.score),
    roast: row.roast,
    rank: index + 1,
  }
}

export async function getLeaderboard(
  pool: pg.Pool,
  { limit }: { limit: number },
): Promise<LeaderboardEntry[]> {
  const { rows } = await pool.query<LeaderboardRow>(
    `SELECT github_username, score, roast
     FROM (
       SELECT DISTINCT ON (s.user_id)
         s.user_id, u."githubUsername" AS github_username, s.score, s.roast
       FROM scan_scores s
       JOIN "user" u ON u.id = s.user_id
       WHERE u."githubUsername" IS NOT NULL
       ORDER BY s.user_id, s.created_at DESC, s.scan_id DESC
     ) AS latest
     ORDER BY score ASC, github_username ASC, user_id ASC
     LIMIT $1`,
    [limit],
  )

  return rows.map(toLeaderboardEntry)
}
