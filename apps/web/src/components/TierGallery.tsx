import type { CSSProperties } from 'react'
import { TIER_ART, tierColor } from '../lib/tierArt'
import { TIERS } from '../lib/tiers'
import TierFrame from './TierFrame'

export default function TierGallery({ heading: Heading = 'h2' }: { heading?: 'h1' | 'h2' }) {
  return (
    <section className="mx-auto w-full max-w-[1344px] px-4 py-20 text-center">
      <Heading className="font-pixel text-2xl leading-normal text-neon sm:text-3xl">Tiers</Heading>
      <p className="mt-4 text-lg">Every profile lands in exactly one of these.</p>

      <div className="mt-12">
        <div aria-hidden className="flex gap-1 border-4 border-white p-1">
          {TIERS.map((t) => (
            <div
              key={t.id}
              className="h-5"
              style={{ flex: t.max - t.min + 1, backgroundColor: tierColor(t) }}
            />
          ))}
        </div>
        <div className="mt-3 flex justify-between font-pixel text-[14px]">
          <span>{TIERS[0].min}</span>
          <span className="text-neon">{TIERS[TIERS.length - 1].max}</span>
        </div>
      </div>

      <ul className="mt-12 flex flex-wrap justify-center gap-x-2 gap-y-12 xl:gap-x-4">
        {TIERS.map((t, i) => (
          <li
            key={t.id}
            className="tier-card flex w-48 flex-col items-center gap-3 xl:w-60"
            style={{ '--i': i } as CSSProperties}
          >
            <TierFrame tier={t} className="w-[180px] xl:w-60" />
            <span className="text-lg leading-none">
              {t.min}–{t.max}
            </span>
            <h3 className="max-w-56 font-pixel text-[15px] leading-relaxed" style={{ color: tierColor(t) }}>
              {t.name}
            </h3>
            {TIER_ART[t.id] && <p className="max-w-56 text-lg">“{TIER_ART[t.id].tagline}”</p>}
            <p className="max-w-56 text-zinc-400">{t.description}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
