import type { Scan, ScanJobData, ScanStatus } from '@oswos/shared'
import type pg from 'pg'

type Limit = { kind: 'active' } | { kind: 'daily_limit' }
type Reservation = { kind: 'reserved'; scan: Scan } | Limit
type StartResult = { kind: 'queued'; scan: Scan } | { kind: 'queue_unavailable'; scan: Scan | null } | Limit

export interface ScanService {
  /** Queues a scan of a GitHub username, creating its profile on first sight. */
  start(githubUsername: string): Promise<StartResult>
  find(scanId: string): Promise<Scan | null>
}

interface ScanRow {
  id: string
  status: ScanStatus
  created_at: Date
  started_at: Date | null
  finished_at: Date | null
}

function toScan(row: ScanRow): Scan {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    startedAt: row.started_at?.toISOString() ?? null,
    finishedAt: row.finished_at?.toISOString() ?? null,
  }
}

async function reserve(pool: pg.Pool, userId: string, dailyLimit: number): Promise<Reservation> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Serialize quota checks for this profile across API processes.
    await client.query('SELECT id FROM profiles WHERE id = $1 FOR NO KEY UPDATE', [userId])
    await client.query(
      `UPDATE scans
       SET status = 'failed', finished_at = dispatch_expires_at, dispatch_expires_at = NULL
       WHERE user_id = $1 AND status = 'pending' AND dispatch_expires_at <= statement_timestamp()`,
      [userId],
    )
    const { rows } = await client.query<{ active: boolean; at_limit: boolean }>(
      `SELECT
         EXISTS(SELECT 1 FROM scans WHERE user_id = $1 AND status IN ('pending', 'running')) AS active,
         (SELECT count(*) FROM scans WHERE user_id = $1
           AND created_at > statement_timestamp() - interval '24 hours') >= $2 AS at_limit`,
      [userId, dailyLimit],
    )

    let result: Reservation
    if (rows[0].active) {
      result = { kind: 'active' }
    } else if (rows[0].at_limit) {
      result = { kind: 'daily_limit' }
    } else {
      const { rows: scans } = await client.query<ScanRow>(
        `INSERT INTO scans (user_id) VALUES ($1)
         ON CONFLICT (user_id) WHERE status IN ('pending', 'running') DO NOTHING
         RETURNING id, status, created_at, started_at, finished_at`,
        [userId],
      )
      result = scans[0] ? { kind: 'reserved', scan: toScan(scans[0]) } : { kind: 'active' }
    }
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export function createScanService(
  pool: pg.Pool,
  enqueue: (data: ScanJobData) => Promise<void>,
  dailyLimit: number,
): ScanService {
  async function find(scanId: string): Promise<Scan | null> {
    const { rows } = await pool.query<ScanRow>(
      `SELECT id, created_at, started_at,
         CASE WHEN status = 'pending' AND dispatch_expires_at <= statement_timestamp()
           THEN 'failed' ELSE status END AS status,
         CASE WHEN status = 'pending' AND dispatch_expires_at <= statement_timestamp()
           THEN dispatch_expires_at ELSE finished_at END AS finished_at
       FROM scans WHERE id = $1`,
      [scanId],
    )
    return rows[0] ? toScan(rows[0]) : null
  }

  return {
    find,
    async start(githubUsername) {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO profiles (github_username) VALUES ($1)
         ON CONFLICT (LOWER(github_username)) DO UPDATE SET github_username = profiles.github_username
         RETURNING id`,
        [githubUsername],
      )
      const userId = rows[0].id
      const reservation = await reserve(pool, userId, dailyLimit)
      if (reservation.kind !== 'reserved') return reservation
      const { scan } = reservation

      try {
        await enqueue({ scanId: scan.id, userId })
      } catch {
        await pool.query(
          `UPDATE scans SET status = 'failed', finished_at = statement_timestamp(),
             dispatch_expires_at = NULL
           WHERE id = $1 AND user_id = $2 AND status = 'pending'`,
          [scan.id, userId],
        )
        return { kind: 'queue_unavailable', scan: await find(scan.id) }
      }

      const confirmation = await pool.query(
        `UPDATE scans SET dispatch_expires_at = NULL
         WHERE id = $1 AND user_id = $2 AND status = 'pending'
           AND dispatch_expires_at > statement_timestamp()`,
        [scan.id, userId],
      )
      if (confirmation.rowCount === 0) {
        return { kind: 'queue_unavailable', scan: await find(scan.id) }
      }
      return { kind: 'queued', scan }
    },
  }
}
