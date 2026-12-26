import type {
  AuthUser,
  HealthResponse,
  LeaderboardResponse,
  MeResponse,
  ScanResponse,
  ScoreResultResponse,
} from '@oswos/shared'
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import type { ResultService } from './results.js'
import type { ScanService } from './scans.js'

const scanIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const maxLeaderboardLimit = 100
const githubUsernamePattern = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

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
  apiOrigin: string
  authHandler: (request: Request) => Promise<Response> | Response
  getSession: (headers: Headers) => Promise<SessionResult | null>
  signOut: (headers: Headers) => Promise<Response>
  scans: ScanService
  /** Per-client throttle for scan requests. Omit to allow every request. */
  allowScan?: (c: Context) => boolean
  results: ResultService
  getLeaderboard: (options: { limit: number }) => Promise<LeaderboardResponse['entries']>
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
      exposeHeaders: ['Location'],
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

  app.post('/api/scans', async (c) => {
    c.header('Cache-Control', 'no-store')
    const origin = c.req.header('Origin')
    if (origin !== undefined && origin !== deps.webOrigin && origin !== deps.apiOrigin) {
      return c.json({ error: 'Untrusted origin' }, 403)
    }

    const body = (await c.req.json().catch(() => null)) as { username?: unknown } | null
    const username = typeof body?.username === 'string' ? body.username.trim().replace(/^@/, '') : ''
    if (!githubUsernamePattern.test(username)) {
      return c.json({ error: 'Invalid GitHub username', code: 'INVALID_USERNAME' }, 400)
    }
    if (deps.allowScan && !deps.allowScan(c)) {
      return c.json({ error: 'Too many scan requests', code: 'SCAN_RATE_LIMIT' }, 429)
    }

    const result = await deps.scans.start(username)
    switch (result.kind) {
      case 'active':
        return c.json({ error: 'A scan is already active', code: 'SCAN_ACTIVE' }, 409)
      case 'daily_limit':
        return c.json({ error: 'Daily scan limit reached', code: 'SCAN_LIMIT' }, 429)
      case 'queue_unavailable':
        return c.json(
          { error: 'Scan queue unavailable', code: 'SCAN_QUEUE_UNAVAILABLE', scan: result.scan },
          503,
        )
      case 'queued': {
        c.header('Location', `/api/scans/${result.scan.id}`)
        const body: ScanResponse = { scan: result.scan }
        return c.json(body, 202)
      }
    }
  })

  app.get('/api/scans/:id', async (c) => {
    c.header('Cache-Control', 'no-store')
    const id = c.req.param('id')
    if (id.length !== 36 || !scanIdPattern.test(id)) {
      return c.json({ error: 'Scan not found' }, 404)
    }

    const scan = await deps.scans.find(id)
    if (!scan) return c.json({ error: 'Scan not found' }, 404)

    const body: ScanResponse = { scan }
    return c.json(body, 200)
  })

  app.get('/api/results/me', async (c) => {
    c.header('Cache-Control', 'no-store')
    const session = await deps.getSession(c.req.raw.headers)
    if (!session) return c.json({ error: 'Unauthorized' }, 401)

    const result = await deps.results.findLatestByUserId(session.user.id)
    if (!result) return c.json({ error: 'Score not found' }, 404)

    const body: ScoreResultResponse = { result }
    return c.json(body, 200)
  })

  app.get('/api/results/github/:username', async (c) => {
    c.header('Cache-Control', 'no-store')
    const username = c.req.param('username').trim()
    if (!username) return c.json({ error: 'Score not found' }, 404)

    const result = await deps.results.findLatestByGitHubUsername(username)
    if (!result) return c.json({ error: 'Score not found' }, 404)

    const body: ScoreResultResponse = { result }
    return c.json(body, 200)
  })

  app.get('/api/wall', async (c) => {
    c.header('Cache-Control', 'no-store')
    const rawLimit = c.req.query('limit')
    const requestedLimit = rawLimit === undefined ? maxLeaderboardLimit : Number(rawLimit)
    if ((rawLimit !== undefined && /\D/.test(rawLimit)) || requestedLimit < 1) {
      return c.json({ error: 'limit must be a positive integer' }, 400)
    }

    const limit = Math.min(requestedLimit, maxLeaderboardLimit)
    const body: LeaderboardResponse = { entries: await deps.getLeaderboard({ limit }) }
    return c.json(body, 200)
  })

  return app
}
