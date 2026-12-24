import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { HealthResponse } from '@oswos/shared'
import { createApp } from './app.js'

describe('GET /health', () => {
  it('returns 200 and db=up when database check succeeds', async () => {
    const app = createApp({ checkDb: async () => true })
    const res = await app.request('/health')
    assert.equal(res.status, 200)

    const body = (await res.json()) as HealthResponse
    assert.equal(body.status, 'ok')
    assert.equal(body.db, 'up')
    assert.equal(typeof body.timestamp, 'string')
  })

  it('returns 503 and db=down when database check fails', async () => {
    const app = createApp({ checkDb: async () => false })
    const res = await app.request('/health')
    assert.equal(res.status, 503)

    const body = (await res.json()) as HealthResponse
    assert.equal(body.status, 'error')
    assert.equal(body.db, 'down')
    assert.equal(typeof body.timestamp, 'string')
  })
})
