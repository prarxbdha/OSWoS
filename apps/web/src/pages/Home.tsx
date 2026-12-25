import type { Scan, ScanStatus } from '@oswos/shared'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import rope from '../assets/pixel/rope.png'
import HeroFrame from '../components/HeroFrame'
import LoadingScreen from '../components/LoadingScreen'
import TierGallery from '../components/TierGallery'
import { fetchScan, isScanActive, scanFailure, startScan, type ScanFailure } from '../lib/scans'

const pollIntervalMs = 2_000
const usernamePattern = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

const statusMessage: Record<ScanStatus, string> = {
  pending: 'Scan queued.',
  running: 'Scan running…',
  done: 'Scan complete.',
  failed: 'Scan failed. Check the username and try again.',
}

const failureMessage: Record<ScanFailure, string> = {
  invalid: "That doesn't look like a GitHub username.",
  forbidden: 'The scan request was refused.',
  missing: 'This scan could not be found.',
  active: 'This profile is already being scanned. Try again in a moment.',
  limit: 'Scan limit reached for now. Try again later.',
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
  | { status: 'error'; reason: ScanFailure; username: string }
  | { status: 'tracking'; scan: Scan; username: string; retrying?: keyof typeof retryMessage }

/** Strips spaces and a leading @ from what was typed. */
function cleanUsername(value: string): string {
  return value.trim().replace(/^@/, '')
}

function ScanForm({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' })
  const navigate = useNavigate()
  const submitRequest = useRef<AbortController | null>(null)
  const [showLoader, setShowLoader] = useState(true)
  const submitting = submission.status === 'submitting'
  const scan = submission.status === 'tracking' ? submission.scan : null
  const activeScanId = scan && isScanActive(scan.status) ? scan.id : null
  const busy = submitting || activeScanId !== null
  const finishedFor = submission.status === 'tracking' && scan?.status === 'done' ? submission.username : null

  useEffect(() => () => submitRequest.current?.abort(), [])

  useEffect(() => {
    if (finishedFor) void navigate(`/result/github/${encodeURIComponent(finishedFor)}`)
  }, [finishedFor, navigate])

  useEffect(() => {
    if (activeScanId === null) return

    const scanId = activeScanId
    const controller = new AbortController()
    let timeout = window.setTimeout(() => void poll(), pollIntervalMs)

    async function poll() {
      try {
        const updated = await fetchScan(scanId, controller.signal)
        if (controller.signal.aborted) return

        setSubmission((current) =>
          current.status === 'tracking' ? { ...current, scan: updated, retrying: undefined } : current,
        )
        if (!isScanActive(updated.status)) return
      } catch (error) {
        if (controller.signal.aborted) return

        const reason = scanFailure(error)
        if (reason !== 'connection' && reason !== 'unavailable') {
          setSubmission((current) => ({
            status: 'error',
            reason,
            username: current.status === 'tracking' ? current.username : '',
          }))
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
  }, [activeScanId])

  async function submitScan(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    const username = cleanUsername(value)
    if (!usernamePattern.test(username)) {
      setSubmission({ status: 'error', reason: 'invalid', username })
      return
    }

    const controller = new AbortController()
    submitRequest.current = controller
    setSubmission({ status: 'submitting' })
    setShowLoader(true)
    try {
      const scan = await startScan(username, controller.signal)
      if (!controller.signal.aborted) setSubmission({ status: 'tracking', scan, username })
    } catch (error) {
      if (!controller.signal.aborted) {
        setSubmission({ status: 'error', reason: scanFailure(error), username })
      }
    } finally {
      submitRequest.current = null
    }
  }

  const loadingLabel =
    submission.status === 'tracking'
      ? submission.retrying
        ? retryMessage[submission.retrying]
        : scan?.status === 'running'
          ? `Searching for @${submission.username}…`
          : 'Scan queued…'
      : 'Sending…'

  return (
    <form
      onSubmit={(event) => void submitScan(event)}
      noValidate
      className="flex flex-col items-center gap-3"
    >
      <label htmlFor="github-username" className="max-w-sm leading-tight">
        Enter a GitHub username to scan its recent open-source pull requests.
      </label>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <div className="input-8">
          <span aria-hidden className="text-neon">
            @
          </span>
          <input
            id="github-username"
            name="username"
            value={value}
            onChange={(event) => {
              // The @ is already shown in front of the field.
              onChange(event.target.value.replace(/^@+/, ''))
              if (submission.status === 'error') setSubmission({ status: 'idle' })
            }}
            placeholder="octocat"
            maxLength={40}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy}
          />
        </div>
        <button type="submit" disabled={busy} className="btn-8">
          {submitting ? 'Sending…' : activeScanId ? 'Scanning…' : 'Scan'}
        </button>
      </div>
      <div role="status" className="text-sm empty:sr-only">
        {scan && (
          <p className={scan.status === 'failed' ? 'text-shame' : undefined}>{statusMessage[scan.status]}</p>
        )}
        {submission.status === 'tracking' && submission.retrying && (
          <p className="text-shame">{retryMessage[submission.retrying]}</p>
        )}
      </div>
      {busy && showLoader && (
        <LoadingScreen fullscreen label={loadingLabel}>
          <button type="button" onClick={() => setShowLoader(false)} className="btn-8 btn-8-sm btn-8-ghost">
            Keep browsing
          </button>
        </LoadingScreen>
      )}
      {submission.status === 'error' && (
        <p role="alert" className="text-sm text-shame">
          {failureMessage[submission.reason]}
          {(submission.reason === 'limit' || submission.reason === 'active') && submission.username && (
            <>
              {' '}
              <Link
                to={`/result/github/${encodeURIComponent(submission.username)}`}
                className="link-8 text-neon underline underline-offset-4"
              >
                See the latest score
              </Link>
            </>
          )}
        </p>
      )}
    </form>
  )
}

export default function Home() {
  const [username, setUsername] = useState('')
  const nameplate = cleanUsername(username)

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

          <div className="mx-auto flex w-full max-w-[352px] flex-col items-center [grid-area:frame]">
            <HeroFrame className="bob w-full" />
            <p aria-hidden className="plate-8 mt-3 max-w-full font-pixel text-[10px] leading-none">
              <span className="block truncate">{nameplate ? `@${nameplate}` : 'YOUR NAME HERE'}</span>
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 [grid-area:cta]">
            <ScanForm value={username} onChange={setUsername} />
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
