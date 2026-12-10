import { useId, type ReactNode } from 'react'
import { C } from '../lib/palette'

/**
 * Hand-drawn sticker art. Every sticker renders through the global `#diecut`
 * filter (see <StickerDefs/>) which adds the white die-cut border + shadow.
 */

const ink = { stroke: C.ink, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }

function Svg({ vb, children, title }: { vb: string; children: ReactNode; title: string }) {
  return (
    <svg viewBox={vb} role="img" aria-label={title} overflow="visible" className="sticker-svg">
      <g filter="url(#diecut)">{children}</g>
    </svg>
  )
}

export function StickerDefs() {
  return (
    <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
      <defs>
        <filter id="diecut" x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius="6.5" result="edge" />
          <feMorphology in="SourceAlpha" operator="dilate" radius="5.5" result="border" />
          <feGaussianBlur in="edge" stdDeviation="3.2" result="blur" />
          <feOffset in="blur" dy="3.5" result="off" />
          <feFlood floodColor={C.ink} floodOpacity="0.2" />
          <feComposite in2="off" operator="in" result="shadow" />
          <feFlood floodColor={C.line} />
          <feComposite in2="edge" operator="in" result="hair" />
          <feFlood floodColor="#ffffff" />
          <feComposite in2="border" operator="in" result="white" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="hair" />
            <feMergeNode in="white" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  )
}

export const Palm = () => (
  <Svg vb="0 0 124 140" title="Palm tree">
    <path d="M56 132 C58 110 56 86 61 58 L70 58 C66 86 68 110 70 132 Z" fill={C.khaki} {...ink} />
    <path d="M59 120 h10 M59 106 h9 M60 92 h9 M61 78 h8 M62 67 h7" stroke={C.ink} strokeWidth={2} strokeLinecap="round" />
    <g fill={C.olive} {...ink}>
      <path d="M66 58 C52 38 30 34 10 46 C30 43 46 48 66 58Z" />
      <path d="M66 58 C58 34 64 16 82 6 C72 26 70 40 66 58Z" />
      <path d="M66 58 C80 38 102 34 116 48 C98 45 84 50 66 58Z" />
      <path d="M66 58 C48 54 30 64 20 84 C36 70 50 64 66 58Z" />
      <path d="M66 58 C84 56 102 66 108 86 C94 72 82 66 66 58Z" />
    </g>
    <circle cx="61" cy="63" r="5" fill={C.ink} />
    <circle cx="71" cy="64" r="5" fill={C.ink} />
    <path d="M36 133 H96" {...ink} />
  </Svg>
)

export const Sun = () => {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2
    const p = (r: number, d: number) => `${(65 + Math.cos(a + d) * r).toFixed(2)},${(65 + Math.sin(a + d) * r).toFixed(2)}`
    return <polygon key={i} points={`${p(62, 0)} ${p(40, 0.2)} ${p(40, -0.2)}`} />
  })
  return (
    <Svg vb="0 0 130 130" title="Sun">
      <g fill={C.yellow} {...ink}>{rays}</g>
      <circle cx="65" cy="65" r="36" fill={C.yellow} {...ink} />
      <path d="M50 60 q5 -6 10 0 M70 60 q5 -6 10 0" fill="none" {...ink} />
      <path d="M52 74 q13 12 26 0" fill="none" {...ink} />
      <circle cx="48" cy="70" r="3.5" fill={C.olive} />
      <circle cx="82" cy="70" r="3.5" fill={C.olive} />
    </Svg>
  )
}

export const Wave = () => (
  <Svg vb="0 0 140 112" title="Wave">
    <path
      d="M6 100 C14 62 44 26 86 26 C114 26 132 46 128 66 C124 84 102 86 96 72 C92 62 100 54 108 58 C106 46 92 42 80 46 C58 54 48 80 54 100 Z"
      fill="#fff"
      {...ink}
    />
    <path d="M24 88 C30 66 48 46 70 40 M40 94 C44 76 54 62 68 56" fill="none" stroke={C.olive} strokeWidth={3} strokeLinecap="round" />
    <path d="M2 100 Q 19 90 36 100 T 70 100 T 104 100 T 138 100 V108 H2Z" fill={C.ink} {...ink} />
  </Svg>
)

export const Hello = () => {
  const n = 16
  const pts = Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? 54 : 66
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2
    return `${(70 + Math.cos(a) * r).toFixed(2)},${(70 + Math.sin(a) * r).toFixed(2)}`
  }).join(' ')
  return (
    <Svg vb="0 0 140 140" title="Hello">
      <polygon points={pts} fill={C.yellow} {...ink} />
      <text x="70" y="74" textAnchor="middle" fontFamily="Fraunces Variable, serif" fontSize="30" fill={C.ink}>
        Hello!
      </text>
      <text x="70" y="94" textAnchor="middle" fontFamily="Caveat Variable, cursive" fontSize="10" fontWeight="500" letterSpacing="1" fill={C.ink}>
        I'M JOSUE
      </text>
    </Svg>
  )
}

export const RoundBadge = ({ text = 'LAS VEGAS · SANTA BÁRBARA · HN · ' }: { text?: string }) => {
  const id = useId().replace(/:/g, '')
  return (
    <Svg vb="0 0 140 140" title={text}>
      <circle cx="70" cy="70" r="64" fill={C.ink} />
      <path id={`c${id}`} d="M70 70 m-47 0 a47 47 0 1 1 94 0 a47 47 0 1 1 -94 0" fill="none" />
      <g className="spin-slow" style={{ transformOrigin: '70px 70px' }}>
        <text fontFamily="Caveat Variable, cursive" fontSize="11.2" fontWeight="500" letterSpacing="2.2" fill="#fff">
          <textPath href={`#c${id}`}>{text + text}</textPath>
        </text>
      </g>
      <circle cx="70" cy="70" r="24" fill="#fff" />
      <path d="M70 46 a24 24 0 0 1 0 48z" fill={C.yellow} />
      <circle cx="70" cy="70" r="24" fill="none" stroke={C.ink} strokeWidth={2.5} />
    </Svg>
  )
}

export const Coffee = () => (
  <Svg vb="0 0 116 124" title="Coffee">
    <path d="M40 30 c-6 -8 6 -12 0 -22 M58 30 c-6 -8 6 -12 0 -22" fill="none" {...ink} />
    <path d="M78 60 C98 58 98 92 78 90" fill="none" stroke={C.ink} strokeWidth={9} strokeLinecap="round" />
    <path d="M78 60 C98 58 98 92 78 90" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
    <path d="M20 42 H82 V96 C82 108 74 116 62 116 H40 C28 116 20 108 20 96 Z" fill="#fff" {...ink} />
    <ellipse cx="51" cy="42" rx="31" ry="6" fill={C.ink} {...ink} />
    <circle cx="51" cy="78" r="13" fill={C.yellow} {...ink} strokeWidth={2.5} />
    <path d="M51 65 a13 13 0 0 1 0 26z" fill={C.ink} />
  </Svg>
)

export const Pin = () => (
  <Svg vb="0 0 92 124" title="Map pin">
    <path d="M46 118 C46 118 8 72 8 46 C8 24 25 8 46 8 C67 8 84 24 84 46 C84 72 46 118 46 118Z" fill={C.yellow} {...ink} />
    <circle cx="46" cy="46" r="15" fill="#fff" {...ink} />
    <circle cx="46" cy="46" r="5" fill={C.ink} />
  </Svg>
)

export const Stamp = ({ big = 'HN', line1 = 'LAS VEGAS · S.B.', line2 = '14.88°N 88.07°W' }) => {
  const id = useId().replace(/:/g, '')
  const holes: ReactNode[] = []
  for (let x = 8; x <= 104; x += 12) holes.push(<circle key={`t${x}`} cx={x} cy={4} r={4.5} />, <circle key={`b${x}`} cx={x} cy={132} r={4.5} />)
  for (let y = 16; y <= 124; y += 12) holes.push(<circle key={`l${y}`} cx={4} cy={y} r={4.5} />, <circle key={`r${y}`} cx={108} cy={y} r={4.5} />)
  return (
    <Svg vb="0 0 112 136" title={`Stamp ${line1}`}>
      <mask id={`m${id}`}>
        <rect width="112" height="136" fill="#fff" />
        <g fill="#000">{holes}</g>
      </mask>
      <rect x="0" y="0" width="112" height="136" fill={C.cream} mask={`url(#m${id})`} />
      <rect x="14" y="14" width="84" height="108" fill={C.khaki} stroke={C.ink} strokeWidth={2} />
      <path d="M14 92 L38 70 L52 82 L72 60 L98 88 V122 H14Z" fill={C.olive} stroke={C.ink} strokeWidth={2} strokeLinejoin="round" />
      <circle cx="56" cy="50" r="24" fill={C.yellow} stroke={C.ink} strokeWidth={2} />
      <text x="56" y="61" textAnchor="middle" fontFamily="Fraunces Variable, serif" fontSize="34" fill={C.ink}>
        {big}
      </text>
      <text x="56" y="106" textAnchor="middle" fontFamily="Caveat Variable, cursive" fontSize="8.4" fontWeight="700" letterSpacing="0.6" fill="#fff">
        {line1}
      </text>
      <text x="56" y="116" textAnchor="middle" fontFamily="Caveat Variable, cursive" fontSize="7" fontWeight="500" fill="#fff">
        {line2}
      </text>
    </Svg>
  )
}

export const Plane = () => (
  <Svg vb="0 0 140 104" title="Paper plane">
    <path d="M6 50 L132 8 L92 96 L66 64 Z" fill="#fff" {...ink} />
    <path d="M132 8 L66 64 L60 92 L76 72" fill={C.khaki} {...ink} />
    <path d="M6 50 L132 8" {...ink} />
  </Svg>
)

export const Bolt = () => (
  <Svg vb="0 0 84 124" title="Lightning bolt">
    <path d="M50 4 L8 70 H38 L30 120 L76 46 H46 Z" fill={C.yellow} {...ink} />
  </Svg>
)

export const Sparkle = ({ fill = C.yellow }: { fill?: string }) => (
  <Svg vb="0 0 100 100" title="Sparkle">
    <path d="M50 4 C54 34 66 46 96 50 C66 54 54 66 50 96 C46 66 34 54 4 50 C34 46 46 34 50 4Z" fill={fill} {...ink} />
  </Svg>
)

export const Mountain = () => (
  <Svg vb="0 0 140 112" title="Mountains">
    <circle cx="100" cy="32" r="18" fill={C.yellow} {...ink} />
    <path d="M6 102 L50 26 L74 64 L92 42 L134 102 Z" fill={C.olive} {...ink} />
    <path d="M50 26 L61 45 L55 42 L49 49 L43 43 L39 45 Z" fill="#fff" {...ink} strokeWidth={2.5} />
    <path d="M92 42 L100 54 L95 52 L90 57 L85 52 Z" fill="#fff" {...ink} strokeWidth={2.5} />
    <g fill={C.ink}>
      <path d="M24 102 L31 84 L38 102Z" />
      <path d="M36 102 L42 88 L48 102Z" />
      <path d="M100 102 L107 86 L114 102Z" />
    </g>
    <path d="M4 102 H136" {...ink} />
  </Svg>
)

/** Catmull–Rom → cubic Bézier closed path. */
export function smoothClosed(pts: number[][], tension = 1) {
  const n = pts.length
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    const c1x = p1[0] + ((p2[0] - p0[0]) / 6) * tension
    const c1y = p1[1] + ((p2[1] - p0[1]) / 6) * tension
    const c2x = p2[0] - ((p3[0] - p1[0]) / 6) * tension
    const c2y = p2[1] - ((p3[1] - p1[1]) / 6) * tension
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d + 'Z'
}

export const art = {
  palm: Palm,
  sun: Sun,
  wave: Wave,
  hello: Hello,
  badge: RoundBadge,
  coffee: Coffee,
  pin: Pin,
  stamp: Stamp,
  plane: Plane,
  bolt: Bolt,
  sparkle: Sparkle,
  mountain: Mountain,
}
export type ArtName = keyof typeof art
