import { tierColor } from '../lib/tierArt'
import { Link } from 'react-router'
import type { LeaderboardEntry } from '../types'
import TierBadge from './TierBadge'

export default function LeaderboardTable({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <div className="overflow-x-auto border-4 border-neon">
      <table className="w-full text-left text-sm">
        <thead className="bg-panel font-pixel text-[10px] text-neon uppercase">
          <tr>
            <th className="px-4 py-3">#</th>
            <th className="px-4 py-3">Profile</th>
            <th className="px-4 py-3">Score</th>
            <th className="px-4 py-3">Tier</th>
            <th className="hidden px-4 py-3 md:table-cell">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={`${e.profile.platform}:${e.profile.username}`} className="border-t-2 border-moss">
              <td className="px-4 py-3 text-zinc-400">{e.rank}</td>
              <td className="px-4 py-3 whitespace-nowrap">
                <Link to={`/result/${e.profile.platform}/${e.profile.username}`} className="link-8">
                  @{e.profile.username}
                </Link>
                <span className="ml-2 text-xs text-zinc-400">{e.profile.platform}</span>
              </td>
              <td className="px-4 py-3 font-pixel text-[14px]" style={{ color: tierColor(e.tier) }}>
                {e.score}
              </td>
              <td className="px-4 py-3">
                <TierBadge tier={e.tier} />
              </td>
              <td className="hidden px-4 py-3 md:table-cell">{e.roast}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
