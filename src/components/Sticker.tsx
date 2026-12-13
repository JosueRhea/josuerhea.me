import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { prefersReducedMotion } from '../lib/smooth'

let topZ = 20

type Props = {
  children: ReactNode
  width: number
  rotate: number
  delay: number
  href: string
  label: string
}

/** A native link that can also be picked up and moved around the desk. */
export function Sticker({ children, width, rotate, delay, href, label }: Props) {
  const ref = useRef<HTMLAnchorElement>(null)
  const drag = useRef({ x: 0, y: 0, lastX: 0, lastY: 0, distance: 0 })

  useEffect(() => {
    const el = ref.current!
    if (prefersReducedMotion()) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      el.animate(
        [
          { scale: '1.55', opacity: 0, rotate: rotate - 18 + 'deg' },
          { scale: '.93', opacity: 1, offset: 0.7 },
          { scale: '1', opacity: 1, rotate: rotate + 'deg' },
        ],
        { duration: 470, delay: delay * 1000, easing: 'ease-out', fill: 'backwards' },
      )
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [rotate, delay])

  return (
    <span className="sticker-slot" style={{ width }}>
      <a
        ref={ref}
        href={href}
        target={href.startsWith('mailto:') ? undefined : '_blank'}
        rel="noopener"
        aria-label={label}
        draggable={false}
        className="sticker"
        style={{ '--tilt': rotate + 'deg' } as CSSProperties}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          const s = drag.current
          s.distance = 0
          s.lastX = e.clientX
          s.lastY = e.clientY
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          el.style.zIndex = String(++topZ)
          el.classList.add('is-held')
        }}
        onPointerMove={(e) => {
          const el = e.currentTarget
          if (!el.hasPointerCapture(e.pointerId)) return
          const s = drag.current
          const dx = e.clientX - s.lastX,
            dy = e.clientY - s.lastY
          s.distance += Math.hypot(dx, dy)
          s.lastX = e.clientX
          s.lastY = e.clientY
          s.x += dx
          s.y += dy
          el.style.translate = s.x + 'px ' + s.y + 'px'
          el.style.rotate = rotate + Math.min(22, Math.max(-22, dx)) + 'deg'
        }}
        onLostPointerCapture={(e) => {
          e.currentTarget.style.removeProperty('rotate')
          e.currentTarget.classList.remove('is-held')
        }}
        onClick={(e) => {
          if (e.detail && drag.current.distance > 5) e.preventDefault()
        }}
      >
        {children}
      </a>
    </span>
  )
}
