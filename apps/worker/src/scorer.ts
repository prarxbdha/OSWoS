import { tierForScore, type ScoreBreakdown, type ScoreMetrics, type Tier } from '@oswos/shared'
import type { GitHubPullRequestDetails } from './github.js'

export interface ComputedScore {
  score: number
  tier: Tier
  roast: string
  metrics: ScoreMetrics
}

const MAX_MERGE_RATE = 35
const MAX_REACH = 20
const MAX_SUBSTANCE = 20
const MAX_HYGIENE = 15
const MAX_REVIEW_RECEPTION = 10

const ZERO_PR_ROAST = 'Zero external pull requests. Default avatar energy.'

const TIER_ROASTS: Record<string, string[]> = {
  npc: ['Background character in their own career.', 'Even Dependabot opens more PRs.'],
  'tutorial-hell': ['Has cloned more repos than they have pushed.', 'Still on part 3 of 47.'],
  'slop-master': ['Every PR description starts with "Certainly!".', 'Code reviews are for the weak.'],
  'commit-farmer': ['365-day streak, 300 of them on the README.', 'Green squares, grey matter.'],
  'actual-dev': ['Annoyingly competent.', 'We checked twice. Unfortunately legit.'],
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function substanceFactor(linesChanged: number): number {
  if (linesChanged <= 0) return 0
  if (linesChanged < 10) return 0.2
  if (linesChanged < 50) return 0.6
  if (linesChanged <= 500) return 1
  if (linesChanged <= 1500) return 0.85
  return 0.55
}

function descriptionFactor(description: string | null | undefined): number {
  const length = (description ?? '').trim().length
  if (length === 0) return 0
  if (length < 20) return 0.25
  if (length <= 100) return 0.65
  return 1
}

function pickRoast(tierId: string, metrics: ScoreMetrics): string {
  if (metrics.prCount === 0) {
    return ZERO_PR_ROAST
  }

  if (metrics.tinyPrCount / metrics.prCount >= 0.6 && metrics.prCount >= 3) {
    return 'Bold career choice: farming single-line typo fixes across open source.'
  }

  if (metrics.emptyDescriptionCount / metrics.prCount >= 0.6 && metrics.prCount >= 3) {
    return 'Blank PR descriptions everywhere. Maintainers love a good mystery.'
  }

  if (metrics.changesRequestedReviews > metrics.approvedReviews && metrics.changesRequestedReviews >= 2) {
    return 'Reviewers keep requesting changes. Reading the diff first is allowed.'
  }

  const options = TIER_ROASTS[tierId] ?? ['No comment.']
  const seed = metrics.prCount * 31 + metrics.uniqueRepos * 7 + metrics.mergedCount * 13
  return options[seed % options.length]
}

export function scorePullRequests(
  pullRequests: GitHubPullRequestDetails[],
  username?: string | null,
): ComputedScore {
  const prCount = pullRequests.length
  if (prCount === 0) {
    const emptyMetrics: ScoreMetrics = {
      prCount: 0,
      mergedCount: 0,
      closedCount: 0,
      openCount: 0,
      uniqueRepos: 0,
      mergeRate: 0,
      avgLinesChanged: 0,
      tinyPrCount: 0,
      emptyDescriptionCount: 0,
      approvedReviews: 0,
      changesRequestedReviews: 0,
      breakdown: {
        mergeRate: 0,
        reach: 0,
        substance: 0,
        hygiene: 0,
        reviewReception: 0,
      },
    }
    const tier = tierForScore(0)
    return {
      score: 0,
      tier,
      roast: pickRoast(tier.id, emptyMetrics),
      metrics: emptyMetrics,
    }
  }

  const normalizedUser = username?.toLowerCase() ?? null
  const repos = new Set<string>()
  let mergedCount = 0
  let closedCount = 0
  let openCount = 0
  let totalLines = 0
  let tinyPrCount = 0
  let emptyDescriptionCount = 0
  let substanceSum = 0
  let hygieneSum = 0
  let approvedReviews = 0
  let changesRequestedReviews = 0
  let reviewScoreSum = 0
  let reviewCount = 0

  for (const pr of pullRequests) {
    repos.add(pr.repository.toLowerCase())

    if (pr.state === 'MERGED') mergedCount += 1
    else if (pr.state === 'CLOSED') closedCount += 1
    else openCount += 1

    const lines = Math.max(0, pr.additions) + Math.max(0, pr.deletions)
    totalLines += lines
    if (lines < 10) tinyPrCount += 1
    substanceSum += substanceFactor(lines)

    const desc = (pr.description ?? '').trim()
    if (desc.length === 0) emptyDescriptionCount += 1
    hygieneSum += descriptionFactor(desc)

    for (const review of pr.reviews) {
      const reviewer = review.author?.login?.toLowerCase() ?? null
      if (normalizedUser && reviewer === normalizedUser) continue
      if (review.state === 'PENDING') continue

      reviewCount += 1
      switch (review.state) {
        case 'APPROVED':
          approvedReviews += 1
          reviewScoreSum += 1
          break
        case 'COMMENTED':
          reviewScoreSum += 0.5
          break
        case 'CHANGES_REQUESTED':
          changesRequestedReviews += 1
          reviewScoreSum += 0.35
          break
        case 'DISMISSED':
          reviewScoreSum += 0.2
          break
      }
    }
  }

  const uniqueRepos = repos.size
  const decided = mergedCount + closedCount
  const mergeRate = decided > 0 ? mergedCount / decided : 0

  const mergePoints = decided > 0 ? MAX_MERGE_RATE * mergeRate * (0.6 + 0.4 * Math.min(1, decided / 5)) : 10
  const reachPoints = MAX_REACH * (0.6 * Math.min(1, uniqueRepos / 5) + 0.4 * Math.min(1, prCount / 15))
  const substancePoints = MAX_SUBSTANCE * (substanceSum / prCount)
  const hygienePoints = MAX_HYGIENE * (hygieneSum / prCount)
  const reviewPoints = reviewCount > 0 ? MAX_REVIEW_RECEPTION * (reviewScoreSum / reviewCount) : 5

  const rawTotal = mergePoints + reachPoints + substancePoints + hygienePoints + reviewPoints
  const score = clamp(Math.round(rawTotal), 0, 100)
  const tier = tierForScore(score)

  const breakdown: ScoreBreakdown = {
    mergeRate: Math.round(mergePoints),
    reach: Math.round(reachPoints),
    substance: Math.round(substancePoints),
    hygiene: Math.round(hygienePoints),
    reviewReception: Math.round(reviewPoints),
  }

  const metrics: ScoreMetrics = {
    prCount,
    mergedCount,
    closedCount,
    openCount,
    uniqueRepos,
    mergeRate: Math.round(mergeRate * 1000) / 1000,
    avgLinesChanged: Math.round(totalLines / prCount),
    tinyPrCount,
    emptyDescriptionCount,
    approvedReviews,
    changesRequestedReviews,
    breakdown,
  }

  return {
    score,
    tier,
    roast: pickRoast(tier.id, metrics),
    metrics,
  }
}
