import type { Scan, ScanStatus } from '@oswos/shared'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/useAuth'
import { fetchScan, isScanActive, startScan } from '../lib/scans'

const pollIntervalMs = 2_000
const statusRequestTimeoutMs = 10_000

const statusMessage: Record<ScanStatus, string> = {
  pending: 'Scan queued.',
  running: 'Scan running…',
  done: 'Scan complete.',
  failed: 'Scan failed. You can try again.',
}

type Submission =
  { status: 'idle' | 'submitting' | 'error' } | { status: 'tracking'; scan: Scan; refreshFailed: boolean }

function ScanButton({ username }: { username: string }) {
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' })
  const submitting = submission.status === 'submitting'
  const scan = submission.status === 'tracking' ? submission.scan : null
  const activeScanId = scan && isScanActive(scan.status) ? scan.id : null

  useEffect(() => {
    if (activeScanId === null) return

    const scanId = activeScanId
    const controller = new AbortController()
    let timeout = window.setTimeout(() => void poll(), pollIntervalMs)

    async function poll() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(statusRequestTimeoutMs)])
        const updated = await fetchScan(scanId, signal)
        if (controller.signal.aborted) return

        setSubmission({ status: 'tracking', scan: updated, refreshFailed: false })
        if (!isScanActive(updated.status)) return
      } catch {
        if (controller.signal.aborted) return

        setSubmission((current) =>
          current.status === 'tracking' ? { ...current, refreshFailed: true } : current,
        )
      }

      timeout = window.setTimeout(() => void poll(), pollIntervalMs)
    }

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [activeScanId])

  async function submitScan() {
    setSubmission({ status: 'submitting' })
    try {
      const scan = await startScan()
      setSubmission({ status: 'tracking', scan, refreshFailed: false })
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
        disabled={submitting || activeScanId !== null}
        className="rounded-lg bg-shame px-6 py-3 font-semibold text-white transition enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? 'Submitting…' : 'Scan me'}
      </button>
      <div role="status" className="empty:sr-only text-sm text-zinc-300">
        {scan && <p>{statusMessage[scan.status]}</p>}
        {submission.status === 'tracking' && submission.refreshFailed && (
          <p className="text-shame">Could not refresh scan status. Retrying…</p>
        )}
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
