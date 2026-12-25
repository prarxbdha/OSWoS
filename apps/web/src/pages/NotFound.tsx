import { Link } from 'react-router'

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-24 text-center">
      <p className="font-pixel text-6xl text-shame">404</p>
      <p>This page is as empty as an NPC's commit history.</p>
      <Link to="/" className="btn-8">
        Go home
      </Link>
    </section>
  )
}
