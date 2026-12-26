import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { it } from 'node:test'
import type { ScanJobData } from '@oswos/shared'
import { symmetricDecrypt } from 'better-auth/crypto'
import pg from 'pg'
import { createApp } from './app.js'
import { createAuth } from './auth.js'
import { encryptExistingGitHubTokens } from './encrypt-github-tokens.js'
import { createResultService } from './results.js'
import { createScanService } from './scans.js'

const databaseUrl = process.env.DATABASE_URL

it(
  'supports GitHub sign-in, scans by username, quota, and PR uniqueness in Postgres',
  {
    skip: databaseUrl ? false : 'DATABASE_URL is required for database integration tests',
  },
  async (t) => {
    const schema = `scan_test_${randomUUID().replaceAll('-', '')}`
    const admin = new pg.Pool({ connectionString: databaseUrl })
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      options: `-c search_path=${schema}`,
    })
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
      '0005_scan_processing.sql',
      '0006_scan_scores.sql',
      '0007_profiles.sql',
    ]) {
      const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8')
      await pool.query(sql)
    }
    for (const id of ['owner', 'other', 'failed-queue', 'expired-dispatch']) {
      await pool.query('INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2)', [id, `${id}@example.test`])
    }

    // Scans hang off profiles. Give each fixture a profile whose handle equals its id.
    await pool.query(
      'INSERT INTO profiles (id, github_username) SELECT id, COALESCE("githubUsername", id) FROM "user" ON CONFLICT DO NOTHING',
    )

    const jobs: ScanJobData[] = []
    const scans = createScanService(
      pool,
      async (job) => {
        jobs.push(job)
      },
      2,
    )

    await t.test('uses a verified GitHub profile for new and returning users', async (t) => {
      const apiOrigin = 'http://localhost:3000'
      const webOrigin = 'http://localhost:5173'
      const betterAuthSecret = 'test-secret-for-mocked-oauth-flow'
      let login = 'first-handle'
      t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
        const url = input instanceof Request ? input.url : String(input)
        switch (url) {
          case 'https://github.com/login/oauth/access_token':
            return Response.json({
              access_token: 'fake-token',
              token_type: 'bearer',
              scope: 'read:user,user:email',
            })
          case 'https://api.github.com/user':
            return Response.json({ id: 12345678, login, name: 'Test User', email: 'github@example.test' })
          case 'https://api.github.com/user/emails':
            return Response.json([{ email: 'github@example.test', verified: true, primary: true }])
          default:
            assert.fail('Unexpected network request during OAuth test')
        }
      })
      const auth = createAuth(pool, {
        databaseUrl: databaseUrl!,
        port: 3000,
        nodeEnv: 'test',
        betterAuthUrl: apiOrigin,
        betterAuthSecret,
        githubClientId: 'test-client',
        githubClientSecret: 'test-client-secret',
        webOrigin,
        redisUrl: 'redis://localhost:6380',
        scanDailyLimit: 2,
        scanIpHourlyLimit: 10,
        trustProxy: false,
      })
      const app = createApp({
        checkDb: async () => true,
        authHandler: (request) => auth.handler(request),
        getSession: (headers) => auth.api.getSession({ headers }),
        signOut: (headers) => auth.api.signOut({ headers, asResponse: true }),
        apiOrigin,
        webOrigin,
        scans,
        results: createResultService(pool),
        getLeaderboard: async () => assert.fail('Unexpected leaderboard lookup'),
      })

      function cookies(response: Response) {
        return response.headers
          .getSetCookie()
          .map((value) => value.split(';', 1)[0])
          .join('; ')
      }

      async function signIn() {
        const start = await app.request(apiOrigin + '/api/auth/sign-in/social', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: webOrigin },
          body: JSON.stringify({ provider: 'github', callbackURL: webOrigin }),
        })
        assert.equal(start.status, 200)
        const { url } = (await start.json()) as { url: string }
        const state = new URL(url).searchParams.get('state')
        assert.ok(state)

        const callback = new URL('/api/auth/callback/github', apiOrigin)
        callback.searchParams.set('code', 'mock-code')
        callback.searchParams.set('state', state)
        const response = await app.request(callback, { headers: { Cookie: cookies(start) } })
        assert.equal(response.headers.get('location'), webOrigin)
        const headers = { Cookie: cookies(response) }
        const me = await app.request('/api/me', { headers })
        assert.equal(me.status, 200)
        const { user } = (await me.json()) as {
          user: { id: string; githubId: number; githubUsername: string }
        }
        assert.equal(user.githubId, 12345678)
        assert.equal(user.githubUsername, login)
        return { user, headers }
      }

      const first = await signIn()
      await pool.query('UPDATE "user" SET "githubId" = NULL, "githubUsername" = NULL WHERE id = $1', [
        first.user.id,
      ])
      login = 'current-handle'
      const returning = await signIn()
      assert.equal(returning.user.id, first.user.id)

      const { rows } = await pool.query<{ id: string; accessToken: string }>(
        'SELECT id, "accessToken" FROM "account" WHERE "userId" = $1',
        [returning.user.id],
      )
      const [account] = rows
      assert.notEqual(account.accessToken, 'fake-token')
      assert.equal(await symmetricDecrypt({ key: betterAuthSecret, data: account.accessToken }), 'fake-token')

      const tokenResponse = await app.request(apiOrigin + '/api/auth/get-access-token', {
        method: 'POST',
        headers: { ...returning.headers, 'Content-Type': 'application/json', Origin: webOrigin },
        body: JSON.stringify({ accountId: account.id }),
      })
      assert.equal(tokenResponse.status, 404)

      const edit = await app.request(apiOrigin + '/api/auth/update-user', {
        method: 'POST',
        headers: { ...returning.headers, 'Content-Type': 'application/json', Origin: webOrigin },
        body: JSON.stringify({ githubId: 987654, githubUsername: 'forged-handle' }),
      })
      assert.equal(edit.status, 400)
    })

    await t.test('encrypts pre-existing GitHub tokens once and preserves access and refresh', async () => {
      const key = 'test-secret-for-mocked-oauth-flow'
      await pool.query('CREATE TABLE schema_migrations (id text PRIMARY KEY)')
      await pool.query(
        `INSERT INTO "account" (id, "accountId", "providerId", "userId", "accessToken", "refreshToken")
         VALUES ('legacy', '99', 'github', 'owner', 'legacy-access', 'legacy-refresh')`,
      )
      assert.equal(await encryptExistingGitHubTokens(pool, async () => key), true)
      const {
        rows: [stored],
      } = await pool.query<{ accessToken: string; refreshToken: string }>(
        'SELECT "accessToken", "refreshToken" FROM "account" WHERE id = $1',
        ['legacy'],
      )
      assert.notEqual(stored.accessToken, 'legacy-access')
      assert.notEqual(stored.refreshToken, 'legacy-refresh')
      assert.equal(await symmetricDecrypt({ key, data: stored.accessToken }), 'legacy-access')
      assert.equal(await symmetricDecrypt({ key, data: stored.refreshToken }), 'legacy-refresh')
      assert.equal(
        await encryptExistingGitHubTokens(pool, async () => assert.fail('Repeated migration read a key')),
        false,
      )
    })

    await t.test('concurrent requests reserve one active scan and enqueue only identifiers', async () => {
      const results = await Promise.all(Array.from({ length: 5 }, () => scans.start('owner')))
      const queued = results.find((result) => result.kind === 'queued')
      assert.ok(queued)
      assert.equal(queued.scan.status, 'pending')
      assert.equal(results.filter((result) => result.kind === 'active').length, 4)
      assert.deepEqual(jobs, [{ scanId: queued.scan.id, userId: 'owner' }])
      assert.deepEqual(await scans.find(queued.scan.id), queued.scan)
      assert.equal(await scans.find(randomUUID()), null)
      await assert.rejects(pool.query("INSERT INTO scans (user_id) VALUES ('owner')"), {
        code: '23505',
        constraint: 'scans_one_active_per_user',
      })
    })

    await t.test('quota counts recent scans and drops attempts outside the rolling window', async () => {
      await pool.query("UPDATE scans SET status = 'done', finished_at = now() WHERE user_id = 'owner'")
      assert.equal((await scans.start('owner')).kind, 'queued')
      await pool.query("UPDATE scans SET status = 'done', finished_at = now() WHERE user_id = 'owner'")
      assert.equal((await scans.start('owner')).kind, 'daily_limit')
      assert.equal((await scans.start('other')).kind, 'queued')
      await pool.query("UPDATE scans SET created_at = now() - interval '25 hours' WHERE user_id = 'owner'")
      assert.equal((await scans.start('owner')).kind, 'queued')
    })

    await t.test('queue failure is visible and releases the active slot', async () => {
      const failingScans = createScanService(
        pool,
        async () => {
          throw new Error('Redis unavailable')
        },
        2,
      )
      const result = await failingScans.start('failed-queue')
      assert.equal(result.kind, 'queue_unavailable')
      assert.ok(result.scan?.finishedAt)
      assert.equal((await scans.find(result.scan.id))?.status, 'failed')
      assert.equal((await scans.start('failed-queue')).kind, 'queued')
    })

    await t.test('an interrupted dispatch expires and lets the user start again', async () => {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO scans (user_id, dispatch_expires_at)
       VALUES ('expired-dispatch', now() - interval '1 second') RETURNING id`,
      )
      assert.equal((await scans.find(rows[0].id))?.status, 'failed')
      assert.equal((await scans.start('expired-dispatch')).kind, 'queued')
      const { rows: statuses } = await pool.query('SELECT status FROM scans WHERE id = $1', [rows[0].id])
      assert.equal(statuses[0].status, 'failed')
    })

    await t.test('a new username gets one profile, matched without regard to case', async () => {
      assert.equal((await scans.start('Fresh-Handle')).kind, 'queued')
      assert.equal((await scans.start('fresh-handle')).kind, 'active')
      const { rows } = await pool.query(
        "SELECT github_username FROM profiles WHERE LOWER(github_username) = 'fresh-handle'",
      )
      assert.deepEqual(rows, [{ github_username: 'Fresh-Handle' }])
    })

    await t.test('Postgres prevents duplicate GitHub PR IDs per user', async () => {
      const insert = `INSERT INTO pull_requests (
      user_id, github_id, repository, number, title, url, state,
      additions, deletions, changed_files, created_at, updated_at
    ) VALUES ($1, 'PR_1', 'example/repo', 1, 'Example',
      'https://github.com/example/repo/pull/1', 'OPEN', 1, 0, 1, now(), now())`
      await pool.query(insert, ['owner'])
      await assert.rejects(pool.query(insert, ['owner']), { code: '23505' })
      await pool.query(insert, ['other'])
    })
  },
)
