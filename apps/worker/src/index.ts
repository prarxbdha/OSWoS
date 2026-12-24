import { Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from './env.js'

const connection = new Redis(env.redisUrl, {
  maxRetriesPerRequest: null,
})

connection.on('error', () => {
  console.error('Worker Redis connection error')
})

const worker = new Worker(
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

worker.on('completed', () => {
  console.log('Worker completed a job')
})

worker.on('failed', () => {
  console.error('Worker job failed')
})

worker.on('error', () => {
  console.error('Worker encountered an error')
})

let shuttingDown = false

async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true

  console.log('Stopping worker')
  await worker.close()
  await connection.quit()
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

await worker.waitUntilReady()
console.log('OSWoS worker ready')
