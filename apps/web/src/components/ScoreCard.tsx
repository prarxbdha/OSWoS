import { tierColor } from '../lib/tierArt'
import type { ScoreMetrics } from '@oswos/shared'
import type { ScoreResult } from '../types'
import TierBadge from './TierBadge'
import TierFrame from './TierFrame'

const BREAKDOWN_LABELS: { key: keyof ScoreMetrics['breakdown']; label: string; max: number }[] = [
  { key: 'mergeRate', label: 'Merge rate', max: 35 },
  { key: 'reach', label: 'Reach & volume', max: 20 },
  { key: 'substance', label: 'Code substance', max: 20 },
  { key: 'hygiene', label: 'PR hygiene', max: 15 },
  { key: 'reviewReception', label: 'Review reception', max: 10 },
]

export default function ScoreCard({ result }: { result: ScoreResult & { metrics?: ScoreMetrics } }) {
  const { profile, score, tier, roast, metrics } = result
  const avatarUrl =
    profile.platform === 'github'
      ? `https://github.com/${encodeURIComponent(profile.username)}.png?size=240`
      : undefined

  return (
    <div className="flex w-full max-w-md flex-col items-center border-4 border-neon bg-black p-8 text-center">
      <TierFrame tier={tier} avatarUrl={avatarUrl} avatarAlt={`@${profile.username} avatar`} />
      <p className="mt-4 text-sm uppercase">{profile.platform}</p>
      <h2 className="mt-2 font-pixel text-base leading-normal break-all">@{profile.username}</h2>

      <div className="my-6 font-pixel text-6xl" style={{ color: tierColor(tier) }}>
        {score}
        <span className="text-lg text-zinc-400">/100</span>
      </div>

      <div className="mb-6 h-5 w-full border-4 border-white p-0.5">
        <div className="h-full" style={{ width: `${score}%`, backgroundColor: tierColor(tier) }} />
      </div>

      <TierBadge tier={tier} />
      <p className="mt-4 text-lg">“{roast}”</p>
      <p className="mt-2 text-sm text-zinc-400">{tier.description}</p>

      {metrics && (
        <div className="mt-6 w-full border-t-4 border-moss pt-5 text-left">
          <div className="mb-4 flex justify-between text-sm">
            <span>{metrics.prCount} PRs</span>
            <span>{metrics.mergedCount} merged</span>
            <span>{metrics.uniqueRepos} repos</span>
          </div>
          <ul className="space-y-2.5">
            {BREAKDOWN_LABELS.map(({ key, label, max }) => {
              const value = metrics.breakdown[key]
              const pct = Math.max(0, Math.min(100, (value / max) * 100))
              return (
                <li key={key} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>{label}</span>
                    <span className="text-neon">
                      {value}/{max}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-panel">
                    <div className="h-full" style={{ width: `${pct}%`, backgroundColor: tierColor(tier) }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
