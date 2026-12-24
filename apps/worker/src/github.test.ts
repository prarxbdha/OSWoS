import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fetchPullRequestPage } from './github.js'

const testToken = 'mock-oauth-token'
const lastPage = { hasNextPage: false, endCursor: null }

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
  const result = await fetchPullRequestPage(testToken, async (input, init) => {
    calls += 1
    assert.equal(input, 'https://api.github.com/graphql')
    assert.equal(init?.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${testToken}`)
    const { query } = JSON.parse(String(init.body)) as { query: string }
    assert.match(query, /viewer\s*\{/)
    assert.match(query, /pullRequests\(first: 30, orderBy: \{ field: CREATED_AT, direction: DESC \}\)/)
    assert.match(query, /owner\s*\{\s*id\s*\}/)
    assert.match(query, /description: body/)
    return Response.json({
      data: {
        viewer: { id: 'viewer-id', pullRequests: { nodes: [ownPr, pr, null, olderPr], pageInfo } },
      },
    })
  })

  assert.equal(calls, 1)
  assert.deepEqual(result, {
    pullRequests: [
      { ...pr, repository: 'upstream/project' },
      { ...olderPr, repository: 'upstream/project' },
    ],
    pageInfo,
  })
})

it('returns an empty page when GitHub returns no PR nodes', async () => {
  const result = await fetchPullRequestPage(testToken, async () =>
    Response.json({ data: { viewer: { id: 'viewer-id', pullRequests: { nodes: [], pageInfo: lastPage } } } }),
  )
  assert.deepEqual(result, { pullRequests: [], pageInfo: lastPage })
})

it('rejects HTTP failures without exposing the response body', async () => {
  await assert.rejects(
    fetchPullRequestPage(testToken, async () => new Response(testToken, { status: 401 })),
    { message: 'GitHub GraphQL returned HTTP 401' },
  )
})

it('rejects a successful HTTP response with GraphQL errors and partial data', async () => {
  await assert.rejects(
    fetchPullRequestPage(testToken, async () =>
      Response.json({
        data: { viewer: { id: 'viewer-id', pullRequests: { nodes: [pr], pageInfo: lastPage } } },
        errors: [{ message: testToken }],
      }),
    ),
    { message: 'GitHub GraphQL reported an error' },
  )
})

it('rejects invalid JSON and responses missing the PR connection', async () => {
  await assert.rejects(
    fetchPullRequestPage(testToken, async () => new Response('not JSON')),
    {
      message: 'GitHub GraphQL returned invalid JSON',
    },
  )
  await assert.rejects(
    fetchPullRequestPage(testToken, async () => Response.json({ data: { viewer: null } })),
    { message: 'GitHub GraphQL response is missing pull request data' },
  )
})

it('sanitizes transport errors', async () => {
  await assert.rejects(
    fetchPullRequestPage(testToken, async () => {
      throw new Error(testToken)
    }),
    { message: 'Could not reach GitHub GraphQL' },
  )
})
