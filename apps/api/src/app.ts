import type { AuthUser, HealthResponse, MeResponse } from '@oswos/shared'
import { Hono } from 'hono'
import { cors } from 'hono/cors'

export interface SessionResult {
  user: {
    id: string
    name: string
    image?: string | null
    githubId?: number | null
    githubUsername?: string | null
  }
}

export interface AppDeps {
  checkDb: () => Promise<boolean>
  webOrigin: string
  authHandler: (request: Request) => Promise<Response> | Response
  getSession: (headers: Headers) => Promise<SessionResult | null>
  signOut: (headers: Headers) => Promise<Response>
}

function toAuthUser(user: SessionResult['user']): AuthUser | null {
  if (typeof user.githubId !== 'number' || typeof user.githubUsername !== 'string') {
    return null
  }
  return {
    id: user.id,
    githubId: user.githubId,
    githubUsername: user.githubUsername,
    name: user.name,
    image: user.image ?? null,
  }
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  app.use(
    '/api/*',
    cors({
      origin: deps.webOrigin,
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
    }),
  )

  app.get('/health', async (c) => {
    const dbUp = await deps.checkDb()
    const body: HealthResponse = {
      status: dbUp ? 'ok' : 'error',
      db: dbUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    }
    return c.json(body, dbUp ? 200 : 503)
  })

  app.all('/api/auth/*', (c) => deps.authHandler(c.req.raw))

  app.get('/api/me', async (c) => {
    const session = await deps.getSession(c.req.raw.headers)
    if (!session) {
      return c.json({ error: 'Unauthorized' }, 401)
    }

    const user = toAuthUser(session.user)
    if (!user) {
      return c.json({ error: 'Unauthorized' }, 401)
    }

    const body: MeResponse = { user }
    return c.json(body, 200)
  })

  app.post('/api/logout', async (c) => {
    return deps.signOut(c.req.raw.headers)
  })

  return app
}
