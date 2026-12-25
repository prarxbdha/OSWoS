import { serve } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import { createApp } from './app.js'
import { createAuth } from './auth.js'
import { checkDatabase, createPool } from './db.js'
import { loadEnv } from './env.js'
import { getLeaderboard } from './leaderboard.js'
import { createRateLimiter } from './rate-limit.js'
import { createResultService } from './results.js'
import { createScanQueue } from './scan-queue.js'
import { createScanService } from './scans.js'

const env = loadEnv()
const pool = createPool(env.databaseUrl)
const auth = createAuth(pool, env)
const scanQueue = createScanQueue(env.redisUrl)
const scanLimiter = createRateLimiter(env.scanIpHourlyLimit, 60 * 60 * 1000)

const app = createApp({
  checkDb: () => checkDatabase(pool),
  webOrigin: env.webOrigin,
  apiOrigin: new URL(env.betterAuthUrl).origin,
  authHandler: (req) => auth.handler(req),
  getSession: (headers) => auth.api.getSession({ headers }),
  signOut: (headers) => auth.api.signOut({ headers, asResponse: true }),
  scans: createScanService(pool, scanQueue.enqueue, env.scanDailyLimit),
  // Behind a reverse proxy every request shares the proxy's address: set TRUST_PROXY=true there.
  allowScan: (c) =>
    scanLimiter(
      (env.trustProxy ? c.req.header('x-forwarded-for')?.split(',')[0].trim() : undefined) ||
        getConnInfo(c).remote.address ||
        'unknown',
    ),
  results: createResultService(pool),
  getLeaderboard: (options) => getLeaderboard(pool, options),
})

const server = serve(
  {
    fetch: app.fetch,
    port: env.port,
  },
  (info) => {
    console.log(`OSWoS API listening on http://localhost:${info.port}`)
  },
)

function shutdown() {
  server.close(() => {
    void Promise.allSettled([pool.end(), scanQueue.close()]).then((results) => {
      process.exitCode = results.some((result) => result.status === 'rejected') ? 1 : 0
    })
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
