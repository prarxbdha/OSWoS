import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { HealthResponse, MeResponse } from '@oswos/shared'
import { createApp, type AppDeps } from './app.js'
import { createAuthOptions, GITHUB_OAUTH_SCOPES } from './auth.js'
import type { Env } from './env.js'

function makeDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  return {
    checkDb: async () => true,
    webOrigin: 'http://localhost:5173',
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
