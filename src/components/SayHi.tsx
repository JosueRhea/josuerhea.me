import type { ReactNode } from 'react'
import { site } from '../content'
import { C } from '../lib/palette'
import { scrollToTarget } from '../lib/smooth'
import { Sticker } from './Sticker'

const ink = { stroke: C.ink, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }

function Badge({ children, label, fill }: { children: ReactNode; label: string; fill: string }) {
  return (
    <svg viewBox="0 0 140 160" className="sticker-svg" overflow="visible" aria-hidden>
      <g filter="url(#diecut)">
        <circle cx="70" cy="66" r="60" fill={fill} {...ink} />
        <g transform="translate(70 66)">{children}</g>
        <rect x="18" y="122" width="104" height="32" rx="16" fill="#fff" {...ink} />
        <text
          x="70"
          y="146"
          textAnchor="middle"
          fontFamily="var(--display)"
          fontSize="21"
          fontWeight="700"
          fill={C.ink}
        >
          {label}
        </text>
      </g>
    </svg>
  )
}

const GLYPHS: Record<string, ReactNode> = {
  Instagram: (
    <g>
      <rect x="-26" y="-22" width="52" height="44" rx="12" fill="#fff" {...ink} />
      <circle r="12" fill={C.ink} />
      <circle r="5" fill={C.red} />
      <circle cx="16" cy="-12" r="3" fill={C.ink} />
    </g>
  ),
  X: (
    <text y="16" textAnchor="middle" fontFamily="var(--display)" fontWeight="700" fontSize="52" fill="#fff">
      𝕏
    </text>
  ),
  GitHub: (
    <text y="12" textAnchor="middle" fontFamily="ui-monospace, monospace" fontWeight="700" fontSize="34" fill={C.ink}>
      {'</>'}
    </text>
  ),
  Email: (
    <g>
      <rect x="-28" y="-19" width="56" height="38" rx="6" fill="#fff" {...ink} />
      <path d="M-26 -16 L0 4 L26 -16" fill="none" {...ink} />
    </g>
  ),
}
const FILLS: Record<string, string> = { Instagram: C.red, X: C.ink, GitHub: C.khaki, Email: C.olive }

export function SayHi() {
  const links = [...site.socials, { label: 'Email', href: `mailto:${site.email}` }]
  return (
    <>
      <section id="hi" className="hi">
        <h2 className="hi-title">say hi</h2>
        <p className="hi-note">tap a sticker — or drag it somewhere nicer</p>
        <div className="hi-stickers">
          {links.map((l, i) => (
            <Sticker key={l.label} width={150} rotate={[-8, 6, -4, 9][i % 4]} delay={i * 0.08} href={l.href} label={l.label}>
              <Badge label={l.label.toLowerCase()} fill={FILLS[l.label] ?? C.red}>
                {GLYPHS[l.label]}
              </Badge>
            </Sticker>
          ))}
        </div>
      </section>
      <footer className="foot">
        <span>
          {site.name} · {new Date().getFullYear()}
        </span>
        <small className="map-credit">
          © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
          {' · '}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain by Mapzen</a>
          {' · '}
          <a href="https://open-meteo.com/">Weather by Open-Meteo</a>
        </small>
        <button className="foot-top" onClick={() => scrollToTarget(0)} aria-label="Back to the top">
          back to the map ↑
        </button>
      </footer>
    </>
  )
}
