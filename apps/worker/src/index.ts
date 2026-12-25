import { SCAN_JOB_NAME, SCAN_QUEUE_NAME, type ScanJobData } from '@oswos/shared'
import { DelayedError, Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import pg from 'pg'
import { loadWorkerEnv } from './env.js'
import { createScanProcessor, isScanJobData, markScanJobFailed } from './scan-processor.js'

const env = loadWorkerEnv()
const pool = new pg.Pool({ connectionString: env.databaseUrl })
pool.on('error', () => console.error('Worker database connection error'))
// Profiles are scanned by username with the server's own token; nobody signs in.
const processScan = createScanProcessor(pool, async () => env.githubToken)
const connection = new Redis(env.redisUrl, {
  maxRetriesPerRequest: null,
})

connection.on('error', () => {
  console.error('Worker Redis connection error')
})

const smokeWorker = new Worker(
  'oswos-scans',
  async (job) => {
    if (job.name !== 'smoke-test') {
      throw new Error('Unsupported job type')
    }

    return { ok: true }
  },
  {
    connection,
    concurrency: 1,
  },
)

smokeWorker.on('completed', () => {
  console.log('Worker completed a job')
})

smokeWorker.on('failed', () => {
  console.error('Smoke test job failed')
})

const scanQueue = new Queue<ScanJobData>(SCAN_QUEUE_NAME, { connection })
scanQueue.on('error', () => console.error('Worker scan queue error'))

const worker = new Worker<ScanJobData>(
  SCAN_QUEUE_NAME,
  async (job, token, signal) => {
    if (job.name !== SCAN_JOB_NAME || !isScanJobData(job.data) || job.id !== job.data.scanId) {
      throw new Error('Invalid scan job')
    }
    try {
      const outcome = await processScan(job.data, signal)
      if (outcome === 'awaiting-dispatch') {
        await job.moveToDelayed(Date.now() + 500, token)
        throw new DelayedError()
      }
      return { outcome }
    } catch (error) {
      if (error instanceof DelayedError) throw error
      throw new Error('Scan processing failed')
    }
  },
  { connection, concurrency: 1 },
)

for (const instance of [smokeWorker, worker]) {
  instance.on('error', () => console.error('Worker encountered an error'))
}

async function reconcileFailedScans() {
  const { rows } = await pool.query<ScanJobData>(
    `SELECT id AS "scanId", user_id AS "userId" FROM scans
     WHERE status IN ('pending', 'running') AND dispatch_expires_at IS NULL`,
  )
  for (const scan of rows) {
    if ((await scanQueue.getJobState(scan.scanId)) === 'failed') await markScanJobFailed(pool, scan)
  }
}

// A terminal queue failure (for example, a repeatedly stalled job) can happen
// outside the processor. Reconcile after a temporary Postgres outage as well.
let reconciliation: Promise<void> | undefined
function syncFailures() {
  if (shuttingDown || reconciliation) return
  reconciliation = reconcileFailedScans()
    .catch(() => console.error('Could not reconcile failed scan jobs'))
    .finally(() => {
      reconciliation = undefined
    })
}

worker.on('failed', () => {
  console.error('Scan queue job failed')
  syncFailures()
})

let shuttingDown = false
const reconciliationTimer = setInterval(syncFailures, 30_000)
reconciliationTimer.unref()

async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true

  console.log('Stopping worker')
  clearInterval(reconciliationTimer)
  const workers = await Promise.allSettled([worker.close(), smokeWorker.close(), reconciliation])
  const resources = await Promise.allSettled([scanQueue.close(), pool.end()])
  connection.disconnect()
  if ([...workers, ...resources].some((result) => result.status === 'rejected')) {
    process.exitCode = 1
  }
}

process.once('SIGINT', () => {
  shutdown().catch(() => {
    process.exitCode = 1
  })
})

process.once('SIGTERM', () => {
  shutdown().catch(() => {
    process.exitCode = 1
  })
})

await Promise.all([worker.waitUntilReady(), smokeWorker.waitUntilReady()])
syncFailures()
console.log('OSWoS worker ready')
