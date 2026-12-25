import { Link, NavLink } from 'react-router'
import { useAuth } from '../context/useAuth'

const links = [
  { to: '/wall', label: 'Wall of Shame' },
  { to: '/tiers', label: 'Tiers' },
]

export default function Navbar() {
  const { user, loading, signIn, logout } = useAuth()

  return (
    <header className="border-b-4 border-neon">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-4">
        <Link to="/" className="font-pixel text-[22px] leading-none">
          <span className="text-neon">OS</span>WoS
        </Link>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-lg">
          <ul className="flex gap-8">
            {links.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} className="link-8">
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
          {loading ? (
            <span className="blink text-sm">…</span>
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                {user.image && (
                  <img src={user.image} alt={user.githubUsername} className="h-7 w-7 border-2 border-neon" />
                )}
                <span className="text-sm">@{user.githubUsername}</span>
              </div>
              <button type="button" onClick={() => void logout()} className="btn-8 btn-8-sm btn-8-ghost">
                Sign out
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => void signIn()} className="btn-8 btn-8-sm">
              Sign in with GitHub
            </button>
          )}
        </div>
      </nav>
    </header>
  )
}
