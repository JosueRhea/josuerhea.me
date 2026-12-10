import { useEffect, useRef, type CSSProperties } from 'react'
import { gsap, prefersReducedMotion } from '../lib/gsap'
import { clamp, ease, lerp, range } from '../lib/math'
import { MapEngine, computeView, loadMapData } from '../map/engine'
import { sound } from '../lib/sound'
import { moments } from '../content'
import { Postcard } from './Postcard'

// The postcards are pinned around the town (oldest first), like a board laid over the map.
const cards = [...moments].sort((a, b) => a.date.localeCompare(b.date))

// card centres as fractions of the stage, plus a tilt and a parallax depth
const BOARD = [
  { x: 0.16, y: 0.25, r: -6, d: 1.1 },
  { x: 0.37, y: 0.16, r: 4, d: 0.9 },
  { x: 0.66, y: 0.15, r: -3, d: 1 },
  { x: 0.86, y: 0.36, r: 6, d: 1.15 },
  { x: 0.84, y: 0.7, r: -5, d: 0.95 },
  { x: 0.61, y: 0.82, r: 3, d: 1.05 },
  { x: 0.36, y: 0.8, r: -4, d: 0.95 },
  { x: 0.13, y: 0.58, r: 5, d: 1.1 },
]
const BOARD_PHONE = [
  { x: 0.28, y: 0.17, r: -5, d: 1 },
  { x: 0.73, y: 0.23, r: 4, d: 1 },
  { x: 0.25, y: 0.36, r: 3, d: 1 },
  { x: 0.76, y: 0.42, r: -4, d: 1 },
  { x: 0.26, y: 0.6, r: 5, d: 1 },
  { x: 0.74, y: 0.65, r: -3, d: 1 },
  { x: 0.28, y: 0.81, r: -2, d: 1 },
  { x: 0.72, y: 0.85, r: 4, d: 1 },
]
const PINS = ['#d64541', '#f2e64a', '#2f5ea8', '#4f9a45', '#d64541', '#2f5ea8', '#f2e64a', '#4f9a45']

export function MapStory() {
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const townRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const section = sectionRef.current!
    const stage = stageRef.current!
    const canvas = canvasRef.current!
    const engine = new MapEngine(canvas)
    const reduced = prefersReducedMotion()
    const items = Array.from(stage.querySelectorAll<HTMLElement>('.orbit-item'))
    const hint = stage.querySelector<HTMLElement>('.scroll-hint')!
    const backdrop = stage.querySelector<HTMLElement>('.orbit-backdrop')!
    const closeBtn = stage.querySelector<HTMLButtonElement>('.orbit-close')!
    const offs: (() => void)[] = []
    const on = <K extends keyof WindowEventMap>(el: HTMLElement | Window, type: K, fn: (e: WindowEventMap[K]) => void) => {
      el.addEventListener(type, fn as EventListener)
      offs.push(() => el.removeEventListener(type, fn as EventListener))
    }

    let ready = false
    let alive = true
    let town: import('../map/town3d').Town3D | null = null
    loadMapData().then(async (d) => {
      if (!alive) return
      engine.setData(d)
      // the map labels are painted on canvas, so their fonts must be loaded first
      await Promise.all(
        ['600 16px "Fraunces Variable"', 'italic 500 16px "Fraunces Variable"', '600 16px "Caveat Variable"'].map((f) =>
          document.fonts?.load(f).catch(() => undefined),
        ),
      )
      await document.fonts?.ready
      // the town itself is a small 3D scene; if WebGL isn't there, the 2D painting stands in
      try {
        const { Town3D } = await import('../map/town3d')
        if (!alive) return
        const t = new Town3D(townRef.current!)
        t.resize(stage.clientWidth, stage.clientHeight)
        await t.build()
        if (!alive) return t.dispose()
        town = t
        engine.attachTown(t)
      } catch (err) {
        console.warn('3D town unavailable, using the flat map', err)
      }
      if (!alive) return
      ready = true
      stage.classList.add('is-ready')
      if (!reduced) {
        // each card is pressed onto the board, then its pin pops in
        gsap.fromTo(
          stage.querySelectorAll('.orbit-pop'),
          { scale: 1.35, y: -40, opacity: 0 },
          { scale: 1, y: 0, opacity: 1, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.09, delay: 0.3 },
        )
        gsap.fromTo(
          stage.querySelectorAll('.pin'),
          { scale: 0, y: -18 },
          { scale: 1, y: 0, duration: 0.45, ease: 'back.out(3)', stagger: 0.09, delay: 0.75 },
        )
      }
    })

    // postcards are laid out at their "read" size and scaled down on the board, so they stay crisp up close
    let cardW = 520
    const resize = () => {
      engine.resize(stage.clientWidth, stage.clientHeight)
      town?.resize(stage.clientWidth, stage.clientHeight)
      cardW = Math.round(Math.min(640, engine.w * 0.9, engine.h * 0.62 * 1.5))
      stage.style.setProperty('--card-w', `${cardW}px`)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(stage)

    const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
    on(window, 'pointermove', (e) => {
      mouse.x = e.clientX / window.innerWidth - 0.5
      mouse.y = e.clientY / window.innerHeight - 0.5
    })

    // hovering a place on the map calls in the little banner plane
    const ptr = { x: 0, y: 0, inside: false, overCard: false }
    let lastPlace: string | null = null
    const track = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect()
      ptr.x = e.clientX - r.left
      ptr.y = e.clientY - r.top
      ptr.inside = true
      ptr.overCard = !!(e.target as Element | null)?.closest?.('.orbit-card, .orbit-close')
    }
    on(stage, 'pointermove', track)
    on(stage, 'pointerdown', track)
    on(stage, 'pointerleave', () => (ptr.inside = false))

    /* ---------- click a card to unpin it, bring it up and read the back ---------- */
    const state = items.map(() => ({ f: 0, flipped: false }))
    let focused = -1
    let focusP = 0
    let hovered = -1
    let p = 0

    const setFlip = (i: number, flipped: boolean, delay = 0) => {
      const st = state[i]
      if (st.flipped === flipped) return
      st.flipped = flipped
      const card = items[i].querySelector<HTMLElement>('.pc')!
      card.setAttribute('aria-pressed', String(flipped))
      sound.ui('flip', delay)
      gsap.to(card.querySelector('.pc-inner'), { rotationY: flipped ? 180 : 0, duration: reduced ? 0 : 0.9, delay: reduced ? 0 : delay, ease: 'back.out(1.2)', overwrite: true })
    }
    const close = () => {
      if (focused < 0) return
      const i = focused
      focused = -1
      stage.classList.remove('has-focus')
      sound.ui('close')
      items[i].classList.remove('is-open', 'is-crisp')
      setFlip(i, false)
      gsap.to(state[i], { f: 0, duration: reduced ? 0 : 0.75, ease: 'power3.inOut', overwrite: true })
    }
    const open = (i: number) => {
      if (focused === i) return setFlip(i, !state[i].flipped)
      close()
      focused = i
      focusP = p
      stage.classList.add('has-focus')
      sound.ui('open')
      items[i].classList.add('is-open')
      gsap.to(state[i], {
        f: 1,
        duration: reduced ? 0 : 0.85,
        ease: 'power3.inOut',
        overwrite: true,
        // once it has landed, let the browser re-rasterize it at full size
        onComplete: () => {
          if (focused === i) items[i].classList.add('is-crisp')
        },
      })
      setFlip(i, true, 0.3)
    }

    items.forEach((el, i) => {
      const card = el.querySelector<HTMLElement>('.pc')!
      gsap.set(card, { transformPerspective: 1400 })
      on(card, 'click', () => open(i))
      on(el, 'pointerenter', () => {
        hovered = i
        if (focused < 0) sound.ui('tick')
      })
      on(el, 'pointerleave', () => {
        if (hovered === i) hovered = -1
      })
    })
    on(backdrop, 'click', close)
    on(closeBtn, 'click', close)
    on(window, 'keydown', (e) => {
      if (e.key === 'Escape') close()
    })

    const tick = (time: number) => {
      const rect = section.getBoundingClientRect()
      const vh = window.innerHeight
      if (rect.bottom < -50 || rect.top > vh + 50) {
        sound.frame({ near: 0, localness: 0, zoomSpeed: 0, plane: { on: false, pan: 0, speed: 0 } })
        return
      }
      const target = clamp(-rect.top / (rect.height - vh))
      const prevP = p
      p = Math.abs(target - p) < 0.0002 ? target : lerp(p, target, reduced ? 1 : 0.3)
      if (focused >= 0 && Math.abs(target - focusP) > 0.012) close() // scrolling puts it back

      const w = engine.w
      const h = engine.h
      const v = computeView(p, w, h)
      mouse.sx = lerp(mouse.sx, mouse.x, 0.05)
      mouse.sy = lerp(mouse.sy, mouse.y, 0.05)
      v.tx -= mouse.sx * 20
      v.ty -= mouse.sy * 12

      engine.apply(v)
      if (ready) engine.render(v, time)
      const place = ready && town && ptr.inside && !ptr.overCard && focused < 0 && v.localness > 0.97 ? town.pick(ptr.x, ptr.y) : null
      if (place && place.id !== lastPlace) sound.ui('chime')
      lastPlace = place?.id ?? null
      town?.setHover(place)
      // how far the visible map reaches: fades the ambience out as you scroll past it
      const near = clamp(rect.bottom / vh)
      sound.frame({ near, localness: v.localness, zoomSpeed: Math.abs(p - prevP), plane: town?.planeInfo() ?? { on: false, pan: 0, speed: 0 } })

      // the board: cards sit on their spots; scrolling scatters them off the edges
      const narrow = w < 700
      const board = narrow ? BOARD_PHONE : BOARD
      const boardW = narrow ? 128 : clamp(w * 0.15, 180, 230)
      const out = ease.inOutCubic(range(p, 0.015, 0.13))
      const spread = 1 + out * 1.5
      const fade = 1 - range(p, 0.07, 0.13)
      let maxF = 0
      items.forEach((el, i) => {
        const b = board[i % board.length]
        const f = state[i].f
        maxF = Math.max(maxF, f)
        const bx = w / 2 + (b.x - 0.5) * w * spread - mouse.sx * 46 * b.d
        const by = h / 2 + (b.y - 0.5) * h * spread - mouse.sy * 30 * b.d
        const s0 = ((boardW * (narrow ? 1 : b.d)) / cardW) * (1 + out * 0.5) * (hovered === i && f === 0 ? 1.06 : 1)
        const x = lerp(bx, w / 2, f)
        const y = lerp(by, h / 2, f)
        const s = lerp(s0, 1, f)
        const r = b.r * (1 - f)
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`
        // only touch styles that changed: keeps the cards on cached GPU layers
        const z = f > 0.001 ? '300' : hovered === i ? '200' : String(10 + i)
        if (el.style.zIndex !== z) el.style.zIndex = z
        const o = Math.max(fade, f).toFixed(3)
        if (el.style.opacity !== o) el.style.opacity = o
        const vis = Number(o) <= 0.01 ? 'hidden' : 'visible'
        if (el.style.visibility !== vis) el.style.visibility = vis
      })
      const bo = maxF.toFixed(3)
      if (backdrop.style.opacity !== bo) backdrop.style.opacity = bo
      const bv = maxF > 0.001 ? 'visible' : 'hidden'
      if (backdrop.style.visibility !== bv) backdrop.style.visibility = bv

      hint.style.opacity = String((1 - range(p, 0, 0.03)) * (1 - maxF))
    }
    gsap.ticker.add(tick)

    return () => {
      alive = false
      gsap.ticker.remove(tick)
      ro.disconnect()
      town?.dispose()
      offs.forEach((off) => off())
    }
  }, [])

  return (
    <section ref={sectionRef} id="map" className="story" aria-label="A map of my hometown, with postcards pinned around it, that zooms out to the whole world">
      <div ref={stageRef} className="story-stage">
        <canvas ref={townRef} className="story-canvas" aria-hidden />
        <canvas ref={canvasRef} className="story-canvas" aria-hidden />
        <div className="orbit">
          <div className="orbit-backdrop" aria-hidden />
          {cards.map((m, i) => (
            <div key={m.card} className="orbit-item">
              <div className="orbit-pop">
                <div className="orbit-card" style={{ '--pin': PINS[i % PINS.length], '--sway-delay': `${-i * 0.7}s` } as CSSProperties}>
                  <span className="pin" aria-hidden />
                  <div className="pc-sway">
                    <Postcard m={m} />
                  </div>
                </div>
              </div>
            </div>
          ))}
          <button type="button" className="orbit-close" aria-label="Pin the postcard back">
            ×
          </button>
        </div>
        <div className="scroll-hint" aria-hidden>
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M12 4 V19 M6 13 L12 19 L18 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </section>
  )
}
