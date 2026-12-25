import type { CSSProperties } from 'react'

/** A two-frame pixel sprite sheet that flips between its halves. Size it with classes. */
export default function Sprite({
  src,
  label,
  className = '',
  style,
}: {
  src: string
  label?: string
  className?: string
  style?: CSSProperties
}) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`sprite ${className}`}
      style={{ backgroundImage: `url(${src})`, ...style }}
    />
  )
}
