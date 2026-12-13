import { useEffect, useRef, useState } from 'react'
import { sound } from '../lib/sound'
import { prefersReducedMotion } from '../lib/smooth'
import { places } from '../map/places'
import type { Conditions } from '../lib/conditions'
import type { Town3D } from '../map/town3d'

export function Town({ onPlace, sky }: { onPlace: (place: string) => void; sky?: Conditions }) {
  const current = useRef(sky)
  const changeSky = useRef<(next: Conditions) => void>(() => {})
  useEffect(() => {
    current.current = sky
    if (sky) changeSky.current(sky)
  }, [sky])
  const host = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [showFallback, setShowFallback] = useState(false)
  const [place, setPlace] = useState('')
  const [selected, setSelected] = useState(0)
  const [street, setStreet] = useState('')
  const [zoom, setZoom] = useState(1)
  const navigate = useRef<(index: number, magnification: number) => void>(() => {})
  useEffect(() => {
    const overview = host.current!
    const detail = dialog.current!
    // One WebGL context and one scene serve both views. Move only the canvas.
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) {
      setShowFallback(true)
      return
    }
    overview.prepend(canvas)
    const reduced = prefersReducedMotion()
    let town: Town3D | undefined
    let alive = true
    let angle = 0
    let frame = 0
    let timer = 0
    let visible = true
    const stage = overview.closest('.story-stage')!
    const album = stage.querySelector('dialog.album') as HTMLDialogElement
    let needsPick = false
    let drag: { x: number; y: number; angle: number } | null = null
    let pointer: { x: number; y: number } | null = null
    let last = ''
    let index = 0
    let magnification = 1
    let streetPoint: { x: number; z: number } | null = null
    const label = (next: string) => {
      if (last === next) return
      last = next
      setPlace(next)
      onPlace(next)
      if (next) sound.ui('chime')
    }
    const draw = () => {
      frame = 0
      clearTimeout(timer)
      if (!town || document.hidden || (!detail.open && (!visible || stage.classList.contains('atlas') || album.open)))
        return
      const offset = !reduced && pointer && !drag && !detail.open ? (pointer.x - 0.5) * 0.16 : 0
      const motion = !reduced
      if (town.render(angle + offset, motion)) request()
      else if (motion && town.animationInterval) timer = window.setTimeout(request, town.animationInterval)
      if (needsPick && !drag && pointer && !detail.open) label(town.pick(pointer.x, pointer.y)?.name ?? '')
      needsPick = false
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    const resize = (animate = false) => {
      town?.resize(canvas.clientWidth, canvas.clientHeight)
      town?.focus(detail.open ? (streetPoint ?? places[index]) : null, magnification, animate && !reduced)
      cancelAnimationFrame(frame)
      draw()
    }
    changeSky.current = (next) => {
      town?.setConditions(next)
      request()
    }
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      request()
    })
    visibility.observe(overview)
    const changes = new MutationObserver(request)
    changes.observe(stage, { attributes: true, attributeFilter: ['class'] })
    changes.observe(album, { attributes: true, attributeFilter: ['open'] })
    document.addEventListener('visibilitychange', request)
    const ro = new ResizeObserver(() => resize())
    const reset = () => {
      pointer = drag = null
      label('')
      request()
    }
    const position = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
    }
    const visit = (target: number, scale: number, point?: { x: number; z: number; name: string }) => {
      if (!town) return
      if (point || target !== index) {
        streetPoint = point ?? null
        setStreet(point ? point.name || 'Las Vegas' : '')
      }
      index = (target + places.length) % places.length
      magnification = Math.min(2.5, Math.max(0.5, scale))
      setSelected(index)
      setZoom(magnification)
      if (!detail.open) {
        reset()
        detail.prepend(canvas)
        detail.showModal()
        canvas.setAttribute('aria-label', 'Drag or use the arrow keys to rotate the view.')
        canvas.focus({ preventScroll: true })
        angle = 0
      }
      resize(true)
    }
    navigate.current = visit
    const back = () => {
      streetPoint = null
      setStreet('')
      overview.prepend(canvas)
      canvas.setAttribute(
        'aria-label',
        'Las Vegas, Honduras. Drag or use arrow keys to rotate. Press Enter to explore.',
      )
      angle = 0
      reset()
      resize()
    }
    detail.onclose = back
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return
      drag = { x: e.clientX, y: e.clientY, angle }
      canvas.setPointerCapture(e.pointerId)
      label('')
    }
    canvas.onpointermove = (e) => {
      if (!e.isPrimary) return
      if (drag) angle = drag.angle + ((e.clientX - drag.x) / canvas.clientWidth) * Math.PI * 2
      else if (!detail.open) {
        pointer = position(e)
        needsPick = true
      }
      request()
    }
    canvas.onpointerup = (e) => {
      if (!e.isPrimary) return
      if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) {
        const { x, y } = position(e)
        const hit = town?.pick(x, y)
        const found = places.findIndex((p) => p.name === hit?.name)
        if (found >= 0) {
          streetPoint = null
          setStreet('')
          visit(found, detail.open ? magnification : 1)
        } else if (hit) visit(index, detail.open ? magnification : 1, hit)
      }
      drag = pointer = null
      request()
    }
    canvas.onpointerleave = reset
    canvas.onpointercancel = reset
    canvas.onkeydown = (e) => {
      if (e.key === 'Enter' && !detail.open) return visit(0, 1)
      if (!['ArrowRight', 'ArrowLeft', 'Home'].includes(e.key)) return
      e.preventDefault()
      angle = e.key === 'Home' ? 0 : angle + (e.key === 'ArrowRight' ? 0.25 : -0.25)
      reset()
    }
    const fallback = () => {
      setShowFallback(true)
      canvas.classList.remove('live')
      canvas.tabIndex = -1
      if (detail.open) detail.close()
      reset()
      town?.dispose()
      town = undefined
    }
    canvas.addEventListener('webglcontextlost', fallback)
    import('../map/town3d')
      .then(({ Town3D }) => {
        if (!alive || context.isContextLost()) return
        town = new Town3D(canvas, context)
        if (current.current) town.setConditions(current.current)
        back()
        ro.observe(canvas)
        canvas.classList.add('live')
        canvas.tabIndex = 0
        setShowFallback(false)
      })
      .catch((err) => {
        if (!alive) return
        console.warn('Using the still view of the town', err)
        fallback()
      })
    return () => {
      alive = false
      changeSky.current = () => {}
      changes.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', request)
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', fallback)
      town?.dispose()
      detail.onclose = null
      canvas.remove()
    }
  }, [onPlace])
  return (
    <>
      <div className="town" ref={host}>
        {showFallback && (
          <img
            className="town-still"
            data-clouds={sky?.weather?.cover !== 0}
            src={sky && sky.altitude < -3 ? '/town-night.webp' : '/town.webp'}
            alt="Las Vegas in the valley, with Estadio Municipal northwest of Parque Central"
          />
        )}
        <button type="button" className="spin-hint hand" onClick={() => navigate.current(0, 1)}>
          <svg
            viewBox="0 0 72 36"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M70 28Q27 41 4 5M4 20 3 4l16 4" />
          </svg>
          explore town
        </button>
        {place && (
          <div className="flight" key={place}>
            <span>{place}</span>
            <svg
              width="86"
              height="54"
              viewBox="0 0 86 54"
              fill="#f45035"
              stroke="#253448"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M0 19 24 27 0 35" fill="none" />
              <path d="M29 28 24 12Q32 9 39 22Q65 15 74 24Q80 37 58 37Z" />
              <path d="m53 32-13 12h19l8-12ZM53 22 39 10h16l11 12Z" />
              <path d="M79 16v25" strokeWidth="4" strokeLinecap="round" />
              <circle cx="59" cy="41" r="4" fill="#253448" />
            </svg>
          </div>
        )}
      </div>
      <dialog
        className="tour"
        ref={dialog}
        aria-label="Explore Las Vegas"
        onKeyDown={(e) => {
          if (e.key === '+' || e.key === '=') navigate.current(selected, zoom + 0.5)
          if (e.key === '-') navigate.current(selected, zoom - 0.5)
        }}
      >
        <button
          className="album-close"
          type="button"
          aria-label="Close town view"
          onClick={() => dialog.current?.close()}
        >
          ×
        </button>
        <div className="tour-nav">
          <button type="button" aria-label="Previous landmark" onClick={() => navigate.current(selected - 1, 1)}>
            ←
          </button>
          <strong aria-live="polite">{street || places[selected].name}</strong>
          <button type="button" aria-label="Next landmark" onClick={() => navigate.current(selected + 1, 1)}>
            →
          </button>
        </div>
        <div className="tour-tools">
          <button
            type="button"
            disabled={zoom <= 0.5}
            aria-label="Zoom out"
            onClick={() => navigate.current(selected, zoom - 0.5)}
          >
            −
          </button>
          <span>drag to rotate</span>
          <button
            type="button"
            disabled={zoom >= 2.5}
            aria-label="Zoom in"
            onClick={() => navigate.current(selected, zoom + 0.5)}
          >
            +
          </button>
        </div>
      </dialog>
    </>
  )
}
