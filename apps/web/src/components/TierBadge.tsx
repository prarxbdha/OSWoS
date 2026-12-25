import type { Tier } from '../types'

export default function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span
      className="inline-block border-2 px-3 py-2 font-pixel text-[10px] leading-normal uppercase"
      style={{ color: tier.color, borderColor: tier.color }}
    >
      {tier.name}
    </span>
  )
}
