import { useState } from 'react'
import { TIER_ART } from '../lib/tierArt'
import type { Tier } from '../types'
import Sprite from './Sprite'

// Inner portrait window of the 60x72 tier sprite frames (x: 13..46, y: 22..57).
const PORTRAIT_WINDOW_STYLE = {
  left: '21.67%',
  top: '30.56%',
  width: '56.67%',
  height: '50%',
}

export default function TierFrame({
  tier,
  avatarUrl,
  avatarAlt,
  className = 'w-60',
}: {
  tier: Tier
  avatarUrl?: string
  avatarAlt?: string
  className?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const art = TIER_ART[tier.id]
  if (!art) return null

  const showAvatar = !!avatarUrl && failedUrl !== avatarUrl

  return (
    <div className={`relative aspect-[60/72] max-w-full ${className}`}>
      <Sprite src={art.sheet} className="tier-art h-full w-full" />
      {showAvatar && (
        <img
          src={avatarUrl}
          alt={avatarAlt ?? ''}
          onError={() => setFailedUrl(avatarUrl)}
          style={PORTRAIT_WINDOW_STYLE}
          className="absolute border-2 border-black bg-black object-cover"
        />
      )}
    </div>
  )
}
