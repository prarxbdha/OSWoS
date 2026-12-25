import type { ScoreResultResponse, StoredScoreResult } from '@oswos/shared'
import type { Profile, ScoreResult } from '../types'
import { tierForScore } from './tiers'

export async function fetchGitHubScore(
  username: string,
  signal?: AbortSignal,
): Promise<StoredScoreResult | null> {
  const res = await fetch(`/api/results/github/${encodeURIComponent(username)}`, {
    credentials: 'include',
    signal,
  })

  if (res.status === 404) {
    return null
  }

  if (!res.ok) {
    throw new Error(`Failed to load score (${res.status})`)
  }

  const data = (await res.json()) as ScoreResultResponse
  return data.result
}

const ROASTS: Record<string, string[]> = {
  npc: ['Default avatar energy.', 'Background character in their own career.'],
  'tutorial-hell': ['Has cloned more repos than they have pushed.', 'Still on part 3 of 47.'],
  'slop-master': ['Every PR description starts with "Certainly!".', 'Code reviews are for the weak.'],
  'commit-farmer': ['365-day streak, 300 of them on the README.', 'Green squares, grey matter.'],
  'actual-dev': ['Annoyingly competent.', 'We checked twice. Unfortunately legit.'],
}

function hash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * MOCK scorer for non-GitHub profiles until real scoring exists for them.
 */
export async function getScore(profile: Profile): Promise<ScoreResult> {
  await new Promise((r) => setTimeout(r, 1000))
  const h = hash(`${profile.platform}:${profile.username.toLowerCase()}`)
  const score = h % 101
  const tier = tierForScore(score)
  const options = ROASTS[tier.id] ?? ['No comment.']
  return { profile, score, tier, roast: options[h % options.length] }
}
