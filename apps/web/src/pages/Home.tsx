import { Link, useNavigate } from 'react-router'
import { useAuth } from '../context/useAuth'

export default function Home() {
  const { user, loading, error, signIn } = useAuth()
  const navigate = useNavigate()

  return (
    <section className="flex flex-col items-center gap-8 py-24 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-neon">Open Source Wall of Shame</p>
      <h1 className="max-w-3xl text-5xl font-black leading-tight sm:text-6xl">
        Are you an <span className="text-neon">Actual Developer</span> or a{' '}
        <span className="text-shame">Professional Slop Master</span>?
      </h1>
      <p className="max-w-xl text-zinc-400">
        Sign in with GitHub to get scored 0–100 and assigned a rank. No appeals.
      </p>

      <div className="flex flex-col items-center gap-3">
        {loading ? (
          <p className="font-mono text-sm text-zinc-500">Checking session…</p>
        ) : user ? (
          <>
            <p className="font-mono text-sm text-zinc-300">
              Signed in as <span className="text-neon">@{user.githubUsername}</span>
            </p>
            <button
              type="button"
              onClick={() => navigate(`/result/github/${encodeURIComponent(user.githubUsername)}`)}
              className="rounded-lg bg-shame px-6 py-3 font-semibold text-white transition hover:opacity-90"
            >
              Scan me
            </button>
          </>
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
