import { useEffect, useRef, useState } from 'react'
import { moments, type Moment } from '../content'
import { sound } from '../lib/sound'
import { Postcard } from './Postcard'

const featured = [1, 2, 0, 4]

function Snapshot({ moment, open }: { moment: Moment; open: () => void }) {
  const [thumb, setThumb] = useState(() => moment.card.replace('/photos/', '/photos/thumbs/').replace('.jpg', '.webp'))
  return (
    <button className="snapshot" type="button" onClick={open}>
      <img src={thumb} onError={() => setThumb(moment.card)} alt="" width="540" height="360" draggable={false} />
      <span className="hand">{moment.caption}</span>
    </button>
  )
}

export function Album() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState<number | null>()
  useEffect(() => {
    const el = dialog.current!
    if (current === undefined) return
    if (!el.open) el.showModal()
    el.scrollTop = 0
    el.querySelector<HTMLButtonElement>('.pc, .album-grid .snapshot')?.focus({ preventScroll: true })
  }, [current])
  const show = (i: number | null) => {
    setCurrent(i)
    sound.ui('open')
  }
  const turn = (step: number) => {
    if (typeof current === 'number') show((current + step + moments.length) % moments.length)
  }
  return (
    <>
      <div className="snapshots">
        {featured.map((i) => (
          <Snapshot key={i} moment={moments[i]} open={() => show(i)} />
        ))}
      </div>
      <button className="album-link" type="button" onClick={() => show(null)}>
        <svg
          width="23"
          height="23"
          viewBox="0 0 24 24"
          aria-hidden
          stroke="currentColor"
          strokeWidth="1.7"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M4 16 2 6l14-3 .5 2" />
          <rect x="6" y="8" width="16" height="13" rx="2" />
          <path d="m7 19 5-5 4 4 2-2 3 3" />
          <circle cx="17.5" cy="12" r="1" fill="currentColor" />
        </svg>
        All postcards <span>{moments.length}</span>
      </button>
      <dialog
        className="album"
        ref={dialog}
        aria-label="Postcards"
        onClose={() => {
          setCurrent(undefined)
          sound.ui('close')
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') turn(1)
          if (e.key === 'ArrowLeft') turn(-1)
        }}
      >
        <button className="album-close" type="button" aria-label="Close postcards" onClick={() => dialog.current?.close()}>
          ×
        </button>
        {current === undefined ? null : current === null ? (
          <div className="album-grid">
            <h2>All postcards</h2>
            {moments.map((m, i) => (
              <Snapshot key={m.card} moment={m} open={() => show(i)} />
            ))}
          </div>
        ) : (
          <div className="reader">
            <Postcard m={moments[current]} key={current} />
            <div className="reader-nav">
              <button type="button" aria-label="Previous postcard" onClick={() => turn(-1)}>
                ←
              </button>
              <button type="button" onClick={() => show(null)} aria-label="All postcards">
                {current + 1} / {moments.length}
              </button>
              <button type="button" aria-label="Next postcard" onClick={() => turn(1)}>
                →
              </button>
            </div>
            <p>Tap the postcard to flip it</p>
          </div>
        )}
      </dialog>
    </>
  )
}
