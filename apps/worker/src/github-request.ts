import { setTimeout as sleep } from 'node:timers/promises'

const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql'
const MAX_ATTEMPTS = 4
const REQUEST_TIMEOUT_MS = 15_000
const MAX_WAIT_MS = 3_605_000
const SECONDARY_LIMIT_WAIT_MS = 60_000
const RETRYABLE_HTTP_STATUSES = new Set([408, 500, 502, 503, 504])

export interface GitHubClientOptions {
  request?: typeof fetch
  wait?: (ms: number) => Promise<void>
  now?: () => number
  signal?: AbortSignal
}

export type GitHubRequest = <T>(query: string, variables: Record<string, string | null>) => Promise<T>

interface GraphQLError {
  type?: string
  message?: string
  extensions?: { type?: string; code?: string }
}

interface GraphQLResponse<T> {
  data?: T | null
  errors?: GraphQLError[]
  message?: string
}

class GitHubRequestError extends Error {
  readonly retry: 'transient' | 'rate-limit' | 'never'
  readonly retryAt: number | null

  constructor(message: string, retry: GitHubRequestError['retry'], retryAt: number | null = null) {
    super(message)
    this.retry = retry
    this.retryAt = retryAt
  }
}

function waitHeader(value: string | null, now: number): number | null {
  if (!value) return null
  const time = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value)
  return Number.isSafeInteger(time) ? time : null
}

function rateLimitReset(headers: Headers): number | null {
  if (headers.get('x-ratelimit-remaining') !== '0') return null
  const reset = headers.get('x-ratelimit-reset')
  if (!reset || !/^\d+$/.test(reset)) return null
  const time = Number(reset) * 1000 + 1000
  return Number.isSafeInteger(time) ? time : null
}

function hasRateLimitMessage(message: unknown): boolean {
  return typeof message === 'string' && /rate[ -]?limit|abuse detection/i.test(message)
}

function rateLimited<T>(response: Response, payload: GraphQLResponse<T> | null): boolean {
  if (response.status === 429) return true
  if (!response.ok && response.status !== 403) return false

  const errors = payload?.errors ?? []
  return (
    ((response.status === 403 || errors.length > 0) &&
      (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after'))) ||
    hasRateLimitMessage(payload?.message) ||
    errors.some(
      (error) =>
        error?.type === 'RATE_LIMITED' ||
        error?.extensions?.type === 'RATE_LIMITED' ||
        error?.extensions?.code === 'RATE_LIMITED' ||
        hasRateLimitMessage(error?.message),
    )
  )
}

export function createGitHubRequest(accessToken: string, options: GitHubClientOptions): GitHubRequest {
  const request = options.request ?? fetch
  const now = options.now ?? Date.now
  const wait = options.wait ?? ((ms: number) => sleep(ms, undefined, { signal: options.signal }))
  let nextAllowedAt = 0

  async function attempt<T>(query: string, variables: Record<string, string | null>): Promise<T> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    let response: Response
    try {
      response = await request(GITHUB_GRAPHQL_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ query, variables }),
        redirect: 'error',
        signal,
      })
    } catch {
      throw new GitHubRequestError('Could not reach GitHub GraphQL', 'transient')
    }

    let payload: GraphQLResponse<T> | null = null
    try {
      payload = (await response.json()) as GraphQLResponse<T>
    } catch (error) {
      if (response.ok) {
        if (error instanceof SyntaxError) throw new Error('GitHub GraphQL returned invalid JSON')
        throw new GitHubRequestError('Could not read GitHub GraphQL response', 'transient')
      }
    }
    if (payload?.errors !== undefined && !Array.isArray(payload.errors)) {
      throw new Error('GitHub GraphQL response has invalid errors')
    }
    const retryAfter = waitHeader(response.headers.get('retry-after'), now())
    const reset = rateLimitReset(response.headers)

    if (rateLimited(response, payload)) {
      throw new GitHubRequestError(
        'GitHub GraphQL rate limit exceeded',
        'rate-limit',
        Math.max(retryAfter ?? 0, reset ?? 0) || null,
      )
    }
    if (!response.ok) {
      throw new GitHubRequestError(
        `GitHub GraphQL returned HTTP ${response.status}`,
        RETRYABLE_HTTP_STATUSES.has(response.status) ? 'transient' : 'never',
        retryAfter,
      )
    }
    if (payload?.errors?.length) {
      throw new Error('GitHub GraphQL reported an error')
    }
    if (!payload?.data || typeof payload.data !== 'object') {
      throw new Error('GitHub GraphQL response is missing data')
    }

    // A successful page can spend the final point. Delay the next page if needed.
    nextAllowedAt =
      reset ?? (response.headers.get('x-ratelimit-remaining') === '0' ? now() + SECONDARY_LIMIT_WAIT_MS : 0)
    return payload.data
  }

  return async <T>(query: string, variables: Record<string, string | null>): Promise<T> => {
    for (let retry = 0; ; retry += 1) {
      options.signal?.throwIfAborted()
      const delay = nextAllowedAt - now()
      if (delay > MAX_WAIT_MS) {
        throw new GitHubRequestError(
          'GitHub GraphQL retry delay exceeds the maximum wait',
          'never',
          nextAllowedAt,
        )
      }
      if (delay > 0) await wait(delay)
      options.signal?.throwIfAborted()

      try {
        return await attempt<T>(query, variables)
      } catch (error) {
        options.signal?.throwIfAborted()
        if (!(error instanceof GitHubRequestError) || error.retry === 'never' || retry + 1 === MAX_ATTEMPTS) {
          throw error
        }

        const currentTime = now()
        const baseDelay =
          error.retry === 'rate-limit' && error.retryAt === null ? SECONDARY_LIMIT_WAIT_MS : 1000
        nextAllowedAt = Math.max(currentTime + baseDelay * 2 ** retry, error.retryAt ?? 0)
      }
    }
  }
}
