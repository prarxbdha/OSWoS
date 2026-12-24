import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { createAuth } from './auth.js'
import { checkDatabase, createPool } from './db.js'
import { loadEnv } from './env.js'

const env = loadEnv()
const pool = createPool(env.databaseUrl)
const auth = createAuth(pool, env)

const app = createApp({
  checkDb: () => checkDatabase(pool),
  webOrigin: env.webOrigin,
  authHandler: (req) => auth.handler(req),
  getSession: (headers) => auth.api.getSession({ headers }),
  signOut: (headers) => auth.api.signOut({ headers, asResponse: true }),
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
    void pool.end().finally(() => {
      process.exit(0)
    })
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
