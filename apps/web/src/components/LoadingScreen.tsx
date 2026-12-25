import type { ReactNode } from 'react'
import HeroFrame from './HeroFrame'

/**
 * A dark room with a spotlight sweeping around until it finds the frame.
 * `fullscreen` covers the page; otherwise it fills its parent's width.
 */
export default function LoadingScreen({
  label,
  fullscreen = false,
  children,
}: {
  label: string
  fullscreen?: boolean
  children?: ReactNode
}) {
  return (
    <div className={`spot ${fullscreen ? 'fixed inset-0 z-50' : 'relative h-[70vh] min-h-96 w-full'}`}>
      <div className="spot-stage absolute inset-0 flex items-center justify-center">
        <HeroFrame className="w-[min(220px,34cqw)]" />
      </div>
      <div aria-hidden className="spot-light" />
      <div className="absolute inset-x-0 bottom-[7%] z-10 flex flex-col items-center gap-4 px-4 text-center">
        <p role="status" className="font-pixel text-[12px] leading-relaxed">
          {label}
        </p>
        {children}
      </div>
    </div>
  )
}
