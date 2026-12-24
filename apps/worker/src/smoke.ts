import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from './env.js'

const connection = new Redis(env.redisUrl, {
  maxRetriesPerRequest: 1,
})

connection.on('error', () => {
  console.error('Smoke test Redis connection error')
})

const queue = new Queue('oswos-scans', { connection })

try {
  await queue.add(
    'smoke-test',
    {},
    {
      removeOnComplete: true,
      removeOnFail: 10,
    },
  )

  console.log('Test job queued. Check Terminal 3 for completion.')
} finally {
  await queue.close()
  await connection.quit()
}
