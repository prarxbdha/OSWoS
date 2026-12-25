import type { Scan, ScanStatus } from '@oswos/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import heroFrame from '../assets/pixel/hero-frame.png'
import heroPortrait from '../assets/pixel/hero-portrait.png'
import rope from '../assets/pixel/rope.png'
import Sprite from '../components/Sprite'
import TierGallery from '../components/TierGallery'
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
      <p className="text-sm">
        Signed in as <span className="text-neon">@{username}</span>
      </p>
      <button
        type="button"
        onClick={() => void submitScan()}
        disabled={submitting || activeScanId !== null}
        className="btn-8"
      >
        {submitting ? 'Submitting…' : 'Scan me'}
      </button>
      <div role="status" className="text-sm empty:sr-only">
        {scan && <p>{statusMessage[scan.status]}</p>}
        {scan?.status === 'done' && (
          <Link
            to={`/result/github/${encodeURIComponent(username)}`}
            className="link-8 mt-2 inline-block text-neon underline underline-offset-4"
          >
            View your score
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
    <>
      <section className="wall border-b-4 border-neon">
        <div className="hero mx-auto grid max-w-6xl items-center gap-6 px-4 pt-10 pb-6 text-center">
          <h1 className="contents font-pixel text-xl leading-relaxed sm:text-2xl xl:text-[26px]">
            <span className="[grid-area:left]">
              Are you an <span className="text-neon">Actual Developer</span>
            </span>{' '}
            <span className="[grid-area:right]">
              or a <span className="text-shame">Professional Slop Master</span>
              <span className="blink">?</span>
            </span>
          </h1>

          <div className="bob mx-auto w-full max-w-[368px] [grid-area:frame]">
            <div className="relative aspect-[92/112]">
              <Sprite
                src={heroPortrait}
                label="Portrait of an unknown hooded developer with a question mark for a face"
                className="absolute top-[25.89%] left-[18.48%] h-[58.93%] w-[63.04%]"
              />
              <Sprite src={heroFrame} className="absolute inset-0 size-full" />
              <p className="absolute top-[87.5%] left-[22.83%] flex h-[7.14%] w-[54.35%] items-center justify-center font-pixel text-[10px] leading-none">
                <span className="truncate">{user ? `@${user.githubUsername}` : 'YOUR NAME HERE'}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-3 [grid-area:cta]">
            <p className="max-w-sm leading-tight">
              Sign in with GitHub to scan your recent open-source pull requests.
            </p>
            {loading ? (
              <p className="text-sm">Checking session…</p>
            ) : user ? (
              <ScanButton
                key={user.id}
                username={user.githubUsername}
                onSessionExpired={handleSessionExpired}
              />
            ) : (
              <>
                <button type="button" onClick={() => void signIn()} className="btn-8">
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
            <Link to="/wall" className="link-8 py-2 text-sm underline underline-offset-4">
              or browse the Wall of Shame
            </Link>
          </div>

          {(['ropel', 'roper'] as const).map((area) => (
            <img
              key={area}
              src={rope}
              alt=""
              width={336}
              height={184}
              style={{ gridArea: area }}
              className="pixelated relative z-10 -mb-14 hidden self-end justify-self-center lg:block"
            />
          ))}
        </div>
        <div className="floor h-16" />
      </section>

      <TierGallery />
    </>
  )
}
