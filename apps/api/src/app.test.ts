import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import {
  tierForScore,
  type HealthResponse,
  type LeaderboardResponse,
  type MeResponse,
  type Scan,
  type ScoreResultResponse,
} from '@oswos/shared'
import pg from 'pg'
import { createApp, type AppDeps } from './app.js'
import { createAuthOptions, GITHUB_OAUTH_SCOPES } from './auth.js'
import type { Env } from './env.js'
import { getLeaderboard } from './leaderboard.js'

const databaseUrl = process.env.DATABASE_URL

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
    scanIpHourlyLimit: 10,
    trustProxy: false,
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
  const submit = (app: ReturnType<typeof createApp>, body: unknown, headers: Record<string, string> = {}) =>
    app.request('/api/scans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })

  it('queues a scan for the submitted GitHub username without a session', async () => {
    const deps = makeDeps({ getSession: async () => assert.fail('Scans should not look up the session') })
    deps.scans.start = async (username) => {
      assert.equal(username, 'octo-cat')
      return { kind: 'queued', scan }
    }
    const app = createApp(deps)
    const res = await submit(app, { username: ' @octo-cat ' }, { Origin: deps.webOrigin })
    assert.equal(res.status, 202)
    assert.equal(res.headers.get('location'), statusPath)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await res.json(), { scan })
  })

  it('rejects missing and malformed usernames before submitting', async () => {
    const app = createApp(makeDeps())
    for (const body of [{}, { username: 5 }, { username: '' }, { username: '-lead' }, { username: 'a--b' }]) {
      const res = await submit(app, body)
      assert.equal(res.status, 400)
      assert.equal(((await res.json()) as { code: string }).code, 'INVALID_USERNAME')
    }
    assert.equal((await submit(app, { username: 'a'.repeat(40) })).status, 400)
    assert.equal((await app.request('/api/scans', { method: 'POST' })).status, 400)
  })

  it('rejects a browser request from an untrusted origin before submitting', async () => {
    const app = createApp(makeDeps())
    const res = await submit(app, { username: 'octocat' }, { Origin: 'https://untrusted.example' })
    assert.equal(res.status, 403)
  })

  it('throttles clients that the scan limiter turns away', async () => {
    const app = createApp(makeDeps({ allowScan: () => false }))
    const res = await submit(app, { username: 'octocat' })
    assert.equal(res.status, 429)
    assert.equal(((await res.json()) as { code: string }).code, 'SCAN_RATE_LIMIT')
  })

  it('looks up scans by ID and hides unknown and malformed IDs', async () => {
    const deps = makeDeps({ getSession: async () => assert.fail('Scans should not look up the session') })
    const otherId = '0ac452a5-851a-4f65-8a36-ec97e01ddad0'
    deps.scans.find = async (id) => {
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
    const deps = makeDeps()
    const app = createApp(deps)
    const failed = { ...scan, status: 'failed' as const, finishedAt: scan.createdAt }
    const cases = [
      [{ kind: 'active' }, 409, 'SCAN_ACTIVE'],
      [{ kind: 'daily_limit' }, 429, 'SCAN_LIMIT'],
      [{ kind: 'queue_unavailable', scan: failed }, 503, 'SCAN_QUEUE_UNAVAILABLE'],
    ] as const

    for (const [result, status, code] of cases) {
      deps.scans.start = async () => result
      const res = await submit(app, { username: 'octocat' })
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

describe('GET /api/wall', () => {
  it('returns 400 for invalid limits without querying the leaderboard', async () => {
    const app = createApp(makeDeps())
    for (const limit of ['', '0', '-1', '1.5', 'not-a-number', '1e2']) {
      const res = await app.request(`/api/wall?limit=${encodeURIComponent(limit)}`)
      assert.equal(res.status, 400, `limit=${JSON.stringify(limit)}`)
      assert.deepEqual(await res.json(), { error: 'limit must be a positive integer' })
    }
  })

  it(
    'serves public leaderboard data from Postgres',
    { skip: databaseUrl ? false : 'DATABASE_URL is required for database integration tests' },
    async (t) => {
      const schema = `wall_test_${randomUUID().replaceAll('-', '')}`
      const admin = new pg.Pool({ connectionString: databaseUrl })
      const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` })
      t.after(async () => {
        await pool.end()
        try {
          await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
        } finally {
          await admin.end()
        }
      })
      await admin.query(`CREATE SCHEMA ${schema}`)
      for (const file of [
        '0002_better_auth.sql',
        '0003_scans.sql',
        '0004_pull_requests.sql',
        '0006_scan_scores.sql',
        '0007_profiles.sql',
      ]) {
        const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8')
        await pool.query(sql)
      }

      const app = createApp(
        makeDeps({
          getSession: async () => assert.fail('Public leaderboard should not look up the session'),
          getLeaderboard: (options) => getLeaderboard(pool, options),
        }),
      )

      async function readWall(query = ''): Promise<LeaderboardResponse> {
        const res = await app.request(`/api/wall${query}`)
        assert.equal(res.status, 200)
        return (await res.json()) as LeaderboardResponse
      }

      await t.test('returns an empty list without a session', async () => {
        assert.deepEqual(await readWall(), { entries: [] })
      })

      await pool.query(`INSERT INTO "user" (id, name, email, "githubUsername") VALUES
        ('private-id-1', 'Zulu', 'zulu@example.test', 'zulu'),
        ('private-id-2', 'Alpha', 'alpha@example.test', 'alpha'),
        ('private-id-3', 'Rescanned', 'rescanned@example.test', 'rescanned'),
        ('private-id-4', 'No handle', 'no-handle@example.test', NULL)`)
      await pool.query('INSERT INTO profiles (id, github_username) SELECT id, "githubUsername" FROM "user"')
      await pool.query(`INSERT INTO "account" (id, "accountId", "providerId", "userId", "accessToken", "refreshToken")
        VALUES ('fixture-account', '1001', 'github', 'private-id-2', 'fixture-access-token', 'fixture-refresh-token')`)
      await pool.query(`WITH fixtures (id, user_id, scored_at, score, tier_id, roast) AS (
        VALUES
          ('00000000-0000-0000-0000-000000000001'::uuid, 'private-id-1', TIMESTAMPTZ '2026-01-01 00:00:00+00', 42, 'slop-master', 'Zulu verdict'),
          ('00000000-0000-0000-0000-000000000002'::uuid, 'private-id-2', TIMESTAMPTZ '2026-01-01 00:00:00+00', 42, 'slop-master', 'Alpha verdict'),
          ('00000000-0000-0000-0000-000000000003'::uuid, 'private-id-3', TIMESTAMPTZ '2026-01-01 00:00:00+00', 5, 'npc', 'Old verdict'),
          ('00000000-0000-0000-0000-000000000004'::uuid, 'private-id-3', TIMESTAMPTZ '2026-01-02 00:00:00+00', 55, 'slop-master', 'Tied timestamp verdict'),
          ('00000000-0000-0000-0000-000000000006'::uuid, 'private-id-3', TIMESTAMPTZ '2026-01-02 00:00:00+00', 85, 'actual-dev', 'Latest verdict'),
          ('00000000-0000-0000-0000-000000000005'::uuid, 'private-id-4', TIMESTAMPTZ '2026-01-01 00:00:00+00', 0, 'npc', 'No public handle')
      ), completed_scans AS (
        INSERT INTO scans (id, user_id, status, created_at, finished_at, dispatch_expires_at)
        SELECT id, user_id, 'done', scored_at, scored_at, NULL FROM fixtures
        RETURNING id
      )
      INSERT INTO scan_scores (scan_id, user_id, score, tier_id, roast, pr_count, metrics, created_at)
      SELECT id, user_id, score, tier_id, roast, 1, '{}'::jsonb, scored_at
      FROM fixtures JOIN completed_scans USING (id)`)

      await t.test('ranks scores ascending and breaks score ties by GitHub username', async () => {
        const { entries } = await readWall()
        assert.deepEqual(
          entries.map(({ profile, score, rank }) => ({ username: profile.username, score, rank })),
          [
            { username: 'alpha', score: 42, rank: 1 },
            { username: 'zulu', score: 42, rank: 2 },
            { username: 'rescanned', score: 85, rank: 3 },
          ],
        )
      })

      await t.test('keeps the newest score after a rescan and breaks timestamp ties by scan ID', async () => {
        const { entries } = await readWall()
        assert.deepEqual(
          entries.filter(({ profile }) => profile.username === 'rescanned'),
          [
            {
              profile: { platform: 'github', username: 'rescanned' },
              score: 85,
              tier: tierForScore(85),
              roast: 'Latest verdict',
              rank: 3,
            },
          ],
        )
      })

      await t.test('exposes only public fields and excludes sensitive fixture values', async () => {
        const body = await readWall()
        assert.deepEqual(Object.keys(body), ['entries'])
        assert.equal(body.entries.length, 3)
        for (const entry of body.entries) {
          assert.deepEqual(Object.keys(entry).sort(), ['profile', 'rank', 'roast', 'score', 'tier'])
          assert.deepEqual(Object.keys(entry.profile).sort(), ['platform', 'username'])
          assert.deepEqual(entry.tier, tierForScore(entry.score))
        }
        const json = JSON.stringify(body)
        for (const value of [
          '@example.test',
          'fixture-access-token',
          'fixture-refresh-token',
          'private-id-',
        ]) {
          assert.equal(json.includes(value), false)
        }
      })

      await t.test('applies smaller limits and caps the default and oversized limits at 100', async () => {
        await pool.query(`WITH extra_users AS (
          INSERT INTO "user" (id, name, email, "githubUsername")
          SELECT 'bulk-id-' || n, 'Bulk user', 'bulk-' || n || '@example.test', 'bulk-' || n
          FROM generate_series(1, 101) AS numbers(n)
          RETURNING id, "githubUsername"
        ), extra_profiles AS (
          INSERT INTO profiles (id, github_username) SELECT id, "githubUsername" FROM extra_users
          RETURNING id
        ), completed_scans AS (
          INSERT INTO scans (user_id, status, finished_at, dispatch_expires_at)
          SELECT id, 'done', statement_timestamp(), NULL FROM extra_profiles
          RETURNING id, user_id
        )
        INSERT INTO scan_scores (scan_id, user_id, score, tier_id, roast, pr_count, metrics)
        SELECT id, user_id, 100, 'actual-dev', 'Bulk verdict', 1, '{}'::jsonb FROM completed_scans`)

        const defaultResponse = await readWall()
        assert.equal(defaultResponse.entries.length, 100)
        assert.equal(defaultResponse.entries[99].rank, 100)
        assert.deepEqual(await readWall('?limit=2'), { entries: defaultResponse.entries.slice(0, 2) })
        assert.deepEqual(await readWall('?limit=101'), defaultResponse)
      })
    },
  )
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
