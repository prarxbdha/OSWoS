import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { checkDatabase, createPool } from './db.js'
import { loadEnv } from './env.js'

const env = loadEnv()
const pool = createPool(env.databaseUrl)
const app = createApp({ checkDb: () => checkDatabase(pool) })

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
    void pool.end().finally(() => {
      process.exit(0)
    })
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
