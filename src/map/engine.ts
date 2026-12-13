import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'
import { feature, merge } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { Feature, FeatureCollection, MultiPolygon, Geometry } from 'geojson'
import countriesUrl from 'world-atlas/countries-110m.json?url'
import regionUrl from '../data/region-10m.json?url'
import { home } from '../content'
import { C } from '../lib/palette'
import { ease, range } from '../lib/math'

const RAD = Math.PI / 180
const HOME = home.coords
const HN = '340'
const REGION_IDS = new Set(['340', '320', '222', '558', '084'])

type MapData = {
  land: Feature<MultiPolygon>
  landOutsideRegion: Feature<MultiPolygon>
  region: FeatureCollection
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
    hnFine: regionFc.features.find((f) => f.properties?.id === HN)!,
  }
}

// Project once in map coordinates. Zooming changes the canvas transform only.
export class WorldMap {
  private ctx: CanvasRenderingContext2D
  private land: Path2D
  private regional: Path2D
  private grid: Path2D
  private honduras: Path2D
  private lastZoom = -1

  constructor(
    private canvas: HTMLCanvasElement,
    data: MapData,
  ) {
    this.ctx = canvas.getContext('2d')!
    const projection = geoEquirectangular().rotate([-HOME[0], 0, 0]).translate([0, 0]).scale(1000)
    const project = (...features: Parameters<ReturnType<typeof geoPath>>[0][]) => {
      const path = new Path2D()
      const trace = geoPath(projection, path as unknown as CanvasRenderingContext2D)
      for (const f of features) trace(f)
      return path
    }
    this.land = project(data.land)
    this.regional = project(data.landOutsideRegion, data.region)
    this.grid = project(geoGraticule10())
    this.honduras = project(data.hnFine)
  }

  draw(w: number, h: number, progress: number) {
    const { ctx, canvas } = this
    const dpr = Math.min(window.devicePixelRatio, 1.5)
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr)
    const t = ease.inOutSine(range(progress, 0.18, 0.93))
    if (canvas.width === width && canvas.height === height && this.lastZoom === t) return
    this.lastZoom = t
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const end = Math.max(w / (2 * Math.PI), h / Math.PI) * 1.02
    const scale = end * Math.pow(46, 1 - t)
    const k = scale / 1000
    const y = h / 2 + HOME[1] * RAD * (scale - end * t)
    const land = scale > 1800 ? this.regional : this.land
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#abdfe6'
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, y)
    ctx.scale(k, k)
    ctx.setLineDash([3 / k, 6 / k])
    ctx.strokeStyle = 'rgba(255,255,255,.68)'
    ctx.lineWidth = 1 / k
    ctx.stroke(this.grid)
    ctx.setLineDash([])
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#e6f7ee'
    ctx.lineWidth = 8 / k
    ctx.stroke(land)
    ctx.fillStyle = '#b7ce88'
    ctx.fill(land)
    ctx.strokeStyle = '#619076'
    ctx.lineWidth = 1.4 / k
    ctx.stroke(land)
    ctx.fillStyle = '#fc9067'
    ctx.fill(this.honduras)
    ctx.restore()
    ctx.beginPath()
    const homeY = y - HOME[1] * RAD * scale
    ctx.arc(w / 2, homeY, 7, 0, Math.PI * 2)
    ctx.fillStyle = C.red
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = '#fffaf0'
    ctx.stroke()
    return homeY
  }
}
