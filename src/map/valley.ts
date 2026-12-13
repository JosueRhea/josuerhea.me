import * as T from 'three'
import tile from '../data/las-vegas.json'

// Local metres from the map pin, east and south. The view is centred on
// the built-up area, slightly west of the pin. North is up in the opening view.
export const west = -120
export const unit = 125
const { sin, cos, hypot } = Math
const mix = T.MathUtils.lerp
const smooth = T.MathUtils.smoothstep
const boundary = (a: number) => 1 + 0.026 * sin(5 * a) + 0.017 * cos(9 * a) + 0.009 * sin(19 * a)
const eastWest = 1250
const northSouth = 1040
export function vignetteRadius(x: number, z: number) {
  return hypot((x - west) / eastWest, z / northSouth)
}
export function terrainRadius(x: number, z: number) {
  const u = (x - west) / eastWest,
    v = z / northSouth
  return hypot(u, v) / boundary(Math.atan2(v, u))
}

// Stretch the relief so that the two ridges still read at postcard scale.
// Preserve a level playing surface at the stadium and the adjacent civic spaces.
function terrain(x: number, z: number) {
  const u = 40 + x / 40,
    v = 32 + z / 40
  const i = Math.floor(u),
    j = Math.floor(v)
  const k = j * 81 + i
  const h = tile.height
  const metres = mix(mix(h[k], h[k + 1], u - i), mix(h[k + 81], h[k + 82], u - i), v - j)
  return 65 + metres * (1.36 + smooth(metres, 45, 180) * 0.6)
}
const terraces = [
  [-518, -209, 103],
  [-449, -139, 75],
  [-100, 181, 63],
  [-103, -35, 45],
  [-141, 112, 57],
  [-52, 245, 45],
  [-900, -155, 83],
  [77, 530, 72],
  [-343, -50, 74],
  [-237, 37, 70],
  [535, -485, 47],
].map(([x, z, r]) => ({ x, z, r, y: terrain(x, z) }))
export function elevation(x: number, z: number) {
  let y = terrain(x, z)
  for (const t of terraces) {
    const d = (x - t.x) ** 2 + (z - t.z) ** 2
    if (d < t.r * t.r * 1.7) y = mix(t.y, y, smooth(d, t.r * t.r * 0.55, t.r * t.r * 1.7))
  }
  return y
}

// Fade in map coordinates so the vignette follows the hills as the view turns.
// Keep normal depth testing and write premultiplied alpha only at the end:
// overlapping trees, roofs and ground should fade together, like one drawing.
export function valleyMaterial(
  fadeStart: T.Uniform<number>,
  options: T.MeshLambertMaterialParameters,
  glow?: T.Uniform<number>,
) {
  const material = new T.MeshLambertMaterial(options)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fadeStart = fadeStart
    shader.vertexShader =
      'uniform float fadeStart; varying float vCover;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
       vec2 metres = transformed.xz;
       #ifdef USE_INSTANCING
         metres = (instanceMatrix * vec4(transformed, 1.0)).xz;
       #endif
       float r = length((metres - vec2(${west}, 0)) / vec2(${eastWest}, ${northSouth}));
       vCover = 1.0 - smoothstep(fadeStart, 0.95, r);`,
      )
    shader.fragmentShader =
      'varying float vCover;\n' +
      shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor *= vCover;')
    if (glow) {
      shader.uniforms.windowGlow = glow
      shader.vertexShader =
        'attribute float lit; varying float vLit;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLit = lit;')
      shader.fragmentShader =
        'uniform float windowGlow; varying float vLit;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight += vec3(1., .54, .14) * windowGlow * vLit;\n#include <opaque_fragment>',
        )
    }
    if (material.map) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '').replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec4 ink = texture2D(map,vMapUv);
         diffuseColor.rgb = mix(diffuseColor.rgb,ink.rgb,ink.a);`,
      )
    }
  }
  return material
}

export function valley(fadeStart: T.Uniform<number>) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    uv: number[] = []
  const segments = 192,
    rings = 76
  const col = new T.Color()
  const meadow = new T.Color('#83a45e'),
    pine = new T.Color('#375b43'),
    valley = new T.Color('#a2ae82')
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i < segments; i++) {
      const a = (2 * Math.PI * i) / segments
      const r = (boundary(a) * j) / rings
      const x = west + eastWest * cos(a) * r,
        z = northSouth * sin(a) * r
      const y = elevation(x, z)
      const city = 1 - smooth(hypot((x + 145) / 730, z / 530), 0.55, 1.16)
      const patch = sin(x / 88 + z / 150) * cos(z / 105) + sin((x + z) / 45) * 0.15
      col
        .copy(meadow)
        .lerp(pine, 0.26 + 0.38 * smooth(y, 80, 310) + 0.2 * patch)
        .lerp(valley, 0.76 * city)
        .multiplyScalar(1 + 0.06 * sin(x / 22) * cos(z / 27))
      uv.push((x + 1600) / 3000, 1 - (z + 1200) / 2400)
      positions.push(x, y, z)
      colors.push(col.r, col.g, col.b)
      if (j) {
        const p = (j - 1) * segments + i,
          q = (j - 1) * segments + ((i + 1) % segments)
        indices.push(p, q, p + segments, q, q + segments, p + segments)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const { texture, clearance, onRoad } = streetPlan()
  const ground = new T.Mesh(geo, valleyMaterial(fadeStart, { vertexColors: true, map: texture }))
  return { ground, clearance, texture, onRoad }
}

// Bake the whole street network into a single texture. Roads follow the DEM
// exactly, even on the hairpin bends, with no per-street render calls.
function streetPlan() {
  const canvas = document.createElement('canvas')
  canvas.width = 2400
  canvas.height = 1920
  const ctx = canvas.getContext('2d')!
  ctx.scale(0.8, 0.8)
  ctx.translate(1600, 1200)
  ctx.lineCap = ctx.lineJoin = 'round'
  const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]
  const mask = new Uint8Array(300 * 240)
  const cell = (x: number, z: number) => Math.floor((x + 1600) / 10) + 300 * Math.floor((z + 1200) / 10)
  const occupy = (x: number, z: number, r: number) => {
    const c = cell(x, z)
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) mask[c + i + j * 300] = 1
  }
  function trace(kind: number, points: number[][]) {
    const path = paths[kind]
    points.forEach(([x, z], i) => {
      if (!i) return path.moveTo(x, z)
      path.lineTo(x, z)
      const [px, pz] = points[i - 1]
      const steps = Math.ceil(hypot(x - px, z - pz) / 9)
      for (let n = 0; n < steps; n++) occupy(mix(px, x, n / steps), mix(pz, z, n / steps), kind === 2 ? 2 : 1)
    })
  }
  for (const [kind, points] of tile.roads as [number, number[][]][]) trace(kind, points)
  for (const stream of tile.streams) trace(3, stream)
  const stroke = (k: number, w: number, color: string) => {
    ctx.lineWidth = w
    ctx.strokeStyle = color
    ctx.stroke(paths[k])
  }
  // Draw all casings before the road surfaces to join intersections.
  stroke(0, 9, '#b59d7b')
  stroke(1, 23, '#b9b4a6')
  stroke(2, 30, '#c7bba4')
  stroke(1, 15, '#a6a59e')
  stroke(2, 21, '#747977')
  ctx.setLineDash([12, 10])
  stroke(2, 2.7, '#fcc030')
  ctx.setLineDash([])
  for (const [x, z, angle] of [
    [-88, 105, 39],
    [-52, 63, 39],
    [-174, 206, 42],
    [-36, 160, 39],
    [29, 215, 35],
  ]) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.fillStyle = '#fff7ed'
    for (let i = -2; i <= 2; i++) ctx.fillRect(i * 3, -3, 1.8, 6)
    ctx.restore()
  }
  for (const [x, z] of tile.frontage) {
    occupy(x, z, 1)
    ctx.fillStyle = 'rgba(76,53,39,.21)'
    ctx.beginPath()
    ctx.ellipse(x + 4, z + 2, 20, 15, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  // Test pole bases against the painted lanes, including bends and intersections.
  const onRoad = (x: number, z: number) => {
    const u = (x + 1600) * 0.8,
      v = (z + 1200) * 0.8
    ctx.lineWidth = 16
    if (ctx.isPointInStroke(paths[1], u, v)) return true
    ctx.lineWidth = 22
    return ctx.isPointInStroke(paths[2], u, v)
  }
  return { texture, onRoad, clearance: (x: number, z: number) => !mask[cell(x, z)] }
}
