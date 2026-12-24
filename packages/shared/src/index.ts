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

export interface ScoreResult {
  profile: Profile
  score: number
  tier: Tier
  roast: string
}

export interface LeaderboardEntry extends ScoreResult {
  rank: number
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
