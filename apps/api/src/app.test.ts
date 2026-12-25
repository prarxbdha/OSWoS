import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  tierForScore,
  type HealthResponse,
  type MeResponse,
  type Scan,
  type ScoreResultResponse,
} from '@oswos/shared'
import { createApp, type AppDeps } from './app.js'
import { createAuthOptions, GITHUB_OAUTH_SCOPES } from './auth.js'
import type { Env } from './env.js'

function makeDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  return {
    checkDb: async () => true,
    webOrigin: 'http://localhost:5173',
    apiOrigin: 'http://localhost:3000',
    authHandler: async () => new Response('ok', { status: 200 }),
    getSession: async () => null,
    signOut: async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': 'better-auth.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
        },
      }),
    scans: {
      start: async () => assert.fail('Unexpected scan submission'),
      find: async () => assert.fail('Unexpected scan lookup'),
    },
    results: {
      findLatestByUserId: async () => assert.fail('Unexpected result lookup by user'),
      findLatestByGitHubUsername: async () => assert.fail('Unexpected result lookup by username'),
    },
    getLeaderboard: async () => assert.fail('Unexpected leaderboard lookup'),
    ...overrides,
  }
}

function makeEnv(nodeEnv: string): Env {
  return {
    port: 3000,
    nodeEnv,
    databaseUrl: 'postgres://localhost:5432/oswos',
    betterAuthSecret: 'test-secret-that-is-long-enough-for-tests',
    betterAuthUrl: 'http://localhost:3000',
    githubClientId: 'test-client-id',
    githubClientSecret: 'test-client-secret',
    webOrigin: 'http://localhost:5173',
    redisUrl: 'redis://127.0.0.1:6380',
    scanDailyLimit: 3,
  }
}

describe('GET /health', () => {
  it('returns 200 and db=up when database check succeeds', async () => {
    const app = createApp(makeDeps({ checkDb: async () => true }))
    const res = await app.request('/health')
    assert.equal(res.status, 200)

    const body = (await res.json()) as HealthResponse
    assert.equal(body.status, 'ok')
    assert.equal(body.db, 'up')
    assert.equal(typeof body.timestamp, 'string')
  })

  it('returns 503 and db=down when database check fails', async () => {
    const app = createApp(makeDeps({ checkDb: async () => false }))
    const res = await app.request('/health')
    assert.equal(res.status, 503)

    const body = (await res.json()) as HealthResponse
    assert.equal(body.status, 'error')
    assert.equal(body.db, 'down')
    assert.equal(typeof body.timestamp, 'string')
  })
})

describe('GET /api/me', () => {
  it('returns 401 when signed out', async () => {
    const app = createApp(makeDeps({ getSession: async () => null }))
    const res = await app.request('/api/me')
    assert.equal(res.status, 401)
  })

  it('returns 200 with allowlisted user fields and no secrets when signed in', async () => {
    const app = createApp(
      makeDeps({
        getSession: async () => ({
          user: {
            id: 'user-1',
            name: 'Octo Cat',
            image: 'https://avatars.githubusercontent.com/u/583231',
            githubId: 583231,
            githubUsername: 'octocat',
            // Simulate extra fields that must never leak to clients.
            ...({
              email: 'octocat@example.com',
              accessToken: 'gho_secret',
            } as object),
          },
        }),
      }),
    )

    const res = await app.request('/api/me')
    assert.equal(res.status, 200)

    const body = (await res.json()) as MeResponse
    assert.deepEqual(body, {
      user: {
        id: 'user-1',
        githubId: 583231,
        githubUsername: 'octocat',
        name: 'Octo Cat',
        image: 'https://avatars.githubusercontent.com/u/583231',
      },
    })
    assert.equal('email' in body.user, false)
    assert.equal('accessToken' in body.user, false)
  })
})

describe('POST /api/logout', () => {
  it('delegates to signOut and preserves Set-Cookie header', async () => {
    let called = false
    const app = createApp(
      makeDeps({
        signOut: async () => {
          called = true
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Set-Cookie': 'better-auth.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
            },
          })
        },
      }),
    )

    const res = await app.request('/api/logout', { method: 'POST' })
    assert.equal(called, true)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('set-cookie') ?? '', /HttpOnly/)
    assert.match(res.headers.get('set-cookie') ?? '', /SameSite=Lax/)
  })
})

describe('Scan endpoints', () => {
  const scan: Scan = {
    id: '83ffb54c-d8d2-4479-a305-f1d8c58f4e86',
    status: 'pending',
    createdAt: '2026-12-24T00:00:00.000Z',
    startedAt: null,
    finishedAt: null,
  }
  const statusPath = `/api/scans/${scan.id}`
  const getSession = async () => ({ user: { id: 'user-1', name: 'Octo Cat' } })

  it('requires a session to submit or view a scan', async () => {
    const app = createApp(makeDeps())
    assert.equal((await app.request('/api/scans', { method: 'POST' })).status, 401)
    assert.equal((await app.request(statusPath)).status, 401)
  })

  it('uses the session owner even if the request supplies another user ID', async () => {
    const deps = makeDeps({ getSession })
    deps.scans.start = async (userId) => {
      assert.equal(userId, 'user-1')
      return { kind: 'queued', scan }
    }
    const app = createApp(deps)
    const res = await app.request('/api/scans?userId=other-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: deps.webOrigin },
      body: JSON.stringify({ userId: 'other-user', accessToken: 'ignored' }),
    })
    assert.equal(res.status, 202)
    assert.equal(res.headers.get('location'), statusPath)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await res.json(), { scan })
  })

  it('rejects a browser request from an untrusted origin before submitting', async () => {
    const app = createApp(makeDeps({ getSession }))
    const res = await app.request('/api/scans', {
      method: 'POST',
      headers: { Origin: 'https://untrusted.example' },
    })
    assert.equal(res.status, 403)
  })

  it('looks up scans under the session owner and hides non-owned and malformed IDs', async () => {
    const deps = makeDeps({ getSession })
    const otherId = '0ac452a5-851a-4f65-8a36-ec97e01ddad0'
    deps.scans.find = async (userId, id) => {
      assert.equal(userId, 'user-1')
      assert.ok(id === scan.id || id === otherId)
      return id === scan.id ? scan : null
    }
    const app = createApp(deps)
    const res = await app.request(statusPath)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { scan })
    assert.equal((await app.request(`/api/scans/${otherId}`)).status, 404)
    assert.equal((await app.request('/api/scans/not-a-uuid')).status, 404)
    assert.equal((await app.request(`${statusPath}%0A`)).status, 404)
  })

  it('reports active scans, quota failures, and a failed queue submission', async () => {
    const deps = makeDeps({ getSession })
    const app = createApp(deps)
    const failed = { ...scan, status: 'failed' as const, finishedAt: scan.createdAt }
    const cases = [
      [{ kind: 'active' }, 409, 'SCAN_ACTIVE'],
      [{ kind: 'daily_limit' }, 429, 'SCAN_LIMIT'],
      [{ kind: 'queue_unavailable', scan: failed }, 503, 'SCAN_QUEUE_UNAVAILABLE'],
    ] as const

    for (const [result, status, code] of cases) {
      deps.scans.start = async () => result
      const res = await app.request('/api/scans', { method: 'POST' })
      assert.equal(res.status, status)
      const body = (await res.json()) as { code: string; scan?: Scan }
      assert.equal(body.code, code)
      if (status === 503) assert.deepEqual(body.scan, failed)
    }
  })
})

describe('Score result endpoints', () => {
  const sampleResult = {
    scanId: '11111111-1111-4111-8111-111111111111',
    profile: { platform: 'github' as const, username: 'octocat' },
    score: 84,
    tier: tierForScore(84),
    roast: 'Annoyingly competent.',
    scoredAt: '2026-12-25T10:00:00.000Z',
    metrics: {
      prCount: 10,
      mergedCount: 8,
      closedCount: 1,
      openCount: 1,
      uniqueRepos: 4,
      mergeRate: 0.889,
      avgLinesChanged: 140,
      tinyPrCount: 0,
      emptyDescriptionCount: 0,
      approvedReviews: 6,
      changesRequestedReviews: 1,
      breakdown: {
        mergeRate: 31,
        reach: 15,
        substance: 20,
        hygiene: 12,
        reviewReception: 6,
      },
    },
  }

  it('requires a session for GET /api/results/me and returns 404 when no score exists', async () => {
    const app = createApp(
      makeDeps({
        results: {
          findLatestByUserId: async () => null,
          findLatestByGitHubUsername: async () => null,
        },
      }),
    )
    assert.equal((await app.request('/api/results/me')).status, 401)

    const authed = createApp(
      makeDeps({
        getSession: async () => ({
          user: { id: 'owner', name: 'Owner', githubId: 1, githubUsername: 'octocat' },
        }),
        results: {
          findLatestByUserId: async () => null,
          findLatestByGitHubUsername: async () => null,
        },
      }),
    )
    assert.equal((await authed.request('/api/results/me')).status, 404)
  })

  it('returns the latest score for /api/results/me and /api/results/github/:username', async () => {
    const app = createApp(
      makeDeps({
        getSession: async () => ({
          user: { id: 'owner', name: 'Owner', githubId: 1, githubUsername: 'octocat' },
        }),
        results: {
          findLatestByUserId: async (userId) => (userId === 'owner' ? sampleResult : null),
          findLatestByGitHubUsername: async (username) =>
            username.toLowerCase() === 'octocat' ? sampleResult : null,
        },
      }),
    )

    const meRes = await app.request('/api/results/me')
    assert.equal(meRes.status, 200)
    assert.deepEqual((await meRes.json()) as ScoreResultResponse, { result: sampleResult })

    const pubRes = await app.request('/api/results/github/OctoCat')
    assert.equal(pubRes.status, 200)
    assert.deepEqual((await pubRes.json()) as ScoreResultResponse, { result: sampleResult })

    const missRes = await app.request('/api/results/github/nobody')
    assert.equal(missRes.status, 404)
  })
})

describe('createAuthOptions', () => {
  it('requests minimum GitHub scopes (read:user and user:email)', () => {
    const opts = createAuthOptions(undefined, makeEnv('development'))
    const github = opts.socialProviders?.github
    assert.ok(github && typeof github === 'object')
    assert.equal(github.disableDefaultScope, true)
    assert.deepEqual(github.scope, [...GITHUB_OAUTH_SCOPES])
    assert.deepEqual(GITHUB_OAUTH_SCOPES, ['read:user', 'user:email'])
  })

  it('uses HttpOnly, SameSite=Lax cookies and Secure only in production', () => {
    const devOpts = createAuthOptions(undefined, makeEnv('development'))
    assert.equal(devOpts.advanced?.useSecureCookies, false)
    assert.equal(devOpts.advanced?.defaultCookieAttributes?.httpOnly, true)
    assert.equal(devOpts.advanced?.defaultCookieAttributes?.sameSite, 'lax')
    assert.equal(devOpts.advanced?.defaultCookieAttributes?.secure, false)

    const prodOpts = createAuthOptions(undefined, makeEnv('production'))
    assert.equal(prodOpts.advanced?.useSecureCookies, true)
    assert.equal(prodOpts.advanced?.defaultCookieAttributes?.httpOnly, true)
    assert.equal(prodOpts.advanced?.defaultCookieAttributes?.sameSite, 'lax')
    assert.equal(prodOpts.advanced?.defaultCookieAttributes?.secure, true)
  })
})
