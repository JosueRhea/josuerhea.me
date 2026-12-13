import { useEffect, useRef, useCallback } from 'react'
import { clamp, range } from '../lib/math'
import { sound } from '../lib/sound'
import { scrollToTarget } from '../lib/smooth'
import { useConditions, type Conditions } from '../lib/conditions'
import { home } from '../content'
import type { WorldMap } from '../map/engine'
import { Album } from './Album'
import { Town } from './Town'

function SkyIcon({ sky }: { sky: Conditions }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {sky.fog ? (
        <path d="M3 7h13m-9 5h14M3 17h13" />
      ) : sky.rain || (sky.weather?.code ?? 0) >= 2 ? (
        <>
          <path d="M6 16a4.25 4.25 0 0 1-.4-8.48A6.25 6.25 0 0 1 17.8 9a3.5 3.5 0 0 1 0 7Z" fill="#d9e7f7" />
          {sky.rain && <path d="m8 19-1 2m6-2-1 2m6-2-1 2" stroke="#287bac" />}
        </>
      ) : sky.altitude < 0 ? (
        <path d="M20.8 14.8A9.3 9.3 0 0 1 9.2 3.2a9.1 9.1 0 1 0 11.6 11.6Z" fill="#bbcff3" />
      ) : (
        <g stroke="#bd6810">
          <circle cx="12" cy="12" r="5" fill="#ffce5b" />
          <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4" />
        </g>
      )}
    </svg>
  )
}

function Title({ sky }: { sky?: Conditions }) {
  return (
    <div className="intro">
      <h1>
        <svg
          className="rays"
          viewBox="0 0 54 56"
          aria-hidden
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
        >
          <path d="M7 15q10 4 20 15M35 3l5 18M4 43l15 1" />
        </svg>
        Postcards from{' '}
        <em>
          home
          <svg
            viewBox="0 0 200 19"
            preserveAspectRatio="none"
            aria-hidden
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
          >
            <path d="M3 15Q95 -3 196 8M52 17q63 -10 120 -6" />
          </svg>
        </em>
        <svg
          className="plane"
          viewBox="0 0 180 96"
          aria-hidden
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          <path d="M4 75C54 94 86 48 62 42C34 35 58 111 123 41" strokeDasharray="5 6" strokeWidth="2.3" />
          <g strokeWidth="2.8">
            <path d="M113 28 171 5 149 56 137 38Z" fill="#fffef6" />
            <path d="m137 38 34-33-42 29 1 17 10-9" fill="#bedce2" />
          </g>
        </svg>
      </h1>
      <p>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M12 23C10 20 3.4 14.4 3.4 9a8.6 8.6 0 1 1 17.2 0c0 5.4-6.6 11-8.6 14Zm0-10.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z"
          />
        </svg>
        {home.name}, {home.region}
        {sky && (
          <span className="conditions">
            <time dateTime={sky.instant} aria-label={`Local time in Las Vegas, Honduras, ${sky.clock}`}>
              {sky.clock}
            </time>
            <SkyIcon sky={sky} />
            {sky.weather && (
              <span>
                {sky.weather.temperature}°C · {sky.description}
              </span>
            )}
          </span>
        )}
      </p>
    </div>
  )
}

function Compass() {
  return (
    <svg className="compass" viewBox="0 0 80 89" stroke="currentColor" fill="none" aria-hidden>
      <text x="40" y="12" textAnchor="middle" stroke="none" fill="currentColor" fontSize="15" fontWeight="700">
        N
      </text>
      <circle cx="40" cy="50" r="25" strokeDasharray="1 3" />
      <circle cx="40" cy="50" r="29" />
      <path d="M40 16v68M6 50h68M20 30l40 40M60 30 20 70" />
      <path fill="var(--paper)" d="m40 16 5 29 29 5-29 5-5 29-5-29-29-5 29-5Z" />
      <path fill="currentColor" d="m40 50 34 0-29-5Zm0 0v34l-5-29Zm0 0H6l29-5Z" />
      <path fill="var(--red)" stroke="var(--red)" d="M40 16v34l5-5Z" />
    </svg>
  )
}

export function MapStory() {
  const sky = useConditions()
  const section = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const audio = useRef({ near: 1, localness: 1, zoomSpeed: 0, plane: { on: false, pan: 0, speed: 0 } })
  const onPlace = useCallback((place: string) => {
    audio.current.plane.on = !!place
    sound.frame(audio.current)
  }, [])
  useEffect(() => {
    const board = stage.current!
    const area = section.current!
    let map: WorldMap | undefined
    let loading = false
    let alive = true
    let frame = 0
    let last = 0
    let timer = 0
    const update = () => {
      frame = 0
      const rect = area.getBoundingClientRect()
      const w = board.clientWidth,
        h = board.clientHeight
      const p = clamp(-rect.top / Math.max(1, rect.height - h))
      if (p > 0 && !loading) {
        loading = true
        import('../map/engine')
          .then(async ({ loadMapData, WorldMap }) => {
            const data = await loadMapData()
            if (!alive) return
            map = new WorldMap(canvas.current!, data)
            request()
          })
          .catch((err) => {
            console.warn('World map unavailable', err)
            loading = false
          })
      }
      const fade = map ? range(p, 0.15, 0.4) : 0
      const out = map ? range(p, 0.02, 0.22) : 0
      board.style.setProperty('--away', String(out))
      board.style.setProperty('--world', String(fade))
      board.style.setProperty('--zoom', String(1 - fade * 0.78))
      board.classList.toggle('away', out === 1)
      board.classList.toggle('atlas', fade === 1)
      if (map && fade > 0) {
        const homeY = map.draw(w, h, p)
        if (homeY !== undefined) board.style.setProperty('--home-y', homeY + 'px')
      }
      const state = audio.current
      state.near = clamp(rect.bottom / h)
      state.localness = 1 - fade
      state.zoomSpeed = Math.abs(last - p)
      if (out) state.plane.on = false
      sound.frame(state)
      last = p
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        state.zoomSpeed = 0
        sound.frame(state)
      }, 110)
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const ro = new ResizeObserver(request)
    ro.observe(board)
    window.addEventListener('scroll', request, { passive: true })
    update()
    board.classList.add('is-ready')
    return () => {
      alive = false
      window.removeEventListener('scroll', request)
      ro.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [])
  return (
    <section id="map" className="story" ref={section} aria-label="A map of home and postcards from Honduras">
      <div className="story-stage" ref={stage}>
        <canvas className="world" ref={canvas} aria-hidden />
        <button
          className="home-label"
          onClick={() => scrollToTarget(0)}
          aria-label="Return to the town of Las Vegas, Honduras"
        >
          {home.name}, Honduras
        </button>
        <Title sky={sky} />
        <Town onPlace={onPlace} sky={sky} />
        <Album />
        <button
          className="scroll-hint"
          type="button"
          onClick={() => scrollToTarget(section.current!.offsetHeight - stage.current!.clientHeight)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path
              d="M12 3V20M5 13l7 7 7-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Scroll to zoom out
        </button>
        <Compass />
      </div>
    </section>
  )
}
