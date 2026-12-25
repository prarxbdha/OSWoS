import { TIER_ART } from '../lib/tierArt'
import type { Tier } from '../types'
import Sprite from './Sprite'

export default function TierFrame({ tier, className = 'w-60' }: { tier: Tier; className?: string }) {
  const art = TIER_ART[tier.id]
  if (!art) return null
  return <Sprite src={art.sheet} className={`tier-art aspect-[60/72] max-w-full ${className}`} />
}
