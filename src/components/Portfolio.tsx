import { useEffect, useState } from 'react'
import { sound } from '../lib/sound'
import { scrollToTarget } from '../lib/smooth'
import { StickerDefs } from '../stickers/art'
import { site } from '../content'
import { MapStory } from './MapStory'
import { SayHi } from './SayHi'

export function Portfolio() {
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    // soft ticks on every link and button (the postcards make their own sounds)
    let last: Element | null = null
    const target = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('a, button') ?? null
      return el && !el.closest('.snapshot, .pc, .sound-toggle') ? el : null
    }
    const over = (e: PointerEvent) => {
      const el = target(e)
      if (el && el !== last) sound.ui('tick')
      last = el
    }
    const click = (e: MouseEvent) => {
      if (target(e)) sound.ui('click')
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('click', click)
    return () => {
      document.removeEventListener('pointerover', over)
      document.removeEventListener('click', click)
    }
  }, [])

  return (
    <>
      <StickerDefs />
      <header className="site-header">
        <a
          className="mark"
          href="#map"
          onClick={(e) => {
            e.preventDefault()
            scrollToTarget(0)
          }}
        >
          <img src="/favicon.png" width="44" height="44" alt="" />
          {site.name}
        </a>
        <SoundToggle />
        <a
          className="say-link"
          href="#hi"
          onClick={(e) => {
            e.preventDefault()
            scrollToTarget('#hi')
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="19"
            height="19"
            aria-hidden
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          >
            <rect x="2" y="5" width="20" height="14" rx="3" />
            <path d="m3 7 9 6 9-6" />
          </svg>
          Say hi
        </a>
      </header>
      <main>
        <MapStory />
        <SayHi />
      </main>
    </>
  )
}

function SoundToggle() {
  const [on, setOn] = useState(true)
  useEffect(() => {
    setOn(sound.enabled)
    return sound.onChange(setOn)
  }, [])
  return (
    <button
      type="button"
      className="sound-toggle"
      aria-pressed={on}
      aria-label={on ? 'Sound on' : 'Sound off'}
      onClick={() => sound.toggle()}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        <path className="wave wave-1" d="M15.5 9.2a4 4 0 0 1 0 5.6" />
        <path className="wave wave-2" d="M18.2 6.8a7.4 7.4 0 0 1 0 10.4" />
        <path className="mute" d="M16 9.5l5 5M21 9.5l-5 5" />
      </svg>
    </button>
  )
}
