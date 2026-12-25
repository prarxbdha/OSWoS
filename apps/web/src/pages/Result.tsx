import type { StoredScoreResult } from '@oswos/shared'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import ScoreCard from '../components/ScoreCard'
import { fetchGitHubScore, getScore } from '../lib/score'
import type { Platform, ScoreResult } from '../types'

function isPlatform(p: string | undefined): p is Platform {
  return p === 'github' || p === 'linkedin'
}

type ResultState =
  | { status: 'loading'; key: string }
  | { status: 'ready'; key: string; result: ScoreResult | StoredScoreResult }
  | { status: 'not-found'; key: string }
  | { status: 'error'; key: string }

export default function Result() {
  const { platform, username } = useParams()
  const valid = isPlatform(platform) && !!username
  const routeKey = valid ? `${platform}:${username.toLowerCase()}` : ''
  const [state, setState] = useState<ResultState>({ status: 'loading', key: '' })

  useEffect(() => {
    if (!isPlatform(platform) || !username) return
    const key = `${platform}:${username.toLowerCase()}`
    const controller = new AbortController()

    if (platform === 'github') {
      fetchGitHubScore(username, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return
          setState(result ? { status: 'ready', key, result } : { status: 'not-found', key })
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setState({ status: 'error', key })
          }
        })
    } else {
      getScore({ platform, username }).then((result) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', key, result })
        }
      })
    }

    return () => {
      controller.abort()
    }
  }, [platform, username])

  const current = state.key === routeKey ? state : { status: 'loading' as const, key: routeKey }

  return (
    <section className="flex flex-col items-center gap-8 py-16">
      {!valid ? (
        <p className="text-shame">Unknown platform. Only GitHub and LinkedIn are supported.</p>
      ) : current.status === 'ready' ? (
        <ScoreCard result={current.result} />
      ) : current.status === 'not-found' ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-zinc-200">No completed scan found for @{username} yet.</p>
          <p className="text-sm text-zinc-500">Sign in and run a scan from the home page first.</p>
        </div>
      ) : current.status === 'error' ? (
        <p className="text-shame">Could not load the score right now. Try again shortly.</p>
      ) : (
        <div className="flex flex-col items-center gap-4 py-16">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-line border-t-shame" />
          <p className="font-mono text-sm text-zinc-400">Judging @{username}…</p>
        </div>
      )}
      <Link to="/" className="text-sm text-zinc-500 hover:text-zinc-200">
        ← Back home
      </Link>
    </section>
  )
}
