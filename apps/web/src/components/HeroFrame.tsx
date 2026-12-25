import heroFrame from '../assets/pixel/hero-frame.png'
import heroPortrait from '../assets/pixel/hero-portrait.png'
import Sprite from './Sprite'

/** The ornate frame with the unknown developer inside. Size it with a width class. */
export default function HeroFrame({ className = '' }: { className?: string }) {
  return (
    <div className={`relative aspect-[88/114] ${className}`}>
      <Sprite
        src={heroPortrait}
        label="Portrait of an unknown hooded developer with a question mark for a face"
        className="absolute top-[22.81%] left-[17.05%] h-[57.89%] w-[65.91%]"
      />
      <Sprite src={heroFrame} className="absolute inset-0 size-full" />
    </div>
  )
}
