import { useId, useState } from 'react'
import { sound } from '../lib/sound'
import type { Moment } from '../content'

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** A two-sided postcard: the photo on the front, a handwritten note on the back. */
export function Postcard({ m }: { m: Moment }) {
  const [back, setBack] = useState(false)
  return (
    <button
      type="button"
      className="pc"
      onClick={() => {
        setBack(!back)
        sound.ui('flip')
      }}
      aria-pressed={back}
      aria-label={`Postcard: ${m.caption}. On the back: ${m.note}`}
    >
      <span className="pc-inner">
        <span className="pc-face pc-front">
          <img src={m.card} alt="" width={1200} height={800} decoding="async" draggable={false} />
          <span className="hand pc-label">{m.caption}</span>
        </span>

        <span className="pc-face pc-back" aria-hidden>
          <span className="pc-paper">
            <span className="pc-title">POST CARD</span>
            <span className="pc-msg hand">
              {m.note}
              <span className="pc-sign">— J.</span>
            </span>
            <span className="pc-rule" />
            <span className="pc-side">
              <span className="pc-stamp">
                <img src={m.stamp} alt="" loading="lazy" decoding="async" draggable={false} />
                <span className="pc-stamp-country">HONDURAS</span>
                <span className="pc-stamp-value">L 5</span>
              </span>
              <Postmark date={m.date} />
              <span className="pc-to">
                <span className="hand">to: you</span>
                <span className="hand">wherever you're scrolling</span>
                <span className="hand">josuerhea.me</span>
              </span>
            </span>
          </span>
        </span>
      </span>
    </button>
  )
}

function Postmark({ date }: { date: string }) {
  const id = useId().replace(/:/g, '')
  const [y, mo, d] = date.split('-')
  return (
    <svg className="pc-postmark" viewBox="0 0 170 80" aria-hidden>
      <defs>
        <path id={`ring${id}`} d="M12 40 a28 28 0 1 1 56 0 a28 28 0 1 1 -56 0" />
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="40" cy="40" r="36" />
        <circle cx="40" cy="40" r="21" />
        {[22, 32, 42, 52, 62].map((yy) => (
          <path key={yy} d={`M82 ${yy} q10 -6 20 0 t20 0 t20 0 t20 0`} />
        ))}
      </g>
      <text fill="currentColor" fontSize="9.5" fontWeight="700" letterSpacing="2.4">
        <textPath href={`#ring${id}`}>JOSUERHEA.ME · HN ·</textPath>
      </text>
      <text x="40" y="38" fill="currentColor" fontSize="11" fontWeight="700" textAnchor="middle">
        {`${Number(d)} ${MONTHS[Number(mo) - 1]}`}
      </text>
      <text x="40" y="51" fill="currentColor" fontSize="10" fontWeight="600" textAnchor="middle">
        {y}
      </text>
    </svg>
  )
}
