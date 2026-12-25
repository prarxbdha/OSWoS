import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { it } from 'node:test'
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto'
import pg from 'pg'
import { fetchRecentPullRequests } from './github.js'
import { createGitHubTokenLoader } from './github-token.js'
import { createScanProcessor, markScanJobFailed } from './scan-processor.js'

const databaseUrl = process.env.DATABASE_URL
const token = 'mock-worker-oauth-token'
const secret = 'test-secret-for-worker-oauth-token'
const actor = 'worker-test-user'
const emptyPage = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
const pr = {
  githubId: 'PR_test',
  repository: { nameWithOwner: 'upstream/project', owner: { id: 'upstream' } },
  number: 8,
  title: 'Fix docs',
  url: 'https://github.com/upstream/project/pull/8',
  state: 'OPEN',
  description: 'Describe the setup.',
  additions: 2,
  deletions: 1,
  changedFiles: 1,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  closedAt: null,
  mergedAt: null,
  reviews: emptyPage,
  comments: emptyPage,
}

function githubResponse(nodes: unknown[]) {
  return Response.json({
    data: {
      viewer: { id: 'viewer', pullRequests: { ...emptyPage, nodes } },
    },
  })
}

it(
  'processes scans with Postgres and mocked GitHub',
  { skip: databaseUrl ? false : 'DATABASE_URL is required for database integration tests' },
  async (t) => {
    const schema = `worker_test_${randomUUID().replaceAll('-', '')}`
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
      '0005_scan_processing.sql',
      '0006_scan_scores.sql',
      '0007_profiles.sql',
    ]) {
      const sql = await readFile(new URL(`../../api/migrations/${file}`, import.meta.url), 'utf8')
      await pool.query(sql)
    }
    await pool.query(
      `INSERT INTO "user" (id, name, email, "githubId") VALUES
       ($1, 'Owner', 'worker-owner@example.test', 1234), ('another-user', 'Other', 'other@example.test', 5678)`,
      [actor],
    )
    await pool.query(
      'INSERT INTO profiles (id, github_username) SELECT id, COALESCE("githubUsername", id) FROM "user" ON CONFLICT DO NOTHING',
    )
    const encryptedToken = await symmetricEncrypt({ key: secret, data: token })
    await pool.query(
      `INSERT INTO "account" (id, "userId", "providerId", "accountId", "accessToken")
       VALUES ('github-owner', $1, 'github', '1234', $2),
              ('github-other', 'another-user', 'github', '5678', 'legacy-plaintext-token')`,
      [actor, encryptedToken],
    )

    const getToken = createGitHubTokenLoader(pool, {
      betterAuthUrl: 'http://localhost:3000',
      betterAuthSecret: secret,
      githubClientId: 'mock-client-id',
      githubClientSecret: 'mock-client-secret',
    })

    async function reserve(userId = actor, confirmed = true) {
      const {
        rows: [row],
      } = await pool.query<{ id: string }>(
        `INSERT INTO scans (user_id, dispatch_expires_at)
         VALUES ($1, CASE WHEN $2::boolean THEN NULL ELSE now() + interval '1 minute' END)
         RETURNING id`,
        [userId, confirmed],
      )
      return { scanId: row.id, userId }
    }

    async function scanStatus({ scanId }: { scanId: string }) {
      const {
        rows: [row],
      } = await pool.query<{ status: string }>('SELECT status FROM scans WHERE id = $1', [scanId])
      return row.status
    }

    await t.test('loads the owner token, stores PRs, and safely handles replay and rescan', async () => {
      let job = await reserve()
      let calls = 0
      const processor = createScanProcessor(pool, getToken, (accessToken, options) =>
        fetchRecentPullRequests(accessToken, {
          ...options,
          request: async (_, init) => {
            assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${token}`)
            assert.equal(await scanStatus(job), 'running')
            calls += 1
            return githubResponse([{ ...pr, title: calls === 1 ? 'First title' : 'Updated title' }])
          },
        }),
      )

      assert.equal(await processor({ ...job, userId: 'another-user' }), 'ignored')
      assert.equal(await processor(job), 'done')
      assert.equal(await scanStatus(job), 'done')
      assert.equal(await processor(job), 'ignored')
      assert.equal(calls, 1)

      job = await reserve()
      assert.equal(await processor(job), 'done')
      const { rows } = await pool.query(
        'SELECT user_id, github_id, title, reviews, comments FROM pull_requests',
      )
      assert.deepEqual(rows, [
        { user_id: actor, github_id: pr.githubId, title: 'Updated title', reviews: [], comments: [] },
      ])
      const { rows: scores } = await pool.query<{ scan_id: string; score: number; pr_count: number }>(
        'SELECT scan_id, score, pr_count FROM scan_scores WHERE scan_id = $1',
        [job.scanId],
      )
      assert.equal(scores.length, 1)
      assert.equal(scores[0].pr_count, 1)
      assert.ok(scores[0].score >= 0 && scores[0].score <= 100)
      assert.equal(calls, 2)
    })

    await t.test('waits for dispatch confirmation and records a GitHub failure', async () => {
      const job = await reserve(actor, false)
      let fetches = 0
      const processor = createScanProcessor(pool, getToken, (accessToken, options) =>
        fetchRecentPullRequests(accessToken, {
          ...options,
          request: async () => {
            fetches += 1
            return new Response(null, { status: 401 })
          },
        }),
      )
      assert.equal(await processor(job), 'awaiting-dispatch')
      assert.equal(fetches, 0)
      await pool.query('UPDATE scans SET dispatch_expires_at = NULL WHERE id = $1', [job.scanId])
      await assert.rejects(processor(job), /GitHub PR ingestion failed/)
      assert.equal(await scanStatus(job), 'failed')
      assert.equal(fetches, 1)
    })

    await t.test('does not read a legacy plaintext token', async () => {
      const job = await reserve('another-user')
      const processor = createScanProcessor(pool, getToken, async () =>
        assert.fail('Unencrypted credentials must not reach GitHub'),
      )
      await assert.rejects(processor(job), /GitHub PR ingestion failed/)
      assert.equal(await scanStatus(job), 'failed')
    })

    await t.test('rolls back PR storage if one of the rows cannot be saved', async () => {
      const job = await reserve()
      const processor = createScanProcessor(pool, getToken, (accessToken, options) =>
        fetchRecentPullRequests(accessToken, {
          ...options,
          request: async () =>
            githubResponse([
              { ...pr, title: 'Should not save' },
              { ...pr, githubId: 'bad', number: 0 },
            ]),
        }),
      )
      await assert.rejects(processor(job), /GitHub PR ingestion failed/)
      assert.equal(await scanStatus(job), 'failed')
      const { rows } = await pool.query('SELECT title FROM pull_requests')
      assert.deepEqual(rows, [{ title: 'Updated title' }])
      const { rows: scores } = await pool.query('SELECT scan_id FROM scan_scores WHERE scan_id = $1', [
        job.scanId,
      ])
      assert.equal(scores.length, 0)
    })

    await t.test('a superseded worker cannot overwrite a later delivery', async () => {
      let releaseFirst!: () => void
      let signalStarted!: () => void
      const blocked = new Promise<void>((resolve) => {
        releaseFirst = resolve
      })
      const started = new Promise<void>((resolve) => {
        signalStarted = resolve
      })
      const job = await reserve()
      const processor = createScanProcessor(pool, getToken, (accessToken, options) =>
        fetchRecentPullRequests(accessToken, {
          ...options,
          request: async () => {
            signalStarted()
            await blocked
            return githubResponse([{ ...pr, title: 'Stale title' }])
          },
        }),
      )
      const first = processor(job)
      await Promise.race([started, first.then(() => assert.fail('First delivery did not start'))])
      try {
        const replacement = createScanProcessor(pool, getToken, (accessToken, options) =>
          fetchRecentPullRequests(accessToken, {
            ...options,
            request: async () => githubResponse([{ ...pr, title: 'Replacement title' }]),
          }),
        )
        assert.equal(await replacement(job), 'done')
      } finally {
        releaseFirst()
      }
      assert.equal(await first, 'ignored')
      await markScanJobFailed(pool, job)
      assert.equal(await scanStatus(job), 'done')
      const { rows } = await pool.query('SELECT title FROM pull_requests')
      assert.deepEqual(rows, [{ title: 'Replacement title' }])
    })

    await t.test('refreshes an expired access token and stores the replacement encrypted', async (t) => {
      const refreshToken = await symmetricEncrypt({ key: secret, data: 'mock-refresh-token' })
      await pool.query(
        `UPDATE "account" SET "refreshToken" = $1, "accessTokenExpiresAt" = now() - interval '1 minute'
         WHERE id = 'github-owner'`,
        [refreshToken],
      )
      t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
        const url = input instanceof Request ? input.url : String(input)
        assert.equal(url, 'https://github.com/login/oauth/access_token')
        return Response.json({
          access_token: 'new-mock-access-token',
          refresh_token: 'new-mock-refresh-token',
          token_type: 'bearer',
          expires_in: 3600,
        })
      })
      assert.equal(await getToken(actor), 'new-mock-access-token')
      const {
        rows: [stored],
      } = await pool.query<{ accessToken: string; refreshToken: string }>(
        `SELECT "accessToken", "refreshToken" FROM "account" WHERE id = 'github-owner'`,
      )
      assert.notEqual(stored.accessToken, 'new-mock-access-token')
      assert.notEqual(stored.refreshToken, 'new-mock-refresh-token')
      assert.equal(await symmetricDecrypt({ key: secret, data: stored.accessToken }), 'new-mock-access-token')
      assert.equal(
        await symmetricDecrypt({ key: secret, data: stored.refreshToken }),
        'new-mock-refresh-token',
      )
    })
  },
)
