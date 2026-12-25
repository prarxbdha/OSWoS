import type { Scan, ScanStatus } from '@oswos/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/useAuth'
import { fetchScan, isScanActive, scanFailure, startScan, type ScanFailure } from '../lib/scans'

const pollIntervalMs = 2_000

const statusMessage: Record<ScanStatus, string> = {
  pending: 'Scan queued.',
  running: 'Scan running…',
  done: 'Scan complete.',
  failed: 'Scan failed. You can try again.',
}

const sessionExpiredMessage = 'Your session expired. Sign in with GitHub again.'

const failureMessage: Record<ScanFailure, string> = {
  session: sessionExpiredMessage,
  forbidden: 'Access to the scan was denied.',
  missing: 'This scan could not be found.',
  active: 'You already have a scan in progress. Wait for it to finish before starting another.',
  limit: 'You reached your scan limit for the last 24 hours. Try again later.',
  unavailable: 'The scan service is temporarily unavailable. Try again in a moment.',
  connection: 'Could not confirm the scan. Check your connection and try again.',
  unexpected: 'The scan request could not be completed. Try again.',
}

const retryMessage = {
  connection: 'Lost connection while checking scan status. Retrying…',
  unavailable: 'The scan service is temporarily unavailable. Retrying…',
}

type Submission =
  | { status: 'idle' | 'submitting' }
  | { status: 'error'; reason: ScanFailure }
  | { status: 'tracking'; scan: Scan; retrying?: keyof typeof retryMessage }

function ScanButton({ username, onSessionExpired }: { username: string; onSessionExpired: () => void }) {
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' })
  const submitRequest = useRef<AbortController | null>(null)
  const submitting = submission.status === 'submitting'
  const scan = submission.status === 'tracking' ? submission.scan : null
  const activeScanId = scan && isScanActive(scan.status) ? scan.id : null

  useEffect(() => () => submitRequest.current?.abort(), [])

  useEffect(() => {
    if (activeScanId === null) return

    const scanId = activeScanId
    const controller = new AbortController()
    let timeout = window.setTimeout(() => void poll(), pollIntervalMs)

    async function poll() {
      try {
        const updated = await fetchScan(scanId, controller.signal)
        if (controller.signal.aborted) return

        setSubmission({ status: 'tracking', scan: updated })
        if (!isScanActive(updated.status)) return
      } catch (error) {
        if (controller.signal.aborted) return

        const reason = scanFailure(error)
        if (reason !== 'connection' && reason !== 'unavailable') {
          setSubmission({ status: 'error', reason })
          if (reason === 'session') onSessionExpired()
          return
        }

        setSubmission((current) =>
          current.status === 'tracking' ? { ...current, retrying: reason } : current,
        )
      }

      timeout = window.setTimeout(() => void poll(), pollIntervalMs)
    }

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [activeScanId, onSessionExpired])

  async function submitScan() {
    const controller = new AbortController()
    submitRequest.current = controller
    setSubmission({ status: 'submitting' })
    try {
      const scan = await startScan(controller.signal)
      if (!controller.signal.aborted) setSubmission({ status: 'tracking', scan })
    } catch (error) {
      if (controller.signal.aborted) return

      const reason = scanFailure(error)
      setSubmission({ status: 'error', reason })
      if (reason === 'session') onSessionExpired()
    } finally {
      submitRequest.current = null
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
        {scan?.status === 'done' && (
          <Link
            to={`/result/github/${encodeURIComponent(username)}`}
            className="mt-2 inline-block font-mono text-sm text-neon underline-offset-4 hover:underline"
          >
            View your score →
          </Link>
        )}
        {submission.status === 'tracking' && submission.retrying && (
          <p className="text-shame">{retryMessage[submission.retrying]}</p>
        )}
      </div>
      {submission.status === 'error' && (
        <p role="alert" className="text-sm text-shame">
          {failureMessage[submission.reason]}
        </p>
      )}
    </>
  )
}

export default function Home() {
  const { user, loading, error, signIn, refresh } = useAuth()
  const [sessionExpired, setSessionExpired] = useState(false)

  const handleSessionExpired = useCallback(() => {
    setSessionExpired(true)
    void refresh()
  }, [refresh])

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
          <ScanButton key={user.id} username={user.githubUsername} onSessionExpired={handleSessionExpired} />
        ) : (
          <>
            <button
              type="button"
              onClick={() => void signIn()}
              className="rounded-lg bg-neon px-6 py-3 font-semibold text-zinc-950 transition hover:opacity-90"
            >
              Sign in with GitHub
            </button>
            {sessionExpired && (
              <p role="alert" className="text-sm text-shame">
                {sessionExpiredMessage}
              </p>
            )}
          </>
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
