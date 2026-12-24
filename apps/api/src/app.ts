import type { HealthResponse } from '@oswos/shared'
import { Hono } from 'hono'

export interface AppDeps {
  checkDb: () => Promise<boolean>
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  app.get('/health', async (c) => {
    const dbUp = await deps.checkDb()
    const body: HealthResponse = {
      status: dbUp ? 'ok' : 'error',
      db: dbUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    }
    return c.json(body, dbUp ? 200 : 503)
  })

  return app
}
