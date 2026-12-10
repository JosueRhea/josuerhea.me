import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TOWN, paintGround, type LonLat, type TownLayer, type View } from './engine'

/**
 * The hometown as a small 3D diorama with a toon shader: two-tone lighting with a
 * soft terminator, warm sun, cool sky-tinted shadows, a light rim and thin
 * coloured outlines. It sits under the 2D canvas, which cross-fades the flat
 * world map in on top as the camera pulls away.
 */

const U = 100 // scene units per degree
const RAD = Math.PI / 180
const { HOME, LAKE, PEAKS, COFFEE, TREES, HOUSES, CLOUDS, BOUNDS, STEP } = TOWN
const toX = (lon: number) => (lon - HOME[0]) * U
const toZ = (lat: number) => -(lat - HOME[1]) * U

/* ---------- terrain height ---------- */

function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function vnoise(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x: number, y: number) => vnoise(x, y) * 0.6 + vnoise(x * 2.1 + 5.2, y * 2.1 + 1.3) * 0.3 + vnoise(x * 4.3 + 2.7, y * 4.3 + 8.1) * 0.1
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const LAKE_U = LAKE.map((c) => [toX(c[0]), toZ(c[1])] as const)
function lakeDist(x: number, z: number) {
  let best = Infinity
  for (let i = 1; i < LAKE_U.length; i++) {
    const [ax, az] = LAKE_U[i - 1]
    const [bx, bz] = LAKE_U[i]
    const dx = bx - ax
    const dz = bz - az
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return best
}

function heightAt(x: number, z: number) {
  let h = (fbm(x * 0.09 + 11, z * 0.09 + 3) - 0.5) * 0.8
  for (const p of PEAKS) {
    const dx = x - toX(p.c[0])
    const dz = z - toZ(p.c[1])
    const R = 2.6 * p.s
    h += 4.6 * p.s * Math.exp(-((dx * dx + dz * dz) / (R * R)) * 1.05) * (0.85 + 0.3 * fbm(x * 0.45 + 3, z * 0.45 + 7))
  }
  // the town sits on a flat little shelf
  const e = (x / 4.6) ** 2 + (z / 3.2) ** 2
  h = h * smooth(0.55, 1.7, e) + 0.04 * (1 - smooth(0.55, 1.7, e))
  // the lake: a smooth basin, with the shore just above the water line
  const d = lakeDist(x, z)
  if (TOWN.insideLake([x / U + HOME[0], -z / U + HOME[1]])) h = -0.02 - 1.3 * smooth(0, 2.6, d)
  else h = 0.05 + (h - 0.05) * smooth(0.15, 3.2, d)
  return h
}

/* ---------- places you can hover ---------- */

/** zone: the ellipse that lights up while the plane shows it (centre x,z and radii, in scene units) */
export type Place = { id: string; at: LonLat; text: string; zone: [number, number, number, number] }
const COFFEE_GAP = (9 / 2100) * U
const zoneAround = (pts: (readonly [number, number])[], pad: number): Place['zone'] => {
  const xs = pts.map((p) => p[0])
  const zs = pts.map((p) => p[1])
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + pad, (z1 - z0) / 2 + pad]
}
const PLACES = {
  town: { id: 'town', at: HOME, text: 'Las Vegas, Santa Bárbara', zone: [0, -0.25, 4.4, 2.9] },
  lake: { id: 'lake', at: [-87.98, 14.875], text: 'Lago de Yojoa · the biggest lake in Honduras', zone: zoneAround(LAKE_U, 1.1) },
  hills: {
    id: 'hills',
    at: PEAKS[0].c,
    text: 'Montaña de Santa Bárbara',
    zone: zoneAround(PEAKS.slice(0, 5).map((p) => [toX(p.c[0]), toZ(p.c[1])] as const), 3.4),
  },
  coffee: COFFEE.map((f, i) => {
    const cx = toX(f.c[0])
    const cz = toZ(f.c[1]) + ((f.rows - 1) * COFFEE_GAP) / 2
    return {
      id: `coffee${i}`,
      at: [f.c[0], f.c[1] - ((f.rows - 1) * COFFEE_GAP) / U / 2] as LonLat,
      text: 'coffee farms',
      zone: [cx, cz, (f.cols / 2) * COFFEE_GAP + 0.55, (f.rows / 2) * COFFEE_GAP + 0.55] as Place['zone'],
    }
  }),
} satisfies Record<string, Place | Place[]>

/** Shared by every material: the place being shown is lifted, the rest dims a touch, and a dashed ring circles it. */
const HL_FRAG = /* glsl */ `
  uniform vec2 uHlCenter;
  uniform vec2 uHlRadius;
  uniform float uHlAmt;
  uniform float uHlTime;
  vec3 highlight(vec3 col, vec2 xz, bool ring) {
    vec2 hd = (xz - uHlCenter) / uHlRadius;
    float hr = length(hd);
    float inside = 1.0 - smoothstep(0.82, 1.0, hr);
    col = mix(col, col * 1.18 + vec3(0.05, 0.045, 0.02), inside * uHlAmt);
    col *= 1.0 - 0.16 * uHlAmt * (1.0 - inside);
    if (ring) {
      float edge = abs(hr - 1.0) * min(uHlRadius.x, uHlRadius.y);
      float f = fract(atan(hd.y, hd.x) * 3.5 - uHlTime * 0.5);
      float dash = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.5, 0.58, f));
      col = mix(col, vec3(1.0, 0.98, 0.9), (1.0 - smoothstep(0.07, 0.13, edge)) * dash * uHlAmt);
    }
    return col;
  }
`

/* ---------- materials ---------- */

/** dot(N·L) → light: a soft-edged two-tone step, with a gentle lift inside the lit band */
function toonRamp() {
  const n = 256
  const data = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const lit = smooth(0.5, 0.52, t) * (0.9 + 0.1 * smooth(0.6, 0.95, t))
    data.set([lit * 255, lit * 255, lit * 255, 255], i * 4)
  }
  const tex = new THREE.DataTexture(data, n, 1)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export class Town3D implements TownLayer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1000)
  private ramp = toonRamp()
  private water!: THREE.ShaderMaterial
  private clouds: { g: THREE.Group; c: (typeof CLOUDS)[number] }[] = []
  private boat = new THREE.Group()
  private visible = true
  // the toy plane that tows a banner over whatever you hover
  private plane = new THREE.Group()
  private prop = new THREE.Group()
  private banner = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshToonMaterial())
  private pole = new THREE.Group()
  private bannerBase = new Float32Array()
  private bannerW = 1
  private rope = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#4a4036' }))
  private hover: Place | null = null
  private flight = { on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), dir: 1, yaw: 0, side: 1, last: 0, halfW: 30, scale: 1 }
  private ray = new THREE.Raycaster()
  private hl = {
    uHlCenter: { value: new THREE.Vector2() },
    uHlRadius: { value: new THREE.Vector2(1, 1) },
    uHlAmt: { value: 0 },
    uHlTime: { value: 0 },
  }
  private w = 1
  private h = 1
  private v3 = new THREE.Vector3()

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0xffffff, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
  }

  resize(w: number, h: number) {
    this.w = w
    this.h = h
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h)
  }

  private toon(color: THREE.ColorRepresentation, rim = 0, extra: THREE.MeshToonMaterialParameters = {}, { hl = true, ring = false } = {}) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, ...extra })
    if (rim <= 0 && !hl) return m
    m.onBeforeCompile = (sh) => {
      let frag = ''
      if (rim > 0)
        frag += `{
          float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.96, 0.85) * ${rim.toFixed(2)} * smoothstep(0.58, 0.72, rimF);
        }\n`
      if (hl) {
        Object.assign(sh.uniforms, this.hl)
        sh.vertexShader =
          'varying vec3 vHlPos;\n' +
          sh.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vec4 hlW = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              hlW = instanceMatrix * hlW;
            #endif
            vHlPos = (modelMatrix * hlW).xyz;`,
          )
        sh.fragmentShader = 'varying vec3 vHlPos;\n' + HL_FRAG + sh.fragmentShader
        frag += `outgoingLight = highlight(outgoingLight, vHlPos.xz, ${ring});\n`
      }
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', frag + '#include <opaque_fragment>')
    }
    // each variant needs its own compiled program
    m.customProgramCacheKey = () => `toon:${rim}:${hl}:${ring}`
    return m
  }

  /** inverted hull: the back faces, pushed out along the normal, drawn flat and dark */
  private hull(color: THREE.ColorRepresentation, width: number) {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(3)};`)
    }
    return m
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, outline?: { color: THREE.ColorRepresentation; width: number }) {
    const mesh = new THREE.InstancedMesh(geo, mat, count)
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
    let hull: THREE.InstancedMesh | null = null
    if (outline) {
      hull = new THREE.InstancedMesh(geo, this.hull(outline.color, outline.width), count)
      hull.instanceMatrix = mesh.instanceMatrix
      this.scene.add(hull)
    }
    return { mesh, hull }
  }

  async build() {
    const { renderer, scene } = this
    const caps = renderer.capabilities
    const narrow = window.innerWidth < 700

    /* light: warm sun from the upper left, cool sky fill in the shadows */
    scene.add(new THREE.HemisphereLight('#a9c4ff', '#7a9a8c', 0.95))
    const sun = new THREE.DirectionalLight('#fff0d4', 2.6)
    sun.position.set(-24, 34, 16)
    sun.castShadow = true
    const sz = narrow ? 2048 : 4096
    sun.shadow.mapSize.set(sz, sz)
    Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 36, bottom: -36, near: 1, far: 120 })
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.03
    scene.add(sun, sun.target)

    /* terrain: the painted ground draped over gentle hills */
    const lon0 = toX(BOUNDS.lonMin)
    const lon1 = toX(BOUNDS.lonMax)
    const lat0 = toZ(BOUNDS.latMax)
    const lat1 = toZ(BOUNDS.latMin)
    const W = lon1 - lon0
    const D = lat1 - lat0
    const geo = new THREE.PlaneGeometry(W, D, Math.round(W * 4.6), Math.round(D * 4.6))
    geo.rotateX(-Math.PI / 2)
    geo.translate((lon0 + lon1) / 2, 0, (lat0 + lat1) / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)))
    geo.computeVertexNormals()
    const maxTex = Math.min(caps.maxTextureSize, narrow ? 3072 : 4096)
    const groundCanvas = paintGround(maxTex / (BOUNDS.lonMax - BOUNDS.lonMin))
    const tex = new THREE.CanvasTexture(groundCanvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = caps.getMaxAnisotropy()
    const terrain = new THREE.Mesh(geo, this.toon('#ffffff', 0, { map: tex, transparent: true }, { ring: true }))
    terrain.receiveShadow = true
    terrain.castShadow = true
    scene.add(terrain)

    this.buildWater()
    this.buildTrees()
    this.buildTown()
    this.buildCoffee()
    this.buildClouds()
    this.buildBoat()
    this.buildPlane()
    // compile everything up front so the first scroll doesn't hitch
    renderer.compile(scene, this.camera)
  }

  private buildWater() {
    const xs = LAKE_U.map((p) => p[0])
    const zs = LAKE_U.map((p) => p[1])
    const x0 = Math.min(...xs) - 1.5
    const x1 = Math.max(...xs) + 1.5
    const z0 = Math.min(...zs) - 1.5
    const z1 = Math.max(...zs) + 1.5
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) * 14), Math.round((z1 - z0) * 14))
    geo.rotateX(-Math.PI / 2)
    geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const depth = new Float32Array(pos.count)
    for (let i = 0; i < pos.count; i++) depth[i] = -heightAt(pos.getX(i), pos.getZ(i))
    geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1))
    this.water = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, ...this.hl },
      vertexShader: /* glsl */ `
        attribute float depth;
        varying float vDepth;
        varying vec2 vXZ;
        void main() {
          vDepth = depth;
          vXZ = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying float vDepth;
        varying vec2 vXZ;
        ${HL_FRAG}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        void main() {
          float d = vDepth;
          if (d < -0.01) discard;
          float n = noise(vXZ * 1.4 + vec2(uTime * 0.12, uTime * 0.08));
          vec3 shallow = vec3(0.44, 0.84, 0.84);
          vec3 mid = vec3(0.17, 0.66, 0.82);
          vec3 deep = vec3(0.10, 0.47, 0.72);
          vec3 col = mix(shallow, mid, smoothstep(0.12, 0.16, d + n * 0.06));
          col = mix(col, deep, smoothstep(0.55, 0.62, d + n * 0.12));
          // foam hugging the shore, breathing in and out
          float edge = 0.045 + 0.02 * sin(uTime * 1.4 + vXZ.x * 1.7 + vXZ.y * 1.1) + n * 0.03;
          float foam = 1.0 - smoothstep(edge - 0.008, edge + 0.008, d);
          // a second, thinner ring that drifts out and fades
          float r = fract(d * 5.0 - uTime * 0.25);
          float ring = smoothstep(0.0, 0.05, r) * (1.0 - smoothstep(0.1, 0.16, r)) * (1.0 - smoothstep(0.08, 0.3, d));
          col = mix(col, vec3(1.0), max(foam, ring * 0.85));
          // glints: stretched noise, cut hard like a toon highlight
          float g = noise(vXZ * vec2(1.6, 5.0) + vec2(uTime * 0.25, -uTime * 0.05));
          col = mix(col, vec3(0.93, 0.99, 1.0), smoothstep(0.88, 0.9, g) * smoothstep(0.35, 0.5, d) * 0.6);
          gl_FragColor = vec4(highlight(col, vXZ, false), 1.0);
        }`,
    })
    this.scene.add(new THREE.Mesh(geo, this.water))
  }

  private buildTrees() {
    // a lighter scatter than the 2D map: fewer, clearer trees
    const sparse = TREES.filter((_, i) => hash(i, 21) < 0.62)
    const broad = sparse.filter((t) => !t.pine)
    const pines = sparse.filter((t) => t.pine)
    const blob = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 16, 12).translate(x, y, z)
    const canopy = mergeGeometries([blob(1, 0, 0, 0), blob(0.72, 0.62, -0.2, 0.18), blob(0.68, -0.6, -0.24, -0.1), blob(0.6, 0.06, 0.42, -0.34)])!
    const cone = mergeGeometries([
      new THREE.ConeGeometry(1, 1.3, 12).translate(0, 0.65, 0),
      new THREE.ConeGeometry(0.78, 1.1, 12).translate(0, 1.2, 0),
      new THREE.ConeGeometry(0.54, 0.9, 12).translate(0, 1.7, 0),
    ])!
    const trunk = new THREE.CylinderGeometry(0.08, 0.12, 1, 7).translate(0, 0.5, 0)

    // mostly greens, with the odd flowering tree: flamboyán red, guayacán yellow, a pink one
    const greens = ['#4fa04a', '#3f9446', '#62b14c', '#78bb4a', '#4a9a52', '#58a84a']
    const tones = [...greens, ...greens, ...greens, ...greens, ...greens, ...greens, '#e8573a', '#f2c13a']
    const pineTones = ['#2a8058', '#24724f', '#30896a']
    const leaves = this.instanced(canopy, this.toon('#ffffff', 0.5), broad.length + 2, { color: '#34403a', width: 0.07 })
    const needles = this.instanced(cone, this.toon('#ffffff', 0.4), pines.length, { color: '#2a3f3a', width: 0.06 })
    const trunks = this.instanced(trunk, this.toon('#7a5233'), TREES.length + 2)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const col = new THREE.Color()
    const r = (i: number, k: number) => hash(i * 1.37 + k, k * 7.1 + i * 0.3)
    let ti = 0
    const place = (list: { c: LonLat; s: number }[], mesh: THREE.InstancedMesh, palette: string[], pine: boolean, offset = 0) => {
      list.forEach((t, i) => {
        const x = toX(t.c[0])
        const z = toZ(t.c[1])
        const y = heightAt(x, z)
        const s = t.s * (pine ? 0.36 : 0.42)
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r(i, 1) * Math.PI * 2)
        const th = pine ? 0.16 : 0.34 * t.s
        m.compose(new THREE.Vector3(x, y + (pine ? th : th + s * 0.75), z), q, new THREE.Vector3(s, s * (pine ? 1 : 0.92), s))
        mesh.setMatrixAt(i + offset, m)
        col.set(palette[Math.floor(r(i, 2) * palette.length)]).offsetHSL((r(i, 3) - 0.5) * 0.02, 0, (r(i, 4) - 0.5) * 0.05)
        mesh.setColorAt(i + offset, col)
        m.compose(new THREE.Vector3(x, y - 0.05, z), q, new THREE.Vector3(t.s * 0.9, th + (pine ? 0.1 : s * 0.4), t.s * 0.9))
        trunks.mesh.setMatrixAt(ti++, m)
      })
    }
    place(broad, leaves.mesh, tones, false)
    place(pines, needles.mesh, pineTones, true)
    // two little trees on the plaza
    place(
      [-0.3, 0.3].map((dx) => ({ c: [HOME[0] + dx * STEP[0], HOME[1] - 0.3 * STEP[1]] as LonLat, s: 0.55 })),
      leaves.mesh,
      ['#6aa640'],
      false,
      broad.length,
    )
    for (const it of [leaves, needles]) {
      it.mesh.instanceMatrix.needsUpdate = true
      it.mesh.instanceColor!.needsUpdate = true
    }
    trunks.mesh.count = ti
  }

  private buildTown() {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    const pyramid = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)
    const walls = this.instanced(box, this.toon('#ffffff', 0.35), HOUSES.length, { color: '#5a4a44', width: 0.03 })
    const roofs = this.instanced(pyramid, this.toon('#ffffff', 0.35), HOUSES.length, { color: '#5a2c20', width: 0.03 })
    const doors = this.instanced(box, this.toon('#8a4a2c'), HOUSES.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const col = new THREE.Color()
    const roofTones = ['#d9623b', '#c9533a', '#e27a47', '#cf5b34']
    HOUSES.forEach((hs, i) => {
      const x = toX(hs.c[0])
      const z = toZ(hs.c[1])
      const y = heightAt(x, z)
      const w = 0.62 * hs.w
      const wh = 0.36
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, wh, 0.48))
      walls.mesh.setMatrixAt(i, m)
      walls.mesh.setColorAt(i, col.set(hs.wall))
      m.compose(new THREE.Vector3(x, y + wh, z), q, new THREE.Vector3(w * 1.2, 0.34, 0.62))
      roofs.mesh.setMatrixAt(i, m)
      roofs.mesh.setColorAt(i, col.set(roofTones[i % roofTones.length]))
      m.compose(new THREE.Vector3(x - w * 0.18, y, z + 0.245), q, new THREE.Vector3(0.11, 0.2, 0.02))
      doors.mesh.setMatrixAt(i, m)
    })

    // the white church with twin bell towers, just north of the plaza
    const church = new THREE.Group()
    const white = this.toon('#fbf7ee', 0.35)
    const terracotta = this.toon('#d55f3a', 0.35)
    const gold = this.toon('#f2c14a')
    const dark = this.toon('#7a4128')
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, outline = true) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(x, y, z)
      mesh.castShadow = mesh.receiveShadow = true
      church.add(mesh)
      if (outline) {
        const h = new THREE.Mesh(geo, this.hull('#5a4a44', 0.02))
        h.position.copy(mesh.position)
        church.add(h)
      }
    }
    add(new THREE.BoxGeometry(0.9, 0.55, 0.62).translate(0, 0.275, 0), white, 0, 0, 0)
    add(new THREE.CylinderGeometry(0.52, 0.52, 0.66, 3).rotateX(-Math.PI / 2).scale(1, 0.62, 1), terracotta, 0, 0.55 + 0.16, 0)
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.26, 0.95, 0.26).translate(0, 0.475, 0), white, side * 0.58, 0, 0.18)
      add(new THREE.SphereGeometry(0.16, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), terracotta, side * 0.58, 0.95, 0.18)
      add(new THREE.BoxGeometry(0.03, 0.18, 0.03), gold, side * 0.58, 1.19, 0.18, false)
      add(new THREE.BoxGeometry(0.1, 0.03, 0.03), gold, side * 0.58, 1.21, 0.18, false)
      add(new THREE.BoxGeometry(0.08, 0.13, 0.02), dark, side * 0.58, 0.68, 0.315, false)
    }
    add(new THREE.BoxGeometry(0.16, 0.26, 0.02).translate(0, 0.13, 0), dark, 0, 0, 0.315, false)
    const cx = toX(HOME[0])
    const cz = toZ(HOME[1] + STEP[1] * 0.42)
    church.position.set(cx, heightAt(cx, cz), cz)
    this.scene.add(church)
  }

  private buildCoffee() {
    const gap = (9 / 2100) * U
    const spots: [number, number][] = []
    for (const f of COFFEE) {
      const cx = toX(f.c[0])
      const cz = toZ(f.c[1])
      for (let row = 0; row < f.rows; row++)
        for (let i = 0; i < f.cols; i++) spots.push([cx + (i - (f.cols - 1) / 2) * gap, cz + row * gap])
    }
    const geo = new THREE.SphereGeometry(1, 12, 9)
    const bushes = this.instanced(geo, this.toon('#ffffff', 0.4), spots.length, { color: '#24432c', width: 0.12 })
    const cherries = this.instanced(geo, this.toon('#e2402c', 0.3), spots.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const col = new THREE.Color()
    let ci = 0
    spots.forEach(([x, z], i) => {
      const y = heightAt(x, z)
      m.compose(new THREE.Vector3(x, y + 0.11, z), q, new THREE.Vector3(0.17, 0.15, 0.17))
      bushes.mesh.setMatrixAt(i, m)
      bushes.mesh.setColorAt(i, col.set('#2f7a3c').offsetHSL(0, 0, (hash(i, 9) - 0.5) * 0.06))
      if (hash(i, 4) < 0.4) {
        m.compose(new THREE.Vector3(x + 0.09, y + 0.12, z + 0.1), q, new THREE.Vector3(0.045, 0.045, 0.045))
        cherries.mesh.setMatrixAt(ci++, m)
      }
    })
    cherries.mesh.count = ci
  }

  private buildClouds() {
    const puffs: [number, number, number, number][] = [
      [-1.7, 0, 0, 1.0],
      [-0.5, 0.4, 0.1, 1.35],
      [0.85, 0.28, -0.1, 1.15],
      [1.9, -0.05, 0.05, 0.85],
      [0.2, -0.15, 0.55, 0.95],
    ]
    const sphere = new THREE.SphereGeometry(1, 24, 16)
    const mat = this.toon('#ffffff', 0.25, {}, { hl: false })
    const line = this.hull('#9ec3dc', 0.035)
    for (const c of CLOUDS) {
      const g = new THREE.Group()
      for (const [x, y, z, r] of puffs) {
        const puff = new THREE.Mesh(sphere, mat)
        puff.position.set(x, y, z)
        puff.scale.set(r, r * 0.82, r)
        puff.castShadow = true
        const h = new THREE.Mesh(sphere, line)
        h.position.copy(puff.position)
        h.scale.copy(puff.scale)
        g.add(puff, h)
      }
      g.scale.setScalar(c.s * 0.85)
      this.scene.add(g)
      this.clouds.push({ g, c })
    }
  }

  private buildBoat() {
    const hullGeo = new THREE.CylinderGeometry(0.16, 0.1, 0.5, 8, 1).rotateZ(Math.PI / 2).scale(1, 0.5, 0.6)
    const wood = new THREE.Mesh(hullGeo, this.toon('#b5713e', 0.3))
    wood.position.y = 0.04
    const sailShape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, 0.42), new THREE.Vector2(0.24, 0.02)])
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), this.toon('#ffffff', 0, { side: THREE.DoubleSide }))
    sail.position.set(-0.02, 0.09, 0)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.1), this.toon('#e2402c'))
    stripe.position.y = 0.075
    for (const o of [wood, sail]) o.castShadow = true
    this.boat.add(wood, sail, stripe)
    this.scene.add(this.boat)
  }

  private buildPlane() {
    const { plane, prop } = this
    const red = this.toon('#e2503a', 0.4, {}, { hl: false })
    const cream = this.toon('#fff4e2', 0.4, {}, { hl: false })
    const dark = this.toon('#2f3640', 0, {}, { hl: false })
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = plane) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = true
      parent.add(m)
      if (parent === plane) {
        const h = new THREE.Mesh(geo, this.hull('#3a2a26', 0.035))
        h.position.copy(m.position)
        plane.add(h)
      }
      return m
    }
    part(new THREE.CapsuleGeometry(0.24, 0.95, 6, 16).rotateZ(Math.PI / 2), cream, 0, 0, 0)
    part(new THREE.SphereGeometry(0.25, 16, 12), red, 0.6, 0, 0)
    part(new THREE.BoxGeometry(0.5, 0.06, 2.1), red, 0.12, 0.22, 0)
    part(new THREE.BoxGeometry(0.46, 0.06, 1.8), red, 0.12, -0.18, 0)
    part(new THREE.BoxGeometry(0.3, 0.05, 0.8), red, -0.7, 0.05, 0)
    part(new THREE.BoxGeometry(0.3, 0.38, 0.05), red, -0.72, 0.24, 0)
    part(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, -0.05, 0.2, 0)
    for (const z of [-0.2, 0.2]) part(new THREE.SphereGeometry(0.08, 10, 8), dark, 0.25, -0.34, z)
    prop.position.set(0.86, 0, 0)
    part(new THREE.BoxGeometry(0.04, 0.78, 0.1), dark, 0, 0, 0, prop)
    part(new THREE.SphereGeometry(0.06, 8, 6), dark, 0, 0, 0, prop)
    plane.add(prop)
    plane.rotation.order = 'YXZ'
    plane.visible = false

    // the banner is cloth: lit like everything else, so its folds catch light and shade
    this.banner.material = this.toon('#ffffff', 0.25, { side: THREE.DoubleSide, vertexColors: true }, { hl: false })
    this.banner.visible = false
    this.banner.castShadow = true
    this.rope.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3))
    this.rope.visible = false
    // a little wooden spreader pole at the front, where the tow ropes tie on
    const wood = this.toon('#8a5a34', 0.2, {}, { hl: false })
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 8), wood)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), wood)
    knob.position.y = 0.54
    const knob2 = knob.clone()
    knob2.position.y = -0.54
    for (const m of [stick, knob, knob2]) m.castShadow = true
    this.pole.add(stick, knob, knob2)
    this.pole.visible = false
    this.scene.add(plane, this.banner, this.pole, this.rope)
  }

  private setBanner(text: string) {
    const c = document.createElement('canvas')
    const g = c.getContext('2d')!
    const H = 200
    const font = `700 96px "Fraunces Variable", Georgia, serif`
    g.font = font
    c.width = Math.ceil(g.measureText(text).width) + 150
    c.height = H
    const W = c.width
    // cloth: warm off-white with a faint weave
    g.fillStyle = '#f6efdf'
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 0.06
    g.fillStyle = '#7a6a50'
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1)
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H)
    g.globalAlpha = 1
    // folded hems top and bottom, stitched
    g.fillStyle = '#e8dcc2'
    g.fillRect(0, 0, W, 16)
    g.fillRect(0, H - 16, W, 16)
    g.strokeStyle = '#c4372a'
    g.lineWidth = 3
    g.setLineDash([12, 8])
    for (const y of [22, H - 22]) {
      g.beginPath()
      g.moveTo(10, y)
      g.lineTo(W - 10, y)
      g.stroke()
    }
    g.setLineDash([])
    // hand-painted letters: each one a touch off, the paint a little thin in places
    g.font = font
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    const chars = [...text]
    const widths = chars.map((ch) => g.measureText(ch).width)
    let x = (W - widths.reduce((sum, w) => sum + w, 0)) / 2
    chars.forEach((ch, i) => {
      g.save()
      g.translate(x + widths[i] / 2, H / 2 + 6 + Math.sin(i * 1.7) * 2)
      g.rotate(Math.sin(i * 2.3) * 0.03)
      g.fillStyle = '#b8352a'
      g.globalAlpha = 0.9
      g.fillText(ch, -widths[i] / 2, 0)
      g.restore()
      x += widths[i]
    })
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < W * 0.6; i++) {
      g.globalAlpha = 0.18
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2)
    }
    g.globalCompositeOperation = 'destination-over'
    g.globalAlpha = 1
    g.fillStyle = '#f6efdf'
    g.fillRect(0, 0, W, H)
    g.globalCompositeOperation = 'source-over'

    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    const mat = this.banner.material as THREE.MeshToonMaterial
    mat.map?.dispose()
    mat.map = tex
    mat.needsUpdate = true
    const bh = 0.95
    this.bannerW = (bh * W) / H
    this.banner.geometry.dispose()
    this.banner.geometry = new THREE.PlaneGeometry(this.bannerW, bh, 56, 6)
    this.bannerBase = Float32Array.from((this.banner.geometry.attributes.position as THREE.BufferAttribute).array)
    const n = this.banner.geometry.attributes.position.count
    this.banner.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3))
  }

  /** What's under the cursor? Marches the view ray down onto the terrain. */
  pick(x: number, y: number): Place | null {
    if (!this.visible) return null
    this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.camera)
    const { origin: o, direction: d } = this.ray.ray
    if (d.y > -1e-4) return null
    const tA = (9 - o.y) / d.y
    const tB = (-1.5 - o.y) / d.y
    const below = (t: number) => o.y + d.y * t <= heightAt(o.x + d.x * t, o.z + d.z * t)
    let lo = tA
    let hi = -1
    for (let i = 1; i <= 120; i++) {
      const t = tA + ((tB - tA) * i) / 120
      if (below(t)) {
        hi = t
        break
      }
      lo = t
    }
    if (hi < 0) return null
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2
      if (below(mid)) hi = mid
      else lo = mid
    }
    const px = o.x + d.x * hi
    const pz = o.z + d.z * hi
    if (TOWN.insideLake([px / U + HOME[0], -pz / U + HOME[1]])) return PLACES.lake
    for (let i = 0; i < COFFEE.length; i++) {
      const f = COFFEE[i]
      const cx = toX(f.c[0])
      const cz = toZ(f.c[1])
      if (Math.abs(px - cx) < (f.cols / 2) * COFFEE_GAP + 0.25 && pz > cz - 0.35 && pz < cz + f.rows * COFFEE_GAP + 0.1) return PLACES.coffee[i]
    }
    if ((px / 4.2) ** 2 + ((pz + 0.2) / 2.6) ** 2 < 1) return PLACES.town
    if (heightAt(px, pz) > 1.1 && px < -2 && pz < -1) return PLACES.hills
    return null
  }

  private hlLast = 0
  /** ease the highlight in/out, and glide it between places */
  private glow(time: number) {
    const dt = Math.min(0.05, Math.max(0, time - this.hlLast))
    this.hlLast = time
    const { uHlCenter, uHlRadius, uHlAmt, uHlTime } = this.hl
    uHlTime.value = time
    const z = this.hover?.zone
    const k = 1 - Math.exp(-dt * 7)
    if (z) {
      if (uHlAmt.value < 0.02) {
        uHlCenter.value.set(z[0], z[1])
        uHlRadius.value.set(z[2], z[3])
      } else {
        uHlCenter.value.lerp(new THREE.Vector2(z[0], z[1]), k)
        uHlRadius.value.lerp(new THREE.Vector2(z[2], z[3]), k)
      }
    }
    uHlAmt.value += ((z ? 1 : 0) - uHlAmt.value) * (1 - Math.exp(-dt * (z ? 6 : 4)))
  }

  /** where the plane is, for panning its sound */
  planeInfo() {
    const f = this.flight
    if (!f.on || !this.visible) return { on: false, pan: 0, speed: 0 }
    return { on: true, pan: this.v3.copy(f.pos).project(this.camera).x, speed: f.vel.length() }
  }

  setHover(p: Place | null) {
    if (p?.id === this.hover?.id) return
    if (p && p.text !== this.hover?.text) this.setBanner(p.text)
    this.hover = p
  }

  /** The plane eases in on a spring, idles over the spot, then flies on and off screen. */
  private fly(time: number) {
    const f = this.flight
    const dt = Math.min(0.05, Math.max(0, time - f.last))
    f.last = time
    const hv = this.hover
    let anchor: THREE.Vector3 | null = null
    if (hv) {
      const x = toX(hv.at[0])
      const z = toZ(hv.at[1])
      anchor = new THREE.Vector3(x, Math.max(0, heightAt(x, z)) + 2.6 * f.scale, z + 0.6)
      anchor.x += Math.sin(time * 0.7) * 0.5
      anchor.y += Math.sin(time * 1.9) * 0.12
    }
    if (anchor && !f.on) {
      f.on = true
      f.pos.set(-f.halfW, anchor.y + 1, anchor.z)
      f.vel.set(14, 0, 0)
      f.dir = 1
      f.yaw = 0
      f.side = 1
    }
    const show = f.on
    this.plane.visible = this.banner.visible = this.rope.visible = this.pole.visible = show
    if (!show) return
    if (anchor) {
      const acc = anchor.clone().sub(f.pos).multiplyScalar(5).addScaledVector(f.vel, -3.6)
      f.vel.addScaledVector(acc, dt)
    } else {
      // nothing hovered: carry on the way it's facing and leave
      f.vel.x += f.dir * 16 * dt
      f.vel.y += 0.6 * dt
      f.vel.multiplyScalar(1 - 0.4 * dt)
      if (Math.abs(f.pos.x) > f.halfW + this.bannerW) {
        f.on = false
        return
      }
    }
    f.pos.addScaledVector(f.vel, dt)
    if (f.vel.x > 0.9) f.dir = 1
    else if (f.vel.x < -0.9) f.dir = -1
    const k = 1 - Math.exp(-dt * 4)
    f.yaw += ((f.dir > 0 ? 0 : Math.PI) - f.yaw) * k
    f.side += (f.dir - f.side) * k

    const s = f.scale
    this.plane.scale.setScalar(s)
    this.plane.position.copy(f.pos)
    this.plane.rotation.set(Math.sin(f.yaw) * 0.5 - f.vel.z * 0.05, f.yaw, Math.max(-0.3, Math.min(0.3, f.vel.y * 0.12)) * f.dir)
    this.prop.rotation.x += dt * 45

    // the banner trails behind, leaning back a little toward the camera, and flutters
    const gap = 1.1 * s
    const bw = this.bannerW * s
    const bx = f.pos.x - f.side * (gap + bw / 2)
    const by = f.pos.y - 0.12 * s
    this.banner.position.set(bx, by, f.pos.z)
    this.banner.scale.setScalar(s)
    this.banner.rotation.set(-0.6, 0, 0)
    const pos = this.banner.geometry.attributes.position as THREE.BufferAttribute
    const base = this.bannerBase
    const half = this.bannerW / 2
    const col = this.banner.geometry.attributes.color as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const lx = base[i * 3]
      const ly = base[i * 3 + 1]
      // 0 at the pole, 1 at the loose end: the cloth ripples more the further back it is
      const tail = 1 - (f.side * lx + half) / this.bannerW
      const along = lx * f.side
      const amp = 0.15 + tail
      const ph1 = along * 2.4 - time * 6.5
      const ph2 = along * 5.1 - time * 10 + ly * 2
      pos.setZ(i, (Math.sin(ph1) * 0.2 + Math.sin(ph2) * 0.05) * amp)
      // fold shading: cloth turning away from us darkens, the crests catch a little light
      const slope = (Math.cos(ph1) * 0.2 * 2.4 + Math.cos(ph2) * 0.05 * 5.1) * amp
      const shade = 1 + Math.max(-0.32, Math.min(0.1, -slope * 0.55))
      col.setXYZ(i, shade, shade * 0.99, shade * 0.97)
      // the loose end droops a little and curls at the corners
      pos.setY(i, ly - tail * tail * 0.12 + Math.sin(along * 1.9 - time * 5) * 0.035 * tail)
    }
    pos.needsUpdate = true
    col.needsUpdate = true
    this.banner.geometry.computeVertexNormals()
    const tailX = f.pos.x - f.side * 0.85 * s
    const front = bx + f.side * (bw / 2)
    const rp = this.rope.geometry.attributes.position as THREE.BufferAttribute
    rp.setXYZ(0, tailX, f.pos.y, f.pos.z)
    rp.setXYZ(1, front, by + 0.5 * s * Math.cos(0.6), f.pos.z - 0.5 * s * Math.sin(0.6))
    rp.setXYZ(2, tailX, f.pos.y, f.pos.z)
    rp.setXYZ(3, front, by - 0.5 * s * Math.cos(0.6), f.pos.z + 0.5 * s * Math.sin(0.6))
    rp.needsUpdate = true
    this.pole.position.set(front, by, f.pos.z)
    this.pole.rotation.set(-0.6, 0, 0)
    this.pole.scale.setScalar(s)
  }

  render(v: View, home: [number, number], k: number, time: number) {
    const show = v.localness > 0.005
    if (show !== this.visible) {
      this.visible = show
      this.canvas.style.visibility = show ? 'visible' : 'hidden'
    }
    if (!show) return
    const { camera, w, h } = this
    const out = 1 - v.localness

    // a gently tilted camera; its distance is set so 1° at the town matches the 2D map's scale
    const pxPerUnit = k / U
    const tilt = 52 * RAD
    const d = h / (2 * Math.tan((camera.fov / 2) * RAD) * pxPerUnit * 1.12)
    camera.aspect = w / h
    camera.near = d * 0.05
    camera.far = d * 3 + 200
    camera.position.set(0, d * Math.cos(tilt), d * Math.sin(tilt))
    camera.lookAt(0, 0, 0)
    camera.setViewOffset(w, h, w / 2 - home[0], h / 2 - home[1], w, h)
    camera.updateProjectionMatrix()

    this.water.uniforms.uTime.value = time
    // clouds drift east; when the zoom starts they part and rise, like climbing through them
    for (const { g, c } of this.clouds) {
      const fx = (((c.x + time * c.v) % 1.3) + 1.3) % 1.3
      const x = -34 + fx * 58
      const z = -18 + c.y * 36
      g.position.set(x * (1 + out * 2.5), 6 + out * 10 + Math.sin(time * 0.4 + c.x * 9) * 0.15, z * (1 + out * 2.5))
    }
    const t = (Math.sin(time * 0.15) + 1) / 2
    const bx = toX(-87.995 + (-87.968 + 87.995) * t)
    const bz = toZ(14.83 + (14.9 - 14.83) * t)
    this.boat.position.set(bx, Math.sin(time * 2) * 0.015, bz)
    this.boat.rotation.y = Math.atan2(-(toZ(14.9) - toZ(14.83)), toX(-87.968) - toX(-87.995)) + (Math.cos(time * 0.15) < 0 ? Math.PI : 0)

    // keep the plane a readable size on small screens; send it away once we start zooming out
    const eff = pxPerUnit * 1.12
    this.flight.scale = Math.min(3.2, Math.max(1.5, 40 / eff))
    this.flight.halfW = w / 2 / eff + 4
    if (v.localness < 0.97) this.setHover(null)
    this.fly(time)
    this.glow(time)

    this.renderer.render(this.scene, camera)
  }

  project(c: LonLat, y = 0): [number, number] | null {
    const x = toX(c[0])
    const z = toZ(c[1])
    const p = this.v3.set(x, heightAt(x, z) + y, z).project(this.camera)
    if (p.z > 1) return null
    return [((p.x + 1) / 2) * this.w, ((1 - p.y) / 2) * this.h]
  }

  dispose() {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      ;(Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => m.dispose())
    })
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
