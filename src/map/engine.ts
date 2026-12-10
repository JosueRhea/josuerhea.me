import { geoEquirectangular, geoGraticule10, geoPath, type GeoPermissibleObjects } from 'd3-geo'
import { feature, merge } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { Feature, FeatureCollection, MultiPolygon, Geometry } from 'geojson'
import countriesUrl from 'world-atlas/countries-110m.json?url'
import regionUrl from '../data/region-10m.json?url'
import { home, type LonLat } from '../content'
import { C } from '../lib/palette'
import { clamp, ease, lerp, range } from '../lib/math'

const RAD = Math.PI / 180
const HOME = home.coords
const HN = '340'
const REGION_IDS = new Set(['340', '320', '222', '558', '084'])

/** Real-world colours for the map + the town. */
const K = {
  // vivid, cel-shaded toon colours: flat bands + coloured outlines
  ocean: '#7fd0f0',
  oceanLine: '#ffffff',
  graticule: 'rgba(255,255,255,0.55)',
  land: '#a9dc78',
  coast: '#3f8a3c',
  grass: '#9cc95c',
  meadow: ['#a8cf62', '#91c158'],
  tuft: '#6cbf44',
  fields: ['#e6cc6a', '#b9d76c', '#8cc05a', '#e6cc6a', '#b9d76c', '#8cc05a'],
  fieldLine: 'rgba(70,96,40,0.35)',
  water: '#3cb4d8',
  waterDeep: '#2a9ce2',
  waterLight: '#a8e8fb',
  waterLine: '#1b6ea8',
  foam: '#ffffff',
  sand: '#f7df92',
  sandLine: '#e0b85a',
  asphalt: '#666b78',
  roadLine: '#33363f',
  lane: '#ffffff',
  laneYellow: '#ffd23f',
  street: '#efe0bf',
  plaza: '#f6e7c6',
  plazaLine: '#cfae74',
  soil: '#dcae6a',
  soilLine: '#a9773a',
  hill: '#6fcc55',
  hillShade: '#46a646',
  hillLight: '#a6e97c',
  hillLine: '#2b6c34',
  leaf: [
    { lit: '#62c34a', shade: '#3f9f3d' },
    { lit: '#75ce4f', shade: '#4aa940' },
    { lit: '#56b94a', shade: '#35903a' },
    { lit: '#8bd55b', shade: '#5bae45' },
  ],
  leafLight: '#b0ec80',
  leafLine: '#1f6a2e',
  pine: '#2fa25b',
  pineShade: '#1f8048',
  pineLight: '#62cc7f',
  pineLine: '#165a33',
  trunk: '#8a5a32',
  coffee: '#3c9b40',
  coffeeLight: '#74cc5c',
  coffeeLine: '#1d5e29',
  cherry: '#ff4733',
  walls: ['#fff7e2', '#ffd98a', '#a9e2f2', '#ffb79c', '#fff7e2', '#c9f1a2'],
  roof: '#ee5b3b',
  roofShade: '#c8432b',
  roofLight: '#ff9466',
  houseLine: '#6a3022',
  door: '#8c4a2a',
  window: '#6fd3f3',
  gold: '#ffc933',
  shadow: 'rgba(24,96,34,0.3)',
  label: '#1b2f4a',
  labelWater: '#ffffff',
  halo: 'rgba(255,255,255,0.95)',
} as const

type MapData = {
  land: Feature<MultiPolygon>
  landOutsideRegion: Feature<MultiPolygon>
  region: FeatureCollection
  hnCoarse: Feature<Geometry>
  hnFine: Feature<Geometry>
}

export async function loadMapData(): Promise<MapData> {
  const [world, region] = await Promise.all([countriesUrl, regionUrl].map((u) => fetch(u).then((r) => r.json())))
  const topo = world as Topology
  const countries = topo.objects.countries as GeometryCollection
  const regionFc = region.countries as FeatureCollection
  return {
    land: feature(topo, topo.objects.land) as unknown as Feature<MultiPolygon>,
    landOutsideRegion: {
      type: 'Feature',
      properties: {},
      geometry: merge(topo, countries.geometries.filter((g) => !REGION_IDS.has(String(g.id))) as never),
    },
    region: regionFc,
    hnCoarse: (feature(topo, countries) as unknown as FeatureCollection).features.find((f) => f.id === HN)!,
    hnFine: regionFc.features.find((f) => f.properties?.id === HN)!,
  }
}

/* ------------------------------------------------------------------ */
/* View                                                                 */
/* ------------------------------------------------------------------ */

export type View = {
  scale: number
  centerLat: number
  tx: number
  ty: number
  localness: number // 1 in the illustrated close-up
}

/** The whole story is one zoom: town → region → the world map, then it holds. */
export const T = { zoomStart: 0.05, zoomEnd: 0.8 }

export function localScale(w: number, h: number) {
  const span = w < 700 ? 0.3 : 0.62
  return Math.min(w / (span * RAD), h / (span * 0.68 * RAD))
}

export function worldScale(w: number, h: number) {
  // the final map always covers the screen, pole to pole (phones get the Americas)
  return Math.max(w / (2 * Math.PI), h / Math.PI) * 1.02
}

export function computeView(p: number, w: number, h: number): View {
  const sLocal = localScale(w, h)
  const sWorld = worldScale(w, h)
  const zl = range(p, T.zoomStart, T.zoomEnd)
  const z = ease.inOutCubic(zl)
  const scale = Math.exp(lerp(Math.log(sLocal), Math.log(sWorld), z))

  // Town stays dead-center until the world map, where it drifts to its real spot.
  const ay = lerp(h / 2, h / 2 - sWorld * HOME[1] * RAD, z)

  return {
    scale,
    centerLat: (HOME[1] * RAD + (ay - h / 2) / scale) / RAD,
    tx: w / 2,
    ty: h / 2,
    localness: 1 - ease.inOutSine(range(zl, 0.11, 0.53)),
  }
}

/* ------------------------------------------------------------------ */
/* The town, as a little island vignette (illustrative, not survey data) */
/* ------------------------------------------------------------------ */

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LAKE: LonLat[] = [
  [-87.992, 14.958], [-87.972, 14.952], [-87.955, 14.935], [-87.947, 14.905], [-87.95, 14.875],
  [-87.944, 14.85], [-87.952, 14.82], [-87.966, 14.798], [-87.986, 14.79], [-88.004, 14.8],
  [-88.012, 14.825], [-88.006, 14.85], [-88.016, 14.875], [-88.014, 14.91], [-88.006, 14.94], [-87.992, 14.958],
]

type Road = { pts: LonLat[]; major: boolean }
const ROADS: Road[] = [
  // highway east of the lake
  { major: true, pts: [[-87.935, 14.62], [-87.932, 14.76], [-87.935, 14.81], [-87.93, 14.87], [-87.928, 14.93], [-87.935, 14.99], [-87.94, 15.12]] },
  // town → south shore of the lake → highway
  { major: false, pts: [HOME, [-88.06, 14.872], [-88.045, 14.86], [-88.03, 14.85], [-88.02, 14.83], [-88.0, 14.795], [-87.975, 14.782], [-87.95, 14.79], [-87.935, 14.81]] },
  // along the west shore, north
  { major: false, pts: [[-88.03, 14.85], [-88.03, 14.88], [-88.026, 14.92], [-88.012, 14.96], [-87.99, 14.99], [-87.97, 15.03], [-87.95, 15.1]] },
  // west, into the hills
  { major: false, pts: [HOME, [-88.09, 14.88], [-88.11, 14.874], [-88.13, 14.88], [-88.16, 14.875], [-88.2, 14.86], [-88.26, 14.85], [-88.34, 14.86]] },
  // south, out of town
  { major: false, pts: [HOME, [-88.08, 14.86], [-88.085, 14.83], [-88.07, 14.79], [-88.075, 14.74], [-88.06, 14.66]] },
]
const RIVER: LonLat[] = [[-87.97, 14.954], [-87.962, 14.975], [-87.968, 14.995], [-87.955, 15.02], [-87.958, 15.05], [-87.95, 15.09]]

const PEAKS: { c: LonLat; s: number }[] = [
  { c: [-88.155, 14.95], s: 1.3 },
  { c: [-88.12, 14.968], s: 1 },
  { c: [-88.19, 14.93], s: 0.9 },
  { c: [-88.1, 14.995], s: 0.8 },
  { c: [-88.215, 14.97], s: 0.75 },
  { c: [-87.88, 14.75], s: 0.9 },
  { c: [-87.86, 14.79], s: 0.7 },
  { c: [-88.2, 14.76], s: 0.7 },
]

const COFFEE: { c: LonLat; rows: number; cols: number }[] = [
  { c: [-88.115, 14.83], rows: 6, cols: 9 },
  { c: [-88.045, 14.93], rows: 5, cols: 8 },
  { c: [-87.895, 14.9], rows: 6, cols: 8 },
  { c: [-88.16, 14.8], rows: 5, cols: 9 },
]

/** The island: an oval of land that fades into the white page. */
const ISLE = { c: [HOME[0] - 0.02, HOME[1]] as LonLat, rx: 0.35, ry: 0.225 }
const BOUNDS = { lonMin: HOME[0] - 0.38, lonMax: HOME[0] + 0.34, latMin: HOME[1] - 0.25, latMax: HOME[1] + 0.25 }
const isleE = (c: LonLat) => ((c[0] - ISLE.c[0]) / ISLE.rx) ** 2 + ((c[1] - ISLE.c[1]) / ISLE.ry) ** 2

const insideLake = (p: LonLat) => {
  let inside = false
  for (let i = 0, j = LAKE.length - 1; i < LAKE.length; j = i++) {
    const [xi, yi] = LAKE[i]
    const [xj, yj] = LAKE[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const nearLine = (p: LonLat, pts: LonLat[], d: number) => {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i]
    const dx = bx - ax
    const dy = by - ay
    const t = clamp(((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy))
    if (Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy) < d) return true
  }
  return false
}

// the town is a tiny grid of blocks around the plaza
const STEP: LonLat = [0.0105, 0.0078]
const TOWN_R: LonLat = [0.036, 0.02]
const inTown = (c: LonLat, pad = 1) => ((c[0] - HOME[0]) / (TOWN_R[0] * pad)) ** 2 + ((c[1] - HOME[1]) / (TOWN_R[1] * pad)) ** 2 < 1

const HOUSES = (() => {
  const r = rng(11)
  const out: { c: LonLat; w: number; wall: string }[] = []
  for (let gx = -2; gx <= 2; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      if (gx === 0 && gy >= 0) continue // plaza + the church behind it
      if (Math.abs(gx) === 2 && gy !== 0 && r() < 0.35) continue
      const c: LonLat = [HOME[0] + gx * STEP[0] + (r() - 0.5) * STEP[0] * 0.16, HOME[1] + gy * STEP[1] + (r() - 0.5) * STEP[1] * 0.1]
      out.push({ c, w: 0.9 + r() * 0.3, wall: K.walls[Math.floor(r() * K.walls.length)] })
    }
  }
  return out
})()

const TREES = (() => {
  const r = rng(42)
  const out: { c: LonLat; pine: boolean; s: number; tone: number }[] = []
  let guard = 0
  while (out.length < 300 && guard++ < 20000) {
    const c: LonLat = [BOUNDS.lonMin + r() * (BOUNDS.lonMax - BOUNDS.lonMin), BOUNDS.latMin + r() * (BOUNDS.latMax - BOUNDS.latMin)]
    // denser in the middle, thinning out toward the island's edge
    const e = isleE(c) / 0.82
    if (e > 1 || r() < e * e) continue
    if (insideLake(c) || inTown(c, 1.25)) continue
    if (ROADS.some((rd) => nearLine(c, rd.pts, rd.major ? 0.008 : 0.006)) || nearLine(c, RIVER, 0.005)) continue
    if (PEAKS.some((p) => Math.hypot(c[0] - p.c[0], (c[1] - p.c[1]) * 1.4) < 0.026 * p.s)) continue
    if (COFFEE.some((f) => Math.abs(c[0] - f.c[0]) < 0.026 && c[1] < f.c[1] + 0.006 && c[1] > f.c[1] - f.rows * 0.0052)) continue
    // pines up in the hills to the west, broadleaf everywhere else
    const pine = r() < (c[0] < HOME[0] - 0.06 && c[1] > HOME[1] + 0.02 ? 0.7 : 0.18)
    out.push({ c, pine, s: 0.75 + r() * 0.55, tone: Math.floor(r() * K.leaf.length) })
  }
  return out
})()

const FIELDS = (() => {
  const r = rng(5)
  const out: { c: LonLat; w: number; h: number; a: number; color: string }[] = []
  let guard = 0
  while (out.length < 46 && guard++ < 4000) {
    const c: LonLat = [ISLE.c[0] + (r() - 0.5) * 2 * ISLE.rx, ISLE.c[1] + (r() - 0.5) * 2 * ISLE.ry]
    if (isleE(c) > 0.75 || insideLake(c) || inTown(c)) continue
    out.push({ c, w: 0.018 + r() * 0.03, h: 0.012 + r() * 0.022, a: (r() - 0.5) * 0.7, color: K.fields[Math.floor(r() * K.fields.length)] })
  }
  return out
})()

const CLOUDS = [
  { x: 0.1, y: 0.2, s: 1.1, v: 0.008 },
  { x: 0.72, y: 0.12, s: 0.85, v: 0.012 },
  { x: 0.38, y: 0.84, s: 1, v: 0.006 },
  { x: 0.92, y: 0.64, s: 0.75, v: 0.01 },
]

type Island = { canvas: HTMLCanvasElement; ppd: number; key: string }

/** Everything the 3D town needs: the same places the 2D map draws. */
export const TOWN = { HOME, LAKE, ROADS, PEAKS, COFFEE, TREES, HOUSES, CLOUDS, BOUNDS, STEP, insideLake }
export type { LonLat }

/** The flat ground (fields, roads, coffee soil, beach) as one big texture for the 3D terrain. */
export function paintGround(ppd: number) {
  return buildIsland(ppd, 1, true).canvas
}

/** Paints the whole town once. Scrolling only moves/scales this bitmap. */
function buildIsland(ppd: number, dpr: number, groundOnly = false): Island {
  const W = (BOUNDS.lonMax - BOUNDS.lonMin) * ppd
  const H = (BOUNDS.latMax - BOUNDS.latMin) * ppd
  const res = Math.min(dpr, Math.sqrt(12e6 / (W * H)))
  const make = () => {
    const c = document.createElement('canvas')
    c.width = Math.ceil(W * res)
    c.height = Math.ceil(H * res)
    const g = c.getContext('2d')!
    g.scale(res, res)
    g.lineJoin = 'round'
    g.lineCap = 'round'
    return [c, g] as const
  }
  const P = (c: LonLat): [number, number] => [(c[0] - BOUNDS.lonMin) * ppd, (BOUNDS.latMax - c[1]) * ppd]
  const u = Math.max(0.6, ppd / 2100) // glyph unit
  const line = (g: CanvasRenderingContext2D, pts: LonLat[]) => {
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p))))
  }

  /* --- ground layer: everything flat, faded out at the edge --- */
  const [ground, gg] = make()
  gg.fillStyle = K.grass
  gg.fillRect(0, 0, W, H)
  if (groundOnly) {
    // cartoon meadow: big crisp-edged patches of lighter, warmer and deeper grass
    const pr = rng(77)
    const blob = (x: number, y: number, r: number, fill: string) => {
      gg.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + pr()
        const rr = r * (0.45 + pr() * 0.4)
        gg.moveTo(x + Math.cos(a) * r * 0.5 + rr, y + Math.sin(a) * r * 0.32)
        gg.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.32, rr, rr * 0.72, 0, 0, Math.PI * 2)
      }
      gg.fillStyle = fill
      gg.fill()
    }
    for (let i = 0; i < 26; i++) {
      const c: LonLat = [BOUNDS.lonMin + pr() * (BOUNDS.lonMax - BOUNDS.lonMin), BOUNDS.latMin + pr() * (BOUNDS.latMax - BOUNDS.latMin)]
      const [x, y] = P(c)
      blob(x, y, (120 + pr() * 140) * u, K.meadow[i % K.meadow.length])
    }
  }
  // patchwork fields, some with crop rows
  FIELDS.forEach((f, idx) => {
    // in 3D the peaks are real hills: keep the painted fields off their slopes
    if (groundOnly && (idx % 2 === 1 || PEAKS.some((pk) => Math.hypot(f.c[0] - pk.c[0], f.c[1] - pk.c[1]) < 0.05 * pk.s))) return
    const [x, y] = P(f.c)
    const fw = f.w * ppd
    const fh = f.h * ppd
    gg.save()
    gg.translate(x, y)
    gg.rotate(f.a)
    gg.beginPath()
    gg.roundRect(-fw / 2, -fh / 2, fw, fh, 5 * u)
    gg.fillStyle = f.color
    gg.fill()
    if (idx % 2 === 0) {
      gg.save()
      gg.clip()
      gg.strokeStyle = 'rgba(30,90,20,0.16)'
      gg.lineWidth = 2 * u
      for (let rx = -fw / 2 + 5 * u; rx < fw / 2; rx += 7 * u) {
        gg.beginPath()
        gg.moveTo(rx, -fh / 2)
        gg.lineTo(rx, fh / 2)
        gg.stroke()
      }
      gg.restore()
    }
    gg.strokeStyle = K.fieldLine
    gg.lineWidth = 1.8 * u
    gg.stroke()
    gg.restore()
  })
  // little grass tufts instead of texture
  if (!groundOnly) {
    const tr = rng(31)
    gg.strokeStyle = K.tuft
    gg.lineWidth = 1.5 * u
    for (let i = 0; i < 700; i++) {
      const c: LonLat = [ISLE.c[0] + (tr() - 0.5) * 2 * ISLE.rx, ISLE.c[1] + (tr() - 0.5) * 2 * ISLE.ry]
      if (isleE(c) > 0.8 || insideLake(c) || inTown(c, 1.2)) continue
      const [x, y] = P(c)
      const t = 3 * u
      gg.beginPath()
      gg.moveTo(x - t, y - t * 0.9)
      gg.lineTo(x - t * 0.35, y)
      gg.lineTo(x, y - t * 1.2)
      gg.lineTo(x + t * 0.35, y)
      gg.lineTo(x + t, y - t * 0.9)
      gg.stroke()
    }
  }
  // coffee: neat rows of glossy bushes with red cherries
  const cr = rng(9)
  for (const f of COFFEE) {
    const [cx, cy] = P(f.c)
    const gap = 9 * u
    gg.beginPath()
    gg.roundRect(cx - (f.cols / 2) * gap - 4 * u, cy - 6 * u, f.cols * gap + 8 * u, f.rows * gap + 6 * u, 6 * u)
    gg.fillStyle = K.soil
    gg.fill()
    gg.strokeStyle = K.soilLine
    gg.lineWidth = 1.8 * u
    gg.stroke()
    for (let row = 0; row < f.rows && !groundOnly; row++) {
      for (let i = 0; i < f.cols; i++) {
        const x = cx + (i - (f.cols - 1) / 2) * gap
        const y = cy + row * gap
        gg.beginPath()
        gg.arc(x, y, 3.4 * u, 0, Math.PI * 2)
        gg.strokeStyle = K.coffeeLine
        gg.lineWidth = 1.6 * u
        gg.stroke()
        gg.fillStyle = K.coffee
        gg.fill()
        gg.beginPath()
        gg.arc(x - 1 * u, y - 1 * u, 1.5 * u, 0, Math.PI * 2)
        gg.fillStyle = K.coffeeLight
        gg.fill()
        if (cr() < 0.35) {
          gg.beginPath()
          gg.arc(x + 1.4 * u, y + 1.2 * u, 1.2 * u, 0, Math.PI * 2)
          gg.fillStyle = K.cherry
          gg.fill()
        }
      }
    }
  }
  // river: outline, water, a bright streak
  line(gg, RIVER)
  gg.strokeStyle = K.waterLine
  gg.lineWidth = 9 * u
  gg.stroke()
  gg.strokeStyle = K.water
  gg.lineWidth = 6 * u
  gg.stroke()
  gg.strokeStyle = K.waterLight
  gg.lineWidth = 1.6 * u
  gg.stroke()
  // lake: sandy beach, deep water, a lighter shallow band and a white foam line at the shore
  line(gg, LAKE)
  gg.closePath()
  gg.strokeStyle = K.sandLine
  gg.lineWidth = 20 * u
  gg.stroke()
  gg.strokeStyle = K.sand
  gg.lineWidth = 16 * u
  gg.stroke()
  gg.fillStyle = K.waterDeep
  gg.fill()
  gg.save()
  gg.clip()
  gg.strokeStyle = K.water
  gg.lineWidth = 34 * u
  gg.stroke()
  gg.strokeStyle = K.foam
  gg.lineWidth = 8 * u
  gg.stroke()
  // cartoon glints
  gg.fillStyle = 'rgba(255,255,255,0.55)'
  for (const [lo, la, rw] of [[-87.99, 14.92, 14], [-87.97, 14.86, 10], [-87.985, 14.82, 12]] as const) {
    const [x, y] = P([lo, la])
    gg.beginPath()
    gg.ellipse(x, y, rw * u, 2.6 * u, -0.2, 0, Math.PI * 2)
    gg.fill()
  }
  gg.restore()
  gg.strokeStyle = K.waterLine
  gg.lineWidth = 2.6 * u
  gg.stroke()
  // town streets: a small grid around the plaza
  const [hx, hy] = P(HOME)
  gg.strokeStyle = K.street
  gg.lineWidth = 3.6 * u
  for (const gx of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    gg.beginPath()
    gg.moveTo(hx + gx * STEP[0] * ppd, hy - 1.75 * STEP[1] * ppd)
    gg.lineTo(hx + gx * STEP[0] * ppd, hy + 1.75 * STEP[1] * ppd)
    gg.stroke()
  }
  for (const gy of [-1.5, -0.5, 0.5, 1.5]) {
    gg.beginPath()
    gg.moveTo(hx - 2.75 * STEP[0] * ppd, hy + gy * STEP[1] * ppd)
    gg.lineTo(hx + 2.75 * STEP[0] * ppd, hy + gy * STEP[1] * ppd)
    gg.stroke()
  }
  // roads: dark outline, asphalt, lane markings
  for (const rd of ROADS) {
    const w = (rd.major ? 9 : 6.5) * u
    line(gg, rd.pts)
    gg.strokeStyle = K.roadLine
    gg.lineWidth = w + 3.4 * u
    gg.stroke()
    gg.strokeStyle = K.asphalt
    gg.lineWidth = w
    gg.stroke()
    gg.setLineDash(rd.major ? [7 * u, 6 * u] : [5 * u, 7 * u])
    gg.strokeStyle = rd.major ? K.laneYellow : K.lane
    gg.lineWidth = 1.4 * u
    gg.stroke()
    gg.setLineDash([])
  }
  // plaza with a little fountain
  {
    const pw = STEP[0] * ppd * 0.78
    const ph = STEP[1] * ppd * 0.78
    gg.beginPath()
    gg.roundRect(hx - pw / 2, hy - ph / 2, pw, ph, 3 * u)
    gg.fillStyle = K.plaza
    gg.fill()
    gg.strokeStyle = K.plazaLine
    gg.lineWidth = 1.4 * u
    gg.stroke()
    gg.beginPath()
    gg.arc(hx, hy + ph * 0.12, 2.8 * u, 0, Math.PI * 2)
    gg.fillStyle = K.water
    gg.fill()
    gg.strokeStyle = K.waterLine
    gg.lineWidth = 1.2 * u
    gg.stroke()
  }
  // fade the ground into the page: an oval vignette
  {
    const [x, y] = P(ISLE.c)
    gg.save()
    gg.globalCompositeOperation = 'destination-in'
    gg.translate(x, y)
    gg.scale(ISLE.rx * ppd, ISLE.ry * ppd)
    const m = gg.createRadialGradient(0, 0, 0, 0, 0, 1)
    m.addColorStop(0, '#000')
    m.addColorStop(0.62, '#000')
    m.addColorStop(0.84, 'rgba(0,0,0,0.55)')
    m.addColorStop(1, 'rgba(0,0,0,0)')
    gg.fillStyle = m
    gg.fillRect(-10, -10, 20, 20)
    gg.restore()
  }

  if (groundOnly) return { canvas: ground, ppd, key: '' }

  /* --- objects, painted back to front, cel-shaded: flat bands + coloured outlines --- */
  const [canvas, g] = make()
  g.drawImage(ground, 0, 0, W, H)

  const shadow = (x: number, y: number, rx: number, ry: number) => {
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fillStyle = K.shadow
    g.fill()
  }
  /** stroke first, then fill: only the outer half of the line survives, like a toon outline */
  const outlineFill = (fill: string, line: string, width: number) => {
    g.strokeStyle = line
    g.lineWidth = width
    g.stroke()
    g.fillStyle = fill
    g.fill()
  }
  const things: { y: number; draw: () => void }[] = []

  for (const pk of PEAKS) {
    const [x, y] = P(pk.c)
    const s = pk.s * u * 1.15
    const silhouette = () => {
      g.beginPath()
      g.moveTo(x - 72 * s, y + 38 * s)
      g.bezierCurveTo(x - 46 * s, y - 4 * s, x - 18 * s, y - 52 * s, x, y - 54 * s)
      g.bezierCurveTo(x + 22 * s, y - 52 * s, x + 50 * s, y - 2 * s, x + 76 * s, y + 38 * s)
      g.closePath()
    }
    things.push({
      y: y + 38 * s,
      draw: () => {
        shadow(x + 10 * s, y + 38 * s, 80 * s, 12 * s)
        silhouette()
        outlineFill(K.hill, K.hillLine, 5 * u)
        // shadow side, with a hard zig-zag terminator
        g.save()
        silhouette()
        g.clip()
        g.beginPath()
        g.moveTo(x, y - 60 * s)
        g.lineTo(x + 6 * s, y - 34 * s)
        g.lineTo(x - 2 * s, y - 22 * s)
        g.lineTo(x + 10 * s, y - 4 * s)
        g.lineTo(x + 2 * s, y + 10 * s)
        g.lineTo(x + 16 * s, y + 42 * s)
        g.lineTo(x + 90 * s, y + 42 * s)
        g.lineTo(x + 90 * s, y - 60 * s)
        g.closePath()
        g.fillStyle = K.hillShade
        g.fill()
        // a flat highlight band down the lit ridge
        g.beginPath()
        g.moveTo(x - 3 * s, y - 50 * s)
        g.lineTo(x - 14 * s, y - 30 * s)
        g.lineTo(x - 30 * s, y + 6 * s)
        g.lineTo(x - 22 * s, y + 4 * s)
        g.lineTo(x - 8 * s, y - 28 * s)
        g.closePath()
        g.fillStyle = K.hillLight
        g.fill()
        g.restore()
      },
    })
  }

  for (const t of TREES) {
    const [x, y] = P(t.c)
    const s = t.s * u
    const tone = K.leaf[t.tone]
    things.push({
      y,
      draw: t.pine
        ? () => {
            shadow(x + 4 * s, y + 1 * s, 8 * s, 2.8 * s)
            g.fillStyle = K.trunk
            g.fillRect(x - 1.4 * s, y - 3 * s, 2.8 * s, 4 * s)
            g.beginPath()
            g.moveTo(x, y - 23 * s)
            g.lineTo(x + 9 * s, y - 2 * s)
            g.lineTo(x - 9 * s, y - 2 * s)
            g.closePath()
            outlineFill(K.pine, K.pineLine, 2.6 * u)
            g.beginPath()
            g.moveTo(x, y - 23 * s)
            g.lineTo(x + 9 * s, y - 2 * s)
            g.lineTo(x + 1 * s, y - 2 * s)
            g.closePath()
            g.fillStyle = K.pineShade
            g.fill()
            g.beginPath()
            g.moveTo(x - 1 * s, y - 19 * s)
            g.lineTo(x - 5 * s, y - 8 * s)
            g.lineTo(x - 3 * s, y - 8 * s)
            g.closePath()
            g.fillStyle = K.pineLight
            g.fill()
          }
        : () => {
            shadow(x + 4 * s, y + 1 * s, 9 * s, 3 * s)
            g.fillStyle = K.trunk
            g.fillRect(x - 1.5 * s, y - 6 * s, 3 * s, 7 * s)
            g.beginPath()
            g.arc(x, y - 11 * s, 8.5 * s, 0, Math.PI * 2)
            outlineFill(tone.shade, K.leafLine, 2.6 * u)
            g.beginPath()
            g.arc(x - 1.8 * s, y - 12.8 * s, 6.8 * s, 0, Math.PI * 2)
            g.fillStyle = tone.lit
            g.fill()
            g.beginPath()
            g.arc(x - 3.6 * s, y - 15.4 * s, 2.4 * s, 0, Math.PI * 2)
            g.fillStyle = K.leafLight
            g.fill()
          },
    })
  }

  for (const hs of HOUSES) {
    const [x, y] = P(hs.c)
    const w = 10 * u * hs.w
    const h = 6.5 * u
    const rh = 4.8 * u
    things.push({
      y,
      draw: () => {
        g.save()
        g.translate(x, y)
        g.scale(1.35, 1.35)
        g.translate(-x, -y)
        shadow(x + 2.4 * u, y + 0.6 * u, w * 0.64, 2 * u)
        g.beginPath()
        g.rect(x - w / 2, y - h, w, h)
        outlineFill(hs.wall, K.houseLine, 1.6 * u)
        g.fillStyle = 'rgba(80,40,20,0.14)'
        g.fillRect(x + w / 2 - w * 0.28, y - h, w * 0.28, h)
        // hipped terracotta roof, lit + shaded halves
        g.beginPath()
        g.moveTo(x - w / 2 - 1.4 * u, y - h + 0.6 * u)
        g.lineTo(x + w / 2 + 1.4 * u, y - h + 0.6 * u)
        g.lineTo(x + w / 2 - 2 * u, y - h - rh)
        g.lineTo(x - w / 2 + 2 * u, y - h - rh)
        g.closePath()
        outlineFill(K.roof, K.houseLine, 1.6 * u)
        g.beginPath()
        g.moveTo(x + w * 0.1, y - h + 0.6 * u)
        g.lineTo(x + w / 2 + 1.4 * u, y - h + 0.6 * u)
        g.lineTo(x + w / 2 - 2 * u, y - h - rh)
        g.lineTo(x + w * 0.1 + 1 * u, y - h - rh)
        g.closePath()
        g.fillStyle = K.roofShade
        g.fill()
        g.fillStyle = K.roofLight
        g.fillRect(x - w / 2 + 2.2 * u, y - h - rh + 0.4 * u, w * 0.45, 1.2 * u)
        // door + window
        g.fillStyle = K.door
        g.fillRect(x - w * 0.18 - 1 * u, y - 3.8 * u, 2.4 * u, 3.8 * u)
        if (w > 9.5 * u) {
          g.fillStyle = K.window
          g.fillRect(x + w * 0.06, y - 4.8 * u, 2.4 * u, 2.2 * u)
        }
        g.restore()
      },
    })
  }

  // the church: white, twin bell towers, on the north side of the plaza
  {
    const [x, y] = P([HOME[0], HOME[1] + STEP[1] * 0.42])
    const s = u * 1.45
    const lw = 1.3 * s
    things.push({
      y,
      draw: () => {
        shadow(x + 3 * s, y + 1 * s, 18 * s, 3.6 * s)
        g.beginPath()
        g.rect(x - 9 * s, y - 13 * s, 18 * s, 13 * s)
        outlineFill('#fffdf5', K.houseLine, lw)
        g.beginPath()
        g.moveTo(x - 10.5 * s, y - 13 * s)
        g.lineTo(x, y - 20 * s)
        g.lineTo(x + 10.5 * s, y - 13 * s)
        g.closePath()
        outlineFill(K.roof, K.houseLine, lw)
        for (const side of [-1, 1]) {
          const tx = x + side * 12 * s
          g.beginPath()
          g.rect(tx - 3.4 * s, y - 24 * s, 6.8 * s, 24 * s)
          outlineFill('#fffdf5', K.houseLine, lw)
          if (side > 0) {
            g.fillStyle = 'rgba(80,40,20,0.12)'
            g.fillRect(tx + 0.6 * s, y - 24 * s, 2.8 * s, 24 * s)
          }
          g.fillStyle = K.door
          g.beginPath()
          g.roundRect(tx - 1.4 * s, y - 20 * s, 2.8 * s, 4 * s, [1.4 * s, 1.4 * s, 0, 0])
          g.fill()
          g.beginPath()
          g.arc(tx, y - 24 * s, 3.8 * s, Math.PI, 0)
          g.closePath()
          outlineFill(K.roof, K.houseLine, lw)
          g.fillStyle = K.gold
          g.fillRect(tx - 0.55 * s, y - 31.5 * s, 1.1 * s, 4.5 * s)
          g.fillRect(tx - 1.7 * s, y - 30.3 * s, 3.4 * s, 1.1 * s)
        }
        g.fillStyle = K.door
        g.beginPath()
        g.roundRect(x - 2.4 * s, y - 7 * s, 4.8 * s, 7 * s, [2.4 * s, 2.4 * s, 0, 0])
        g.fill()
        g.beginPath()
        g.arc(x, y - 15.5 * s, 1.7 * s, 0, Math.PI * 2)
        g.fillStyle = K.window
        g.fill()
      },
    })
  }
  // plaza trees
  for (const dx of [-0.3, 0.3]) {
    const [x, y] = P([HOME[0] + dx * STEP[0], HOME[1] - 0.3 * STEP[1]])
    things.push({
      y,
      draw: () => {
        shadow(x + 2 * u, y + 0.5 * u, 4 * u, 1.5 * u)
        g.beginPath()
        g.arc(x, y - 4 * u, 4 * u, 0, Math.PI * 2)
        outlineFill(K.leaf[1].lit, K.leafLine, 1.6 * u)
      },
    })
  }

  things.sort((a, b) => a.y - b.y).forEach((t) => t.draw())

  /* --- map labels --- */
  const spaced = (text: string, x: number, y: number, spacing: number, fill: string, halo: boolean | string = true) => {
    // canvas letter-spacing isn't everywhere yet, so lay the letters out by hand
    const widths = [...text].map((ch) => g.measureText(ch).width)
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (widths.length - 1)
    let cx = x - total / 2
    ;[...text].forEach((ch, i) => {
      if (halo) {
        g.strokeStyle = typeof halo === 'string' ? halo : K.halo
        g.lineWidth = 4 * u
        g.strokeText(ch, cx, y)
      }
      g.fillStyle = fill
      g.fillText(ch, cx, y)
      cx += widths[i] + spacing
    })
  }
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.lineJoin = 'round'
  {
    const [x, y] = P([HOME[0], HOME[1] - STEP[1] * 2.45])
    // a little paper plate, so roads can run underneath
    g.beginPath()
    g.roundRect(x - 78 * u, y - 13 * u, 156 * u, 38 * u, 5 * u)
    // toon sign: a hard drop shadow, a thick outline, flat cream face
    g.save()
    g.translate(0, 3 * u)
    g.fillStyle = K.label
    g.fill()
    g.restore()
    g.lineWidth = 2.4 * u
    g.strokeStyle = K.label
    g.stroke()
    g.fillStyle = '#fff9e8'
    g.fill()
    g.font = `700 ${15 * u}px "Fraunces Variable", Georgia, serif`
    spaced('LAS VEGAS', x, y, 3.2 * u, K.label)
    g.font = `italic 400 ${10.5 * u}px "Fraunces Variable", Georgia, serif`
    spaced('Santa Bárbara, Honduras', x, y + 15 * u, 0.6 * u, K.label)
  }
  {
    const [x, y] = P([-87.982, 14.872])
    g.save()
    g.translate(x, y)
    g.rotate(-Math.PI / 2 + 0.12)
    g.font = `italic 500 ${15 * u}px "Fraunces Variable", Georgia, serif`
    spaced('Lago de Yojoa', 0, 0, 3 * u, '#ffffff', K.waterLine)
    g.restore()
  }
  {
    const [x, y] = P([-88.165, 14.9])
    g.font = `italic 600 ${11.5 * u}px "Fraunces Variable", Georgia, serif`
    spaced('Montaña de Santa Bárbara', x, y, 1.6 * u, K.label)
  }
  // highway shield
  {
    const [x, y] = P([-87.931, 14.84])
    const sw = 30 * u
    const sh = 17 * u
    g.beginPath()
    g.roundRect(x - sw / 2, y - sh / 2, sw, sh, 4 * u)
    g.fillStyle = '#f4f1e8'
    g.fill()
    g.lineWidth = 1.6 * u
    g.strokeStyle = K.label
    g.stroke()
    g.font = `700 ${9.5 * u}px "Fraunces Variable", Georgia, serif`
    spaced('CA-5', x, y + 0.5 * u, 0.4 * u, K.label, false)
  }
  // handwritten tags on the coffee
  g.font = `600 ${15 * u}px "Caveat Variable", cursive`
  for (const f of [COFFEE[0], COFFEE[1]]) {
    const [x, y] = P(f.c)
    spaced('café', x, y - 14 * u, 0.5 * u, K.label)
  }
  // compass + scale bar, out in the white margin
  {
    const [x, y] = P([HOME[0] + 0.19, HOME[1] - 0.155])
    const r = 27 * u
    g.save()
    g.translate(x, y)
    g.strokeStyle = K.label
    g.lineWidth = 1.2 * u
    g.beginPath()
    g.arc(0, 0, r * 0.62, 0, Math.PI * 2)
    g.stroke()
    for (const [a, len, dark] of [
      [0, 1, true],
      [Math.PI, 1, false],
      [Math.PI / 2, 0.62, false],
      [-Math.PI / 2, 0.62, false],
    ] as const) {
      g.save()
      g.rotate(a)
      g.beginPath()
      g.moveTo(0, -r * len)
      g.lineTo(r * 0.16, 0)
      g.lineTo(-r * 0.16, 0)
      g.closePath()
      g.fillStyle = dark ? K.label : '#f4f1e8'
      g.fill()
      g.stroke()
      g.restore()
    }
    g.font = `700 ${10 * u}px "Fraunces Variable", Georgia, serif`
    spaced('N', 0, -r - 9 * u, 0, K.label, false)
    g.restore()

    // 5 km, measured at this latitude
    const km5 = (5 / (111.32 * Math.cos(HOME[1] * RAD))) * ppd
    const sx = x - km5 / 2
    const sy = y + r + 22 * u
    g.fillStyle = K.label
    g.fillRect(sx, sy, km5 / 2, 3 * u)
    g.strokeStyle = K.label
    g.lineWidth = 1 * u
    g.strokeRect(sx, sy, km5, 3 * u)
    g.font = `600 ${10 * u}px "Fraunces Variable", Georgia, serif`
    spaced('0', sx, sy + 12 * u, 0, K.label, false)
    spaced('5 km', sx + km5, sy + 12 * u, 0.4 * u, K.label, false)
  }
  return { canvas, ppd, key: '' }
}

/* ------------------------------------------------------------------ */
/* Renderer                                                             */
/* ------------------------------------------------------------------ */

/** The 3D town (see town3d.ts), drawn on its own canvas underneath this one. */
export interface TownLayer {
  render(v: View, home: [number, number], k: number, time: number): void
  project(c: LonLat, y?: number): [number, number] | null
}

export class MapEngine {
  private ctx: CanvasRenderingContext2D
  private island: Island | null = null
  private town: TownLayer | null = null
  private projection = geoEquirectangular().rotate([-HOME[0], 0, 0])
  private path: ReturnType<typeof geoPath>
  private data: MapData | null = null
  private graticule = geoGraticule10()
  private dpr = 1
  w = 0
  h = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!
    this.path = geoPath(this.projection, this.ctx)
  }

  setData(d: MapData) {
    this.data = d
  }

  attachTown(t: TownLayer) {
    this.town = t
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.w = w
    this.h = h
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
  }

  apply(v: View) {
    this.projection
      .scale(v.scale)
      .translate([v.tx, v.ty])
      .center([0, v.centerLat])
      .precision(0.8)
      // skip the parts of the (huge) coastline that are off screen
      .clipExtent([[-60, -60], [this.w + 60, this.h + 60]])
  }

  render(v: View, time: number) {
    const { ctx, data } = this
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.w, this.h)
    if (!data) return

    const { town } = this
    // the world map only exists once we start pulling away from the town
    if (v.localness < 0.995) {
      this.drawWorld(v, data)
      if (v.localness > 0.005) {
        ctx.globalAlpha = v.localness
        if (town) {
          // cross-fade: let the 3D town underneath show through
          ctx.globalCompositeOperation = 'destination-out'
          ctx.fillRect(0, 0, this.w, this.h)
          ctx.globalCompositeOperation = 'source-over'
        } else {
          ctx.fillStyle = C.paper
          ctx.fillRect(0, 0, this.w, this.h)
        }
        ctx.globalAlpha = 1
      }
    }
    if (town) {
      const home = this.projection(HOME) ?? [this.w / 2, this.h / 2]
      town.render(v, home as [number, number], v.scale * RAD, time)
    } else if (v.localness > 0.005) {
      this.drawIsland(v, time)
      this.drawClouds(v, time)
    }
    if (v.localness < 0.99) this.drawHomeDot(v, time)
  }

  private drawWorld(v: View, data: MapData) {
    const { ctx, path } = this
    const sphere: GeoPermissibleObjects = { type: 'Sphere' }
    const detailed = v.scale > 1800
    // project the coastline once per frame, then reuse it for every pass
    const land = new Path2D()
    const landPath = geoPath(this.projection, land as unknown as CanvasRenderingContext2D)
    if (detailed) {
      landPath(data.landOutsideRegion)
      data.region.features.forEach((f) => landPath(f))
    } else landPath(data.land)

    ctx.save()
    ctx.beginPath()
    path(sphere)
    ctx.fillStyle = K.ocean
    ctx.fill()
    ctx.clip()

    ctx.beginPath()
    path(this.graticule)
    ctx.setLineDash([2, 4])
    ctx.strokeStyle = K.graticule
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.setLineDash([])

    // coastline water-lines
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (let i = 3; i >= 1; i--) {
      ctx.lineWidth = i * 6
      ctx.strokeStyle = K.oceanLine
      ctx.globalAlpha = 0.45 + (3 - i) * 0.2
      ctx.stroke(land)
      ctx.globalAlpha = 1
      ctx.lineWidth = i * 6 - 1.4
      ctx.strokeStyle = K.ocean
      ctx.stroke(land)
    }
    ctx.fillStyle = K.land
    ctx.fill(land)

    // tint Honduras only once it is small enough to read as a shape
    const hnA = 1 - range(v.scale / this.w, 6, 12)
    if (hnA > 0.01) {
      ctx.beginPath()
      path(detailed ? data.hnFine : data.hnCoarse)
      ctx.fillStyle = C.yellow
      ctx.globalAlpha = hnA
      ctx.fill()
      ctx.globalAlpha = 1
    }

    ctx.strokeStyle = K.coast
    ctx.lineWidth = detailed ? 2 : 1.4
    ctx.stroke(land)
    ctx.restore()
  }

  /* ---------- the town ---------- */

  private drawIsland(v: View, time: number) {
    const ppd = localScale(this.w, this.h) * RAD
    const key = `${Math.round(ppd)}@${this.dpr}`
    if (!this.island || this.island.key !== key) {
      this.island = buildIsland(ppd, this.dpr)
      this.island.key = key
    }
    const { ctx } = this
    const isl = this.island
    const home = this.projection(HOME)
    if (!home) return
    const k = v.scale * RAD // screen px per degree right now
    const x0 = home[0] - (HOME[0] - BOUNDS.lonMin) * k
    const y0 = home[1] - (BOUNDS.latMax - HOME[1]) * k
    const pt = (c: LonLat): [number, number] => [x0 + (c[0] - BOUNDS.lonMin) * k, y0 + (BOUNDS.latMax - c[1]) * k]

    ctx.save()
    ctx.globalAlpha = v.localness
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(isl.canvas, x0, y0, (BOUNDS.lonMax - BOUNDS.lonMin) * k, (BOUNDS.latMax - BOUNDS.latMin) * k)

    // the live bits: ripples + a little boat on the lake
    const u = Math.max(0.6, isl.ppd / 2100) * (k / isl.ppd)
    if (u > 0.12) {
      ctx.lineCap = 'round'
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 1.6 * u
      for (let i = 0; i < 9; i++) {
        const [x, y] = pt([-87.99 + (i % 3) * 0.016, 14.815 + i * 0.015])
        const drift = Math.sin(time * 0.8 + i) * 4 * u
        ctx.beginPath()
        ctx.moveTo(x - 8 * u + drift, y)
        ctx.quadraticCurveTo(x - 4 * u + drift, y - 3 * u, x + drift, y)
        ctx.quadraticCurveTo(x + 4 * u + drift, y + 3 * u, x + 8 * u + drift, y)
        ctx.stroke()
      }
      const t = (Math.sin(time * 0.15) + 1) / 2
      const [bx, by] = pt([lerp(-87.995, -87.968, t), lerp(14.83, 14.9, t)])
      ctx.translate(bx, by + Math.sin(time * 2) * 1.2 * u)
      ctx.scale(u, u)
      ctx.beginPath()
      ctx.ellipse(0, 6, 13, 2.4, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(-11, 0)
      ctx.lineTo(11, 0)
      ctx.lineTo(7, 5)
      ctx.lineTo(-7, 5)
      ctx.closePath()
      ctx.fillStyle = '#b5713e'
      ctx.strokeStyle = K.houseLine
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.fill()
      ctx.fillStyle = K.cherry
      ctx.fillRect(-9, 0, 18, 1.6)
      ctx.beginPath()
      ctx.moveTo(1, -1)
      ctx.lineTo(1, -21)
      ctx.lineTo(12, -2)
      ctx.closePath()
      ctx.strokeStyle = '#86bde0'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(1, -1)
      ctx.lineTo(1, -21)
      ctx.lineTo(5, -2)
      ctx.closePath()
      ctx.fillStyle = 'rgba(0,0,0,0.08)'
      ctx.fill()
    }
    ctx.restore()
  }

  /** Clouds drift slowly; when the zoom starts they part outward, like rising through them. */
  private drawClouds(v: View, time: number) {
    const out = 1 - v.localness
    const cx = this.w / 2
    const cy = this.h / 2
    for (const c of CLOUDS) {
      const x0 = (((c.x + time * c.v) % 1.3) - 0.15) * this.w
      const y0 = c.y * this.h
      const f = 1 + out * 2.2
      this.drawCloud(cx + (x0 - cx) * f, cy + (y0 - cy) * f, c.s * (1 + out * 1.6))
    }
  }

  private drawCloud(x: number, y: number, s: number) {
    const { ctx } = this
    const puffs = [
      [-28, 4, 16],
      [-10, -8, 20],
      [12, -4, 18],
      [30, 6, 13],
    ]
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(s, s)
    // shadow on the ground
    ctx.beginPath()
    for (const [px, py, r] of puffs) {
      ctx.moveTo(px + r + 10, py + 30)
      ctx.ellipse(px + 10, py + 30, r, r * 0.55, 0, 0, Math.PI * 2)
    }
    ctx.fillStyle = 'rgba(24,96,34,0.16)'
    ctx.fill()
    const blob = new Path2D()
    for (const [px, py, r] of puffs) {
      blob.moveTo(px + r, py)
      blob.arc(px, py, r, 0, Math.PI * 2)
    }
    // toon cloud: soft-blue outline, white body, a flat shaded band underneath
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#86bde0'
    ctx.lineWidth = 5
    ctx.stroke(blob)
    ctx.fillStyle = '#fff'
    ctx.fill(blob)
    ctx.save()
    ctx.clip(blob)
    ctx.beginPath()
    for (const [px, py, r] of puffs) {
      ctx.moveTo(px + r, py + r * 0.55)
      ctx.ellipse(px, py + r * 0.55, r, r * 0.6, 0, 0, Math.PI * 2)
    }
    ctx.fillStyle = '#d9ecfa'
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(-12, -16, 9, 4, -0.3, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.restore()
    ctx.restore()
  }

  private drawHomeDot(v: View, time: number) {
    const loc = this.projection(HOME)
    if (!loc) return
    const { ctx } = this
    const a = 1 - v.localness
    ctx.save()
    ctx.globalAlpha = a
    for (let i = 0; i < 2; i++) {
      const t = (time * 0.6 + i * 0.5) % 1
      ctx.beginPath()
      ctx.arc(loc[0], loc[1], 6 + t * 22, 0, Math.PI * 2)
      ctx.strokeStyle = C.ink
      ctx.globalAlpha = a * (1 - t) * 0.6
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.globalAlpha = a
    ctx.beginPath()
    ctx.arc(loc[0], loc[1], 6, 0, Math.PI * 2)
    ctx.fillStyle = C.yellow
    ctx.fill()
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }
}
