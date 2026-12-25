export type Platform = 'github' | 'linkedin'

export interface Profile {
  platform: Platform
  username: string
}

export interface Tier {
  id: string
  name: string
  min: number
  max: number
  color: string
  description: string
}

export const TIERS: Tier[] = [
  {
    id: 'npc',
    name: 'NPC',
    min: 0,
    max: 20,
    color: '#71717a',
    description: 'Exists. Has a profile picture. That is the whole story.',
  },
  {
    id: 'tutorial-hell',
    name: 'Tutorial Hell Resident',
    min: 21,
    max: 40,
    color: '#f97316',
    description: 'Seventeen todo apps, zero of them finished.',
  },
  {
    id: 'slop-master',
    name: 'Professional Slop Master',
    min: 41,
    max: 60,
    color: '#ff3b5c',
    description: 'Ships fast, reads never. "Generated with AI" in every commit.',
  },
  {
    id: 'commit-farmer',
    name: 'Commit Farmer',
    min: 61,
    max: 80,
    color: '#eab308',
    description: 'A perfectly green contribution graph, mostly README typo fixes.',
  },
  {
    id: 'actual-dev',
    name: 'Actual Developer',
    min: 81,
    max: 100,
    color: '#b6ff3b',
    description: 'Real code, real users, real issues closed. Suspicious.',
  },
]

export function tierForScore(score: number): Tier {
  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  return TIERS.find((t) => clamped >= t.min && clamped <= t.max) ?? TIERS[0]
}

export interface ScoreBreakdown {
  mergeRate: number
  reach: number
  substance: number
  hygiene: number
  reviewReception: number
}

export interface ScoreMetrics {
  prCount: number
  mergedCount: number
  closedCount: number
  openCount: number
  uniqueRepos: number
  mergeRate: number
  avgLinesChanged: number
  tinyPrCount: number
  emptyDescriptionCount: number
  approvedReviews: number
  changesRequestedReviews: number
  breakdown: ScoreBreakdown
}

export interface ScoreResult {
  profile: Profile
  score: number
  tier: Tier
  roast: string
}

export interface StoredScoreResult extends ScoreResult {
  scanId: string
  scoredAt: string
  metrics: ScoreMetrics
}

export interface ScoreResultResponse {
  result: StoredScoreResult
}

export interface LeaderboardEntry extends ScoreResult {
  rank: number
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[]
}

export interface HealthResponse {
  status: 'ok' | 'error'
  db: 'up' | 'down'
  timestamp: string
}

export interface AuthUser {
  id: string
  githubId: number
  githubUsername: string
  name: string
  image: string | null
}

export interface MeResponse {
  user: AuthUser
}

export type ScanStatus = 'pending' | 'running' | 'done' | 'failed'

export interface Scan {
  id: string
  status: ScanStatus
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface ScanResponse {
  scan: Scan
}

export const SCAN_QUEUE_NAME = 'oswos-pr-ingestion'
export const SCAN_JOB_NAME = 'scan-user'

export interface ScanJobData {
  scanId: string
  userId: string
}
