import type { ScoreMetrics } from '@oswos/shared'
import type { ScoreResult } from '../types'
import TierBadge from './TierBadge'

const BREAKDOWN_LABELS: { key: keyof ScoreMetrics['breakdown']; label: string; max: number }[] = [
  { key: 'mergeRate', label: 'Merge rate', max: 35 },
  { key: 'reach', label: 'Reach & volume', max: 20 },
  { key: 'substance', label: 'Code substance', max: 20 },
  { key: 'hygiene', label: 'PR hygiene', max: 15 },
  { key: 'reviewReception', label: 'Review reception', max: 10 },
]

export default function ScoreCard({ result }: { result: ScoreResult & { metrics?: ScoreMetrics } }) {
  const { profile, score, tier, roast, metrics } = result
  return (
    <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-8 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">{profile.platform}</p>
      <h2 className="mt-1 text-2xl font-bold">@{profile.username}</h2>

      <div className="my-6 font-mono text-7xl font-black" style={{ color: tier.color }}>
        {score}
        <span className="text-2xl text-zinc-600">/100</span>
      </div>

      <div className="mx-auto mb-6 h-2 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full" style={{ width: `${score}%`, backgroundColor: tier.color }} />
      </div>

      <TierBadge tier={tier} />
      <p className="mt-4 text-zinc-300 italic">“{roast}”</p>
      <p className="mt-2 text-sm text-zinc-500">{tier.description}</p>

      {metrics && (
        <div className="mt-6 border-t border-line pt-5 text-left">
          <div className="mb-4 flex justify-between font-mono text-xs text-zinc-400">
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
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-zinc-400">{label}</span>
                    <span className="text-zinc-200">
                      {value}/{max}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: tier.color }}
                    />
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
