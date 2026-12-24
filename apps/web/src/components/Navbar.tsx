import { Link, NavLink } from 'react-router'
import { useAuth } from '../context/useAuth'

const links = [
  { to: '/wall', label: 'Wall of Shame' },
  { to: '/tiers', label: 'Tiers' },
]

export default function Navbar() {
  const { user, loading, signIn, logout } = useAuth()

  return (
    <header className="border-b border-line">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Link to="/" className="font-mono text-lg font-bold tracking-tight">
          <span className="text-shame">OS</span>WoS
        </Link>
        <div className="flex items-center gap-6 text-sm">
          <ul className="flex gap-6">
            {links.map((l) => (
              <li key={l.to}>
                <NavLink
                  to={l.to}
                  className={({ isActive }) =>
                    isActive ? 'text-neon' : 'text-zinc-400 transition hover:text-zinc-100'
                  }
                >
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
          {loading ? (
            <span className="font-mono text-xs text-zinc-500">…</span>
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                {user.image && (
                  <img
                    src={user.image}
                    alt={user.githubUsername}
                    className="h-6 w-6 rounded-full border border-line"
                  />
                )}
                <span className="font-mono text-xs text-zinc-200">@{user.githubUsername}</span>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              className="rounded-md bg-neon px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:opacity-90"
            >
              Sign in with GitHub
            </button>
          )}
        </div>
      </nav>
    </header>
  )
}
