import { useEffect, useRef, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { gsap, ScrollTrigger, prefersReducedMotion } from '../lib/gsap'
import { art, type ArtName } from '../stickers/art'

let topZ = 20

type Props = {
  /** Built-in art, or pass custom art as children. */
  name?: ArtName
  children?: ReactNode
  width: number
  rotate?: number
  drag?: boolean
  /** Slap onto the page when scrolled into view. */
  slap?: boolean
  delay?: number
  /** Tap (without dragging) opens this link. */
  href?: string
  label?: string
  className?: string
  style?: CSSProperties
}

/** Peelable sticker: drag it anywhere, it tilts with your speed and settles with a wobble. */
export function Sticker({ name, children, width, rotate = 0, drag = true, slap = false, delay = 0, href, label, className = '', style }: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const Art = name ? (art[name] as () => ReactElement) : null

  useEffect(() => {
    const el = ref.current!
    gsap.set(el, { rotation: rotate })
    const off: (() => void)[] = []

    if (slap && !prefersReducedMotion()) {
      gsap.set(el, { scale: 1.6, autoAlpha: 0, rotation: rotate - 18 })
      const st = ScrollTrigger.create({
        trigger: el,
        start: 'top 92%',
        once: true,
        onEnter: () => gsap.to(el, { scale: 1, autoAlpha: 1, rotation: rotate, duration: 0.55, delay, ease: 'back.out(2.2)' }),
      })
      off.push(() => st.kill())
    }

    if (drag) {
      let x = 0
      let y = 0
      let lx = 0
      let ly = 0
      let lt = 0
      let moved = 0
      let held = false
      const rotTo = gsap.quickTo(el, 'rotation', { duration: 0.35, ease: 'power3.out' })
      const down = (e: PointerEvent) => {
        held = true
        moved = 0
        lx = e.clientX
        ly = e.clientY
        lt = performance.now()
        el.setPointerCapture(e.pointerId)
        el.style.zIndex = String(++topZ)
        el.classList.add('is-held')
        gsap.to(el, { scale: 1.08, duration: 0.25, ease: 'power3.out', overwrite: 'auto' })
      }
      const move = (e: PointerEvent) => {
        if (!held) return
        const dx = e.clientX - lx
        const dy = e.clientY - ly
        const now = performance.now()
        const vx = dx / Math.max(1, now - lt)
        x += dx
        y += dy
        moved += Math.abs(dx) + Math.abs(dy)
        lx = e.clientX
        ly = e.clientY
        lt = now
        gsap.set(el, { x, y })
        rotTo(rotate + gsap.utils.clamp(-28, 28, vx * 22))
      }
      const up = () => {
        if (!held) return
        held = false
        el.classList.remove('is-held')
        gsap.to(el, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.45)' })
        if (moved < 5) {
          gsap.fromTo(el, { rotation: rotate - 10 }, { rotation: rotate, duration: 0.8, ease: 'elastic.out(1.2, 0.3)' })
          if (href) window.open(href, href.startsWith('mailto:') ? '_self' : '_blank', 'noopener')
        } else {
          gsap.to(el, { rotation: rotate + gsap.utils.random(-6, 6), duration: 0.9, ease: 'elastic.out(1, 0.35)' })
        }
      }
      el.addEventListener('pointerdown', down)
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      el.addEventListener('pointercancel', up)
      off.push(() => {
        el.removeEventListener('pointerdown', down)
        el.removeEventListener('pointermove', move)
        el.removeEventListener('pointerup', up)
        el.removeEventListener('pointercancel', up)
      })
    }
    return () => off.forEach((f) => f())
  }, [rotate, drag, slap, delay, href])

  return (
    <span className={`sticker-slot ${className}`} style={{ width, ...style }}>
      <span
        ref={ref}
        className={`sticker ${drag ? 'is-draggable' : ''} ${href ? 'is-link' : ''}`}
        role={href ? 'link' : undefined}
        aria-label={label}
        tabIndex={href ? 0 : undefined}
        onKeyDown={href ? (e) => e.key === 'Enter' && window.open(href, '_blank', 'noopener') : undefined}
      >
        {Art ? <Art /> : children}
      </span>
    </span>
  )
}
