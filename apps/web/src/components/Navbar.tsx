import { Link, NavLink } from 'react-router'

const links = [
  { to: '/wall', label: 'Wall of Shame' },
  { to: '/tiers', label: 'Tiers' },
]

export default function Navbar() {
  return (
    <header className="border-b-4 border-neon">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-4">
        <Link to="/" className="font-pixel text-[13px] leading-relaxed sm:text-[16px]">
          <span className="text-neon">Open Source</span> Wall of Shame
        </Link>
        <ul className="flex gap-8 text-lg">
          {links.map((l) => (
            <li key={l.to}>
              <NavLink to={l.to} className="link-8">
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}
