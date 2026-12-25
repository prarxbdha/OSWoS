import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GitHubPullRequestDetails } from './github.js'
import { scorePullRequests } from './scorer.js'

function makePr(overrides: Partial<GitHubPullRequestDetails> = {}): GitHubPullRequestDetails {
  return {
    githubId: 'PR_1',
    repository: 'org/repo',
    number: 1,
    title: 'Improve parser performance',
    url: 'https://github.com/org/repo/pull/1',
    state: 'MERGED',
    description:
      'Refactored the tokenizer loop to avoid allocating intermediate arrays on every pass and added unit tests covering edge cases.',
    additions: 120,
    deletions: 45,
    changedFiles: 4,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    closedAt: '2026-12-02T10:00:00Z',
    mergedAt: '2026-12-02T10:00:00Z',
    reviews: [],
    comments: [],
    ...overrides,
  }
}

describe('scorePullRequests', () => {
  it('returns 0 and NPC tier when there are no external PRs', () => {
    const result = scorePullRequests([], 'octocat')
    assert.equal(result.score, 0)
    assert.equal(result.tier.id, 'npc')
    assert.equal(result.metrics.prCount, 0)
    assert.equal(result.metrics.uniqueRepos, 0)
    assert.match(result.roast, /Zero external pull requests/)
  })

  it('gives a high Actual Developer score for strong merged PRs across repos with approvals', () => {
    const prs = Array.from({ length: 15 }, (_, index) =>
      makePr({
        githubId: `PR_${index}`,
        repository: `org-${index % 6}/repo-${index % 6}`,
        number: index + 1,
        reviews: [
          {
            id: `REV_${index}`,
            author: { login: 'maintainer' },
            body: 'LGTM',
            state: 'APPROVED',
            submittedAt: '2026-12-02T10:00:00Z',
            comments: [],
          },
        ],
      }),
    )

    const result = scorePullRequests(prs, 'octocat')
    assert.equal(result.score, 100)
    assert.equal(result.tier.id, 'actual-dev')
    assert.equal(result.metrics.mergedCount, 15)
    assert.equal(result.metrics.uniqueRepos, 6)
    assert.equal(result.metrics.approvedReviews, 15)
    assert.deepEqual(result.metrics.breakdown, {
      mergeRate: 35,
      reach: 20,
      substance: 20,
      hygiene: 15,
      reviewReception: 10,
    })
  })

  it('penalizes tiny PRs with empty descriptions and closed unmerged state', () => {
    const prs = Array.from({ length: 5 }, (_, index) =>
      makePr({
        githubId: `PR_tiny_${index}`,
        repository: 'org/docs',
        state: 'CLOSED',
        mergedAt: null,
        description: '',
        additions: 1,
        deletions: 1,
      }),
    )

    const result = scorePullRequests(prs, 'octocat')
    assert.ok(result.score <= 25, `Expected low score, got ${result.score}`)
    assert.equal(result.metrics.tinyPrCount, 5)
    assert.equal(result.metrics.emptyDescriptionCount, 5)
    assert.equal(result.metrics.mergedCount, 0)
    assert.equal(result.metrics.closedCount, 5)
    assert.match(result.roast, /typo fixes/)
  })

  it('ignores self-reviews and pending reviews when computing review reception', () => {
    const pr = makePr({
      reviews: [
        {
          id: 'R_self',
          author: { login: 'OctoCat' },
          body: 'Looks good to me!',
          state: 'APPROVED',
          submittedAt: '2026-12-02T10:00:00Z',
          comments: [],
        },
        {
          id: 'R_pending',
          author: { login: 'maintainer' },
          body: 'Draft',
          state: 'PENDING',
          submittedAt: null,
          comments: [],
        },
      ],
    })

    const result = scorePullRequests([pr], 'octocat')
    assert.equal(result.metrics.approvedReviews, 0)
    assert.equal(result.metrics.changesRequestedReviews, 0)
    // Neutral review reception (5/10) when no external submitted reviews exist.
    assert.equal(result.metrics.breakdown.reviewReception, 5)
  })

  it('handles all-open PRs without dividing by zero', () => {
    const pr = makePr({ state: 'OPEN', closedAt: null, mergedAt: null })
    const result = scorePullRequests([pr], 'octocat')
    assert.ok(result.score >= 0 && result.score <= 100)
    assert.equal(result.metrics.openCount, 1)
    assert.equal(result.metrics.mergeRate, 0)
    assert.equal(result.metrics.breakdown.mergeRate, 10)
  })

  it('roasts when reviewers repeatedly request changes', () => {
    const prs = Array.from({ length: 3 }, (_, index) =>
      makePr({
        githubId: `PR_cr_${index}`,
        reviews: [
          {
            id: `REV_cr_${index}`,
            author: { login: 'maintainer' },
            body: 'Needs rework',
            state: 'CHANGES_REQUESTED',
            submittedAt: '2026-12-02T10:00:00Z',
            comments: [],
          },
        ],
      }),
    )

    const result = scorePullRequests(prs, 'octocat')
    assert.equal(result.metrics.changesRequestedReviews, 3)
    assert.match(result.roast, /requesting changes/)
  })
})
