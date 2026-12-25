import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { GitHubClientOptions } from './github-request.js'
import { fetchPullRequestPage, fetchRecentPullRequests } from './github.js'

const testToken = 'mock-oauth-token'
const lastPage = { hasNextPage: false, endCursor: null }
const emptyPage = { nodes: [], pageInfo: lastPage }

function mockedClient(request: typeof fetch) {
  let now = Date.parse('2026-12-01T10:00:00Z')
  const waits: number[] = []
  const options: GitHubClientOptions = {
    request,
    now: () => now,
    wait: async (ms) => {
      waits.push(ms)
      now += ms
    },
  }
  return { options, waits }
}

function queryRequest(init: Parameters<typeof fetch>[1]) {
  return JSON.parse(String(init?.body)) as {
    query: string
    variables: Record<string, string | null>
  }
}

const discussionComment = {
  id: 'issue-comment-id',
  author: null,
  body: 'Thanks for the PR',
  createdAt: '2026-12-01T10:05:00Z',
  url: 'https://github.com/upstream/project/pull/8#issuecomment-1',
}

const inlineComment = {
  ...discussionComment,
  id: 'review-comment-id',
  author: { login: 'reviewer' },
  body: 'Please add a test here.',
  url: 'https://github.com/upstream/project/pull/8#discussion_r1',
  path: 'src/test.ts',
  line: 12,
}

const review = {
  id: 'review-id',
  author: { login: 'reviewer' },
  body: 'One change requested.',
  state: 'CHANGES_REQUESTED',
  submittedAt: '2026-12-01T10:15:00Z',
  comments: {
    nodes: [inlineComment],
    pageInfo: { hasNextPage: true, endCursor: 'more-inline-comments' },
  },
}

const pr = {
  githubId: 'pr-8',
  repository: { nameWithOwner: 'upstream/project', owner: { id: 'upstream-id' } },
  number: 8,
  title: 'Fix local setup',
  url: 'https://github.com/upstream/project/pull/8',
  state: 'MERGED',
  description: 'Updates the **setup** docs.',
  additions: 7,
  deletions: 2,
  changedFiles: 3,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
  closedAt: '2026-12-02T09:55:00Z',
  mergedAt: '2026-12-02T09:55:00Z',
  reviews: {
    nodes: [review],
    pageInfo: { hasNextPage: true, endCursor: 'more-reviews' },
  },
  comments: {
    nodes: [discussionComment],
    pageInfo: { hasNextPage: true, endCursor: 'more-comments' },
  },
}

it('reads one page as the token owner and maps PRs, reviews, and both types of comments', async () => {
  const ownPr = {
    ...pr,
    githubId: 'own-pr',
    repository: { nameWithOwner: 'changed-login/project', owner: { id: 'viewer-id' } },
  }
  const olderPr = {
    ...pr,
    githubId: 'pr-7',
    state: 'OPEN',
    createdAt: '2026-11-30T10:00:00Z',
    closedAt: null,
    mergedAt: null,
    reviews: null,
    comments: { nodes: [], pageInfo: lastPage },
  }
  const pageInfo = { hasNextPage: true, endCursor: 'more-prs' }
  let calls = 0
  const { options } = mockedClient(async (input, init) => {
    calls += 1
    assert.equal(input, 'https://api.github.com/graphql')
    assert.equal(init?.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${testToken}`)
    const { query, variables } = queryRequest(init)
    assert.deepEqual(variables, { after: null })
    assert.match(query, /viewer\s*\{/)
    assert.match(
      query,
      /pullRequests\(first: 30, after: \$after, orderBy: \{ field: CREATED_AT, direction: DESC \}\)/,
    )
    assert.match(query, /owner\s*\{\s*id\s*\}/)
    assert.match(query, /description: body/)
    return Response.json({
      data: {
        viewer: { id: 'viewer-id', pullRequests: { nodes: [ownPr, pr, null, olderPr], pageInfo } },
      },
    })
  })

  const result = await fetchPullRequestPage(testToken, options)
  assert.equal(calls, 1)
  assert.deepEqual(result, {
    pullRequests: [
      { ...pr, repository: 'upstream/project' },
      { ...olderPr, repository: 'upstream/project' },
    ],
    pageInfo,
  })
})

it('scans a named profile by login instead of the token owner', async () => {
  const result = await fetchPullRequestPage(testToken, {
    login: 'octo-cat',
    request: async (_, init) => {
      const { query, variables } = queryRequest(init)
      assert.deepEqual(variables, { login: 'octo-cat', after: null })
      assert.match(query, /query UserPullRequests\(\$login: String!, \$after: String\)/)
      assert.match(query, /viewer: user\(login: \$login\)\s*\{/)
      return viewerPage([])
    },
  })
  assert.deepEqual(result.pullRequests, [])
})

it('returns an empty page when GitHub returns no PR nodes', async () => {
  const result = await fetchPullRequestPage(testToken, { request: async () => viewerPage([]) })
  assert.deepEqual(result, { pullRequests: [], pageInfo: lastPage })
})

it('rejects HTTP failures without exposing the response body', async () => {
  const { options, waits } = mockedClient(async () => new Response(testToken, { status: 401 }))
  await assert.rejects(fetchPullRequestPage(testToken, options), {
    message: 'GitHub GraphQL returned HTTP 401',
  })
  assert.deepEqual(waits, [])
})

it('rejects a successful HTTP response with GraphQL errors and partial data', async () => {
  await assert.rejects(
    fetchPullRequestPage(testToken, {
      request: async () =>
        Response.json({
          data: { viewer: { id: 'viewer-id', pullRequests: { nodes: [pr], pageInfo: lastPage } } },
          errors: [{ message: testToken }],
        }),
    }),
    { message: 'GitHub GraphQL reported an error' },
  )
})

it('rejects invalid JSON and responses missing the PR connection', async () => {
  await assert.rejects(fetchPullRequestPage(testToken, { request: async () => new Response('not JSON') }), {
    message: 'GitHub GraphQL returned invalid JSON',
  })
  await assert.rejects(
    fetchPullRequestPage(testToken, { request: async () => Response.json({ data: { viewer: null } }) }),
    { message: 'GitHub GraphQL response is missing pull request data' },
  )
})

it('sanitizes transport errors', async () => {
  const { options, waits } = mockedClient(async () => {
    throw new Error(testToken)
  })
  await assert.rejects(fetchPullRequestPage(testToken, options), {
    message: 'Could not reach GitHub GraphQL',
  })
  assert.deepEqual(waits, [1000, 2000, 4000])
})

function viewerPage(nodes: unknown[], endCursor: string | null = null, headers?: Headers) {
  return Response.json(
    {
      data: {
        viewer: {
          id: 'viewer-id',
          pullRequests: { nodes, pageInfo: { hasNextPage: endCursor !== null, endCursor } },
        },
      },
    },
    { headers },
  )
}

it('uses further PR pages until 30 distinct eligible PRs have been found', async () => {
  const eligible = Array.from({ length: 33 }, (_, i) => ({
    ...pr,
    githubId: `pr-${i}`,
    comments: emptyPage,
    reviews: null,
  }))
  const owned = {
    ...pr,
    githubId: 'owned',
    repository: { nameWithOwner: 'user/own', owner: { id: 'viewer-id' } },
  }
  const cursors: (string | null)[] = []
  const { options } = mockedClient(async (_, init) => {
    const { variables } = queryRequest(init)
    cursors.push(variables.after)
    if (variables.after === null) return viewerPage([owned], 'first')
    if (variables.after === 'first') return viewerPage(eligible.slice(0, 29), 'second')
    assert.equal(variables.after, 'second')
    return viewerPage(eligible.slice(28), 'should-not-read')
  })

  const result = await fetchRecentPullRequests(testToken, options)
  assert.deepEqual(
    result.map(({ githubId }) => githubId),
    eligible.slice(0, 30).map(({ githubId }) => githubId),
  )
  assert.deepEqual(cursors, [null, 'first', 'second'])
})

it('joins subsequent pages of discussions, reviews, and inline comments to the right PR and review', async () => {
  const nextDiscussion = { ...discussionComment, id: 'second-discussion' }
  const nextInline = { ...inlineComment, id: 'second-inline' }
  const extraReview = {
    ...review,
    id: 'review-2',
    comments: {
      nodes: [{ ...inlineComment, id: 'initial-inline' }],
      pageInfo: { hasNextPage: true, endCursor: 'more-extra' },
    },
  }
  const calls: unknown[] = []
  const { options } = mockedClient(async (_, init) => {
    const { query, variables } = queryRequest(init)
    const operation = query.match(/query (\w+)/)?.[1]
    calls.push([operation, variables])
    switch (operation) {
      case 'ViewerPullRequests':
        return viewerPage([pr])
      case 'PullRequestComments':
        return Response.json({
          data: { node: { comments: { nodes: [discussionComment, nextDiscussion], pageInfo: lastPage } } },
        })
      case 'PullRequestReviews':
        return Response.json({ data: { node: { reviews: { nodes: [extraReview], pageInfo: lastPage } } } })
      case 'ReviewComments':
        return Response.json({ data: { node: { comments: { nodes: [nextInline], pageInfo: lastPage } } } })
      default:
        assert.fail('Unexpected GraphQL operation')
    }
  })

  const [result] = await fetchRecentPullRequests(testToken, options)
  assert.deepEqual(result.comments, [discussionComment, nextDiscussion])
  assert.deepEqual(result.reviews, [
    { ...review, comments: [inlineComment, nextInline] },
    { ...extraReview, comments: [...extraReview.comments.nodes, nextInline] },
  ])
  assert.deepEqual(calls, [
    ['ViewerPullRequests', { after: null }],
    ['PullRequestComments', { id: pr.githubId, after: 'more-comments' }],
    ['PullRequestReviews', { id: pr.githubId, after: 'more-reviews' }],
    ['ReviewComments', { id: review.id, after: 'more-inline-comments' }],
    ['ReviewComments', { id: extraReview.id, after: 'more-extra' }],
  ])
})

it('stops if GitHub returns the same cursor again', async () => {
  let calls = 0
  const { options } = mockedClient(async () => {
    calls += 1
    return viewerPage([], 'same')
  })
  await assert.rejects(fetchRecentPullRequests(testToken, options), /missing or repeated cursor/)
  assert.equal(calls, 2)
})

it('retries temporary HTTP failures with exponential backoff', async () => {
  const statuses = [502, 503]
  let calls = 0
  const { options, waits } = mockedClient(async () => {
    const status = statuses[calls++]
    return status ? new Response(null, { status }) : viewerPage([])
  })
  assert.deepEqual(await fetchRecentPullRequests(testToken, options), [])
  assert.deepEqual(waits, [1000, 2000])
  assert.equal(calls, 3)
})

it('honors the rate reset for an HTTP 200 rate-limit error', async () => {
  let calls = 0
  const reset = String(Date.parse('2026-12-01T10:00:30Z') / 1000)
  const { options, waits } = mockedClient(async () =>
    calls++ === 0
      ? Response.json(
          { errors: [{ type: 'RATE_LIMITED' }] },
          { headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset } },
        )
      : viewerPage([]),
  )
  assert.deepEqual(await fetchRecentPullRequests(testToken, options), [])
  assert.deepEqual(waits, [31_000])
})

it('waits before the next page when a successful page uses the final rate-limit point', async () => {
  const reset = String(Date.parse('2026-12-01T10:00:30Z') / 1000)
  const { options, waits } = mockedClient(async (_, init) =>
    queryRequest(init).variables.after === null
      ? viewerPage([], 'next', new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }))
      : viewerPage([]),
  )
  assert.deepEqual(await fetchRecentPullRequests(testToken, options), [])
  assert.deepEqual(waits, [31_000])
})

it('honors a Retry-After header when GitHub throttles a request', async () => {
  const statuses = [403, 429]
  let calls = 0
  const { options, waits } = mockedClient(async () => {
    const status = statuses[calls++]
    return status ? new Response(null, { status, headers: { 'retry-after': '90' } }) : viewerPage([])
  })
  assert.deepEqual(await fetchRecentPullRequests(testToken, options), [])
  assert.deepEqual(waits, [90_000, 90_000])
})

it('backs off for at least a minute when a secondary limit provides no wait time, then stops', async () => {
  let calls = 0
  const { options, waits } = mockedClient(async () => {
    calls += 1
    return Response.json({ message: 'You have exceeded a secondary rate limit.' }, { status: 403 })
  })
  await assert.rejects(fetchRecentPullRequests(testToken, options), /rate limit exceeded/)
  assert.deepEqual(waits, [60_000, 120_000, 240_000])
  assert.equal(calls, 4)
})

it('does not retry a permission failure without signs of throttling', async () => {
  const { options, waits } = mockedClient(async () =>
    Response.json({ message: 'Resource not accessible' }, { status: 403 }),
  )
  await assert.rejects(fetchRecentPullRequests(testToken, options), /HTTP 403/)
  assert.deepEqual(waits, [])
})

it('fails without retrying early if the rate-limit wait exceeds the cap', async () => {
  let calls = 0
  const { options, waits } = mockedClient(async () => {
    calls += 1
    return new Response(null, { status: 429, headers: { 'retry-after': '7200' } })
  })
  await assert.rejects(fetchRecentPullRequests(testToken, options), /exceeds the maximum wait/)
  assert.equal(calls, 1)
  assert.deepEqual(waits, [])
})
