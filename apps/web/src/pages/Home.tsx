import type { Scan } from '@oswos/shared'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/useAuth'
import { startScan } from '../lib/scans'

type Submission = { status: 'idle' | 'submitting' | 'error' } | { status: 'queued'; scan: Scan }

function ScanButton({ username }: { username: string }) {
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' })
  const submitting = submission.status === 'submitting'

  async function submitScan() {
    setSubmission({ status: 'submitting' })
    try {
      const scan = await startScan()
      setSubmission({ status: 'queued', scan })
    } catch {
      setSubmission({ status: 'error' })
    }
  }

  return (
    <>
      <p className="font-mono text-sm text-zinc-300">
        Signed in as <span className="text-neon">@{username}</span>
      </p>
      <button
        type="button"
        onClick={() => void submitScan()}
        disabled={submitting}
        className="rounded-lg bg-shame px-6 py-3 font-semibold text-white transition enabled:hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
      >
        {submitting ? 'Submitting…' : 'Scan me'}
      </button>
      <div role="status" className="empty:sr-only text-sm text-zinc-300">
        {submission.status === 'queued' ? 'Scan queued.' : null}
      </div>
      {submission.status === 'error' && (
        <p role="alert" className="text-sm text-shame">
          Could not start a scan. Try again.
        </p>
      )}
    </>
  )
}

export default function Home() {
  const { user, loading, error, signIn } = useAuth()

  return (
    <section className="flex flex-col items-center gap-8 py-24 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-neon">Open Source Wall of Shame</p>
      <h1 className="max-w-3xl text-5xl font-black leading-tight sm:text-6xl">
        Are you an <span className="text-neon">Actual Developer</span> or a{' '}
        <span className="text-shame">Professional Slop Master</span>?
      </h1>
      <p className="max-w-xl text-zinc-400">
        Sign in with GitHub to scan your recent open-source pull requests.
      </p>

      <div className="flex flex-col items-center gap-3">
        {loading ? (
          <p className="font-mono text-sm text-zinc-500">Checking session…</p>
        ) : user ? (
          <ScanButton key={user.id} username={user.githubUsername} />
        ) : (
          <button
            type="button"
            onClick={() => void signIn()}
            className="rounded-lg bg-neon px-6 py-3 font-semibold text-zinc-950 transition hover:opacity-90"
          >
            Sign in with GitHub
          </button>
        )}
        {error && <p className="text-sm text-shame">{error}</p>}
      </div>

      <Link
        to="/wall"
        className="text-sm text-zinc-500 underline-offset-4 hover:text-zinc-200 hover:underline"
      >
        or browse the Wall of Shame →
      </Link>
    </section>
  )
}
