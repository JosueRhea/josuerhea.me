import * as T from 'three'
import type { Conditions } from '../lib/conditions'
import { clamp, lerp, range } from '../lib/math'
import { elevation, vignetteRadius } from './valley'
import tile from '../data/las-vegas.json'

// Share the terrain UVs. Baked pools follow the slope of the street and
// fade in together without adding a separate light to every building shader.
export function streetlightMap(
  onRoad: (x: number, z: number) => boolean,
  addPole: (x: number, y: number, z: number, angle: number, height: number, reach: number) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 960
  const ctx = canvas.getContext('2d')!
  ctx.scale(0.4, 0.4)
  ctx.translate(1600, 1200)
  ctx.globalCompositeOperation = 'lighter'
  const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  pool.addColorStop(0, '#ff983f')
  pool.addColorStop(0.3, '#bb601d')
  pool.addColorStop(0.65, '#541e07')
  pool.addColorStop(1, '#000000')
  for (const [kind, path] of tile.roads as [number, number[][]][]) {
    if (!kind) continue
    const main = kind === 2
    const spacing = main ? 36 : 55
    const curb = main ? 12.5 : 9.5
    const height = main ? 15 : 12
    const reach = main ? 6 : 4.5
    let next = spacing / 2
    let side = 1
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1]
      const dx = path[i][0] - x,
        dz = path[i][1] - z
      const length = Math.hypot(dx, dz)
      for (; next < length; next += spacing) {
        const cx = x + (dx * next) / length,
          cz = z + (dz * next) / length
        if (vignetteRadius(cx, cz) >= 0.79) continue
        const nx = -dz / length,
          nz = dx / length
        if (onRoad(cx + nx * side * curb, cz + nz * side * curb)) {
          side *= -1
          if (onRoad(cx + nx * side * curb, cz + nz * side * curb)) continue
        }
        const px = cx + nx * side * curb,
          pz = cz + nz * side * curb
        const y = elevation(px, pz)
        const angle = Math.atan2(dz, dx) + (side < 0 ? Math.PI : 0)
        addPole(px, y, pz, angle, height, reach)
        ctx.save()
        ctx.translate(cx + nx * side * 2, cz + nz * side * 2)
        ctx.rotate(angle)
        ctx.scale(main ? 29 : 24, main ? 19 : 15)
        ctx.fillStyle = pool
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
        if (main) side *= -1
      }
      next -= length
    }
  }
  return new T.CanvasTexture(canvas)
}

export function lampHalos(positions: number[]) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Add the glow without replacing the vignette alpha around each lamp.
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    uniforms: { glow: { value: 0 }, size: { value: 1 } },
    vertexShader: `
      uniform float size;
      void main() {
        // Bring the halo just past the housing while retaining building occlusion.
        vec4 head = modelViewMatrix * vec4(position, 1.);
        head.z += .021;
        gl_Position = projectionMatrix * head;
        gl_PointSize = size;
      }`,
    fragmentShader: `
      uniform float glow;
      void main() {
        float d = 2. * length(gl_PointCoord - .5);
        vec3 light = vec3(1., .38, .07) * .39 * pow(max(0., 1.-d), 2.)
                   + vec3(.94, .65, .27) * (1. - smoothstep(.04,.24,d));
        gl_FragColor = vec4(light, glow);
      }`,
  })
  return new T.Points(geometry, material)
}

export function lighting(sky: Conditions, sun: T.DirectionalLight, ambient: T.HemisphereLight) {
  const { altitude, azimuth, weather, fog, rain } = sky
  const day = range(altitude, -7, 10)
  const gold = range(altitude, -7, 1) * (1 - range(altitude, 1, 20))
  const overcast = clamp((weather?.cover ?? 0.25) ** 2 + (rain ? 0.25 : 0))
  // Compress low sun angles for the exaggerated mountain relief. At night a
  // soft blue key light keeps streets and rooftops legible against the paper.
  const bearing = T.MathUtils.degToRad(azimuth)
  const height = T.MathUtils.degToRad(lerp(55, 26 + Math.max(0, altitude) * 0.66, day))
  sun.position.setFromSphericalCoords(26, Math.PI / 2 - height, Math.PI - bearing)
  sun.color.set('#94b9ff').lerp(new T.Color('#fffbef'), day).lerp(new T.Color('#ff9d4f'), gold)
  sun.intensity = (lerp(0.62, 2.55, day) + gold * 0.8) * (1 - overcast * 0.78)
  ambient.color
    .set('#7094e0')
    .lerp(new T.Color('#e1efff'), day)
    .lerp(new T.Color('#e6beeb'), gold * 0.46)
  ambient.groundColor.set('#574d90').lerp(new T.Color('#d8d6c9'), day)
  ambient.intensity = lerp(0.73, 1.63, day) + overcast * day * 0.38
  return { day, gold, overcast, fog, glow: 1 - range(altitude, -5, 4) }
}
