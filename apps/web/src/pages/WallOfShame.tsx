import type { LeaderboardResponse } from '@oswos/shared'
import { useEffect, useState } from 'react'
import LeaderboardTable from '../components/LeaderboardTable'

type LeaderboardState =
  { status: 'loading' | 'error' } | { status: 'ready'; entries: LeaderboardResponse['entries'] }

export default function WallOfShame() {
  const [state, setState] = useState<LeaderboardState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadLeaderboard() {
      try {
        const response = await fetch('/api/wall', { signal: controller.signal })
        if (!response.ok) throw new Error(`Leaderboard request failed (${response.status})`)

        const data = (await response.json()) as LeaderboardResponse
        if (!Array.isArray(data?.entries)) throw new Error('Invalid leaderboard response')
        if (!controller.signal.aborted) setState({ status: 'ready', entries: data.entries })
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' })
      }
    }

    void loadLeaderboard()
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-16">
      <h1 className="font-pixel text-2xl leading-normal sm:text-3xl">
        The <span className="text-neon">Wall</span>
      </h1>
      <p className="mt-4 mb-10 text-lg">Lowest scores first.</p>
      {state.status === 'loading' && (
        <p role="status" className="blink text-sm">
          Loading leaderboard…
        </p>
      )}
      {state.status === 'error' && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm text-shame">
            Could not load the leaderboard.
          </p>
          <button type="button" onClick={retry} className="btn-8 btn-8-sm btn-8-ghost">
            Try again
          </button>
        </div>
      )}
      {state.status === 'ready' &&
        (state.entries.length > 0 ? (
          <LeaderboardTable entries={state.entries} />
        ) : (
          <p role="status" className="text-sm">
            No scanned profiles yet
          </p>
        ))}
    </section>
  )
}
