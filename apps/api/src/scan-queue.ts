import { SCAN_JOB_NAME, SCAN_QUEUE_NAME, type ScanJobData } from '@oswos/shared'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'

export function createScanQueue(redisUrl: string) {
  const connection = new Redis(redisUrl, {
    connectTimeout: 3000,
    commandTimeout: 3000,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 1,
  })
  connection.on('error', () => console.error('Scan queue Redis connection error'))

  const queue = new Queue<ScanJobData>(SCAN_QUEUE_NAME, { connection })
  queue.on('error', () => console.error('Scan queue error'))

  return {
    async enqueue(data: ScanJobData) {
      if (connection.status !== 'ready') throw new Error('Scan queue is unavailable')
      await queue.add(SCAN_JOB_NAME, data, { jobId: data.scanId })
    },
    async close() {
      try {
        await queue.close()
      } finally {
        connection.disconnect()
      }
    },
  }
}
