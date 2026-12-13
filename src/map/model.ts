import * as T from 'three'
import { lampHalos, streetlightMap } from './lighting'
import { lasVegasSign } from './sign'
import { places } from './places'
import tile from '../data/las-vegas.json'
import { elevation, terrainRadius, unit, valley, valleyMaterial, west } from './valley'

const { sin, cos, hypot } = Math
const deg = Math.PI / 180
export function landmark(x: number, z: number) {
  let place
  let closest = Infinity
  for (const p of places) {
    const d = hypot(x - p.x, z - p.z)
    if (d < p.r && d < closest) {
      place = p
      closest = d
    }
  }
  if (place) return place.name
  if (x > 235 && z < -240) return 'Colonia Orellana'
  if (x < -585 && z > 440) return 'San Juan'
  if (x < -525 && z < 80 && z > -340) return 'Santa Cecilia'
  if (x > -340 && z < -150 && x < 120 && z > -470) return 'Suyapa'
  return hypot(x + 120, z) < 505 ? 'Las Vegas, Santa Bárbara' : ''
}

export function buildModel() {
  const scene = new T.Scene()
  const fadeStart = new T.Uniform(0.62)
  const { ground, clearance, texture, onRoad } = valley(fadeStart)
  const district = new T.Group()
  district.scale.setScalar(1 / unit)
  district.position.x = -west / unit
  district.add(ground)
  scene.add(district)
  let seed = 621
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]
  const shapes = {
    box: new T.BoxGeometry(),
    tree: new T.IcosahedronGeometry(0.5, 0),
    ball: new T.IcosahedronGeometry(0.5, 1),
    cone: new T.ConeGeometry(0.5, 1, 8),
    round: new T.CylinderGeometry(0.5, 0.5, 1, 16),
    ring: new T.TorusGeometry(0.48, 0.02, 4, 24).rotateX(-Math.PI / 2),
    roof: new T.CylinderGeometry(0.5, 0.5, 1, 3)
      .rotateX(-Math.PI / 2)
      .scale(1.155, 1.333, 1)
      .translate(0, -0.1667, 0),
  }
  const lens = '#ffe6a9'
  const bulbPositions: number[] = []
  type Shape = keyof typeof shapes
  const batches = new Map<Shape, { matrix: T.Matrix4; color: string }[]>()
  const node = new T.Object3D()
  function part(
    shape: Shape,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    roll = 0,
  ) {
    if (color === lens) bulbPositions.push((x - west) / unit, y / unit, z / unit)
    node.position.set(x, y, z)
    node.scale.set(w, h, d)
    node.rotation.set(0, yaw, roll, 'YXZ')
    node.updateMatrix()
    if (!batches.has(shape)) batches.set(shape, [])
    batches.get(shape)!.push({ matrix: node.matrix.clone(), color })
  }
  const cream = '#edece1',
    white = '#f9f7e9',
    blue = '#408bbe',
    red = '#d45032',
    dark = '#32435a',
    ochre = '#eba44a'
  // An aligned local frame lets façades, roof ridges, stands and pitch markings
  // follow the actual angle of their block, even around the curves of RN-72.
  function lot(x: number, z: number, angle: number, base = elevation(x, z)) {
    const a = -angle * deg,
      c = cos(a),
      s = sin(a)
    return (
      color: string,
      u: number,
      y: number,
      v: number,
      w: number,
      h: number,
      d: number,
      shape: Shape = 'box',
      yaw = 0,
      roll = 0,
    ) => part(shape, color, x + u * c + v * s, base + y, z + v * c - u * s, w, h, d, a + yaw, roll)
  }
  const wallTones = [cream, '#eaae48', '#61beb9', '#c68b72', white, '#80b7dc', '#c8c3b8', '#e99376']
  const roofTones = ['#bbc3c3', '#9da8af', '#d9dbd6', '#99544a', '#9b8276', '#a0a19a', '#73868c', '#dbd8cb', '#587e92']
  for (const [x, z, w, d, angle, kind] of tile.frontage) {
    if (terrainRadius(x, z) > 0.965) continue
    if (hypot(x + 46, z - 245) < 54 || (x < -150 && x > -340 && Math.abs(z - 0.86 * x - 242) < 62)) continue
    const add = lot(x, z, angle)
    const commercial = kind === 2 || (hypot(x, z) < 340 && random() < 0.33)
    const h = commercial ? 20 + random() * 16 : 12 + random() * 9
    const wall = pick(wallTones),
      roof = pick(roofTones)
    add(wall, 0, (h - 12) / 2, 0, w, h + 12, d)
    add(roof, 0, h, 0, w + 2, 2.5, d + 2)
    add('#6c8794', 0, h * 0.57, -d / 2, w * 0.49, 4.5, 1)
    add('#52717e', 0, h * 0.59, -d * 0.12, w + 0.7, 5, d * 0.31)
    if (!commercial) {
      add(roof, 0, h + 3.8, 0, w + 2, 6, d + 2, 'roof', 0)
      add(dark, -w * 0.2, h * 0.4, d / 2, 5, h * 0.71, 1)
      add('#466876', w * 0.2, h * 0.57, d / 2, w * 0.24, 5, 1)
    } else {
      add(dark, 0, h * 0.64, d / 2, w * 0.78, 5, 1)
      add(pick([red, blue, ochre]), 0, 10, d / 2 + 2, w * 0.95, 3, 6)
      add('#536374', 0, 4, d / 2, w * 0.68, 8, 1)
      if (random() < 0.29) add('#3f657e', w * 0.25, h + 4, -d * 0.2, 6, 7, 6, 'round')
    }
  }

  // A few small vehicles mark the route through the centre. Keep them
  // stationary so the whole miniature can sleep between interactions.
  for (const [kind, path] of tile.roads as [number, number[][]][]) {
    if (!kind) continue
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1],
        [bx, bz] = path[i]
      const len = hypot(bx - ax, bz - az)
      if (len < 45 || random() > (kind === 2 ? 0.88 : 0.29)) continue
      const angle = Math.atan2(bz - az, bx - ax)
      const u = 0.32 + 0.36 * random(),
        lane = (random() < 0.5 ? -1 : 1) * (kind === 2 ? 5 : 3.5)
      const x = ax + (bx - ax) * u - lane * sin(angle),
        z = az + (bz - az) * u + lane * cos(angle)
      if (terrainRadius(x, z) > 0.91 || Math.abs(elevation(bx, bz) - elevation(ax, az)) / len > 0.22) continue
      const add = lot(x, z, angle / deg)
      const paint = pick([white, white, red, '#ffb31c', blue, '#387664'])
      add(dark, 0, 2, 0, 11, 3, 6)
      add(paint, 0, 4, 0, 14, 4, 6.5)
      add('#344e65', -1, 7, 0, 8.5, 3, 6)
      add(paint, -1, 9, 0, 8.5, 1, 6)
    }
  }
  function pitch(x: number, z: number, angle: number, w: number, d: number, stadium = false) {
    const add = lot(x, z, angle, elevation(x, z) + 4)
    add('#8b9463', 0, -9, 0, w + 9, 16, d + 9)
    for (let i = 0; i < 10; i++)
      add(i % 2 ? '#71b849' : '#62ad43', 0, -0.7, d * ((i + 0.5) / 10 - 0.5), w, 1.7, d / 10 + 0.1)
    const stripe = (x: number, z: number, a: number, b: number) => add(white, x, 0.37, z, a, 0.45, b)
    stripe(0, 0, w - 7, 1.8)
    add(white, 0, 0.58, 0, 19, 29, 19, 'ring')
    for (const side of [-1, 1]) {
      stripe(side * (w / 2 - 3.5), 0, 1.7, d - 6)
      stripe(0, side * (d / 2 - 3.5), w - 6, 1.7)
      stripe(0, side * (d / 2 - 17), w * 0.56, 1.4)
      for (const sign of [-1, 1]) {
        stripe(sign * w * 0.28, side * (d / 2 - 10), 1.4, 14)
        add(white, sign * 6, 3, side * (d / 2 - 3), 1, 6, 1)
      }
      add(white, 0, 6, side * (d / 2 - 3), 13, 1, 1)
      if (stadium) {
        for (const end of [-1, 1]) {
          add('#737f87', end * (w / 2 + 2), 19, side * (d / 2 - 4), 1.6, 39, 1.6, 'round')
          add(cream, end * (w / 2 + 2), 39, side * (d / 2 - 4), 9, 5, 2)
        }
      }
    }
    if (stadium) {
      for (let i = 0; i < 5; i++) add(i % 2 ? blue : white, -w / 2 - 3 - i * 3, 1 + i * 2, 0, 3, 4, d * 0.77)
      for (const end of [-1, 1]) add(dark, -w / 2 - 15, 10, 32 * end, 2, 23, 2)
      add('#bbc9d0', -w / 2 - 10, 22, 0, 21, 3, d * 0.82)
    }
  }
  pitch(-518, -209, 42, 77, 119, true)
  pitch(-900, -155, 30, 61, 99)
  pitch(77, 530, 41, 53, 79)

  // Sports courts, the blue-roofed school and civic green form a diagonal
  // succession of open blocks between the grandstand and Parque Central.
  const courts = lot(-449, -139, 41)
  courts('#569468', 0, -3, 0, 61, 12, 105)
  for (const side of [-1, 1]) {
    const v = side * 22
    courts(white, -4, 3.4, v, 28, 1, 39)
    courts(side > 0 ? '#dc7252' : '#5398b8', -4, 4, v, 25, 1, 36)
    courts(white, -4, 4.6, v, 25, 0.4, 1)
    courts(white, -4, 4.85, v, 9, 21, 9, 'ring')
  }
  for (const [x, z, a] of [
    [-605, -273, 43],
    [-693, -289, 25],
    [-201, -90, 39],
    [-158, -64, 39],
    [433, -385, 31],
  ]) {
    const block = lot(x, z, a)
    block(cream, 0, 4, 0, 57, 24, 31)
    block(x === -693 ? red : '#9abac3', 0, 16, 0, 33, 11, 60, 'roof', Math.PI / 2)
    for (const offset of [-16, 0, 16]) block('#507689', offset, 8, 0, 10, 7, 32)
  }
  const school = lot(-343, -50, 41)
  for (const side of [-1, 1]) {
    school(cream, 0, 6, side * 29, 69, 21, 16)
    school(blue, 0, 18, side * 29, 71, 4, 18)
    for (let i = -3; i <= 3; i++) school(dark, i * 9, 9, side * 37, 6, 6, 1)
    school(cream, side * 26, 6, 0, 17, 20, 43)
    school(blue, side * 26, 17, 0, 18, 4, 44)
  }
  const green = lot(-237, 37, 41)
  green('#88b457', 0, -2, 0, 108, 10, 91)
  green('#e2c393', 9, 4, 0, 56, 2, 56, 'round')
  for (let i = 0; i < 8; i++)
    green(white, 9 + 17 * cos((i * Math.PI) / 4), 15, 17 * sin((i * Math.PI) / 4), 2, 22, 2, 'round')
  green('#4866a1', 9, 30, 0, 51, 18, 51, 'cone')
  green(red, 9, 39, 0, 8, 9, 8, 'ball')
  const plaza = lot(-141, 112, 41)
  plaza('#b9765e', 0, -2, 0, 43, 13, 111)
  plaza('#d3a488', 0, 5, 0, 31, 1, 95)
  for (const side of [-1, 1]) plaza('#a06347', side * 16, 5, 0, 3, 1, 96)
  const sign = lasVegasSign()
  sign.position.set(-147, elevation(-141, 112) + 7, 107)
  sign.rotation.set(-0.25, 49 * deg, 0, 'YXZ')
  sign.scale.setScalar(1.24)
  district.add(sign)
  plaza('#935445', -8, 6, 0, 6, 3, 104)
  for (const side of [-1, 1])
    for (const z of [-40, 0, 40]) {
      plaza(dark, side * 18, 13, z, 1.5, 20, 1.5)
      plaza(lens, side * 18, 24, z, 5, 5, 5, 'ball')
    }
  const park = lot(-100, 181, 41)
  park('#79b75f', 0, -2, 0, 68, 11, 69)
  for (const side of [-1, 1]) park('#f5dcac', 0, 4, 0, 8, 1, 86, 'box', (side * Math.PI) / 4)
  park('#f3b366', 0, 7, 0, 32, 7, 32, 'round')
  park(cream, 0, 11, 0, 32, 2, 32, 'round')
  park('#18acd3', 0, 12.3, 0, 27, 1, 27, 'round')
  park('#e9ae64', 0, 17, 0, 4, 11, 4, 'round')
  park('#57cbea', 0, 22, 0, 13, 3, 13, 'round')
  park(cream, 0, 25, 0, 4, 7, 4, 'ball')
  for (const side of [-1, 1]) {
    park(cream, 0, 5, side * 30, 58, 2, 3)
    park(cream, side * 30, 5, 0, 3, 2, 58)
    for (const v of [-13, 13]) {
      park('#ae5829', side * 22, 7, v, 4, 3, 10)
      park('#d48439', side * 24, 9, v, 1, 6, 10)
    }
  }
  const hall = lot(-46, 245, 41)
  hall('#e6c9a2', 0, 11, 0, 63, 31, 31)
  hall('#a54037', 0, 32, 0, 37, 12, 69, 'roof', Math.PI / 2)
  for (let i = -2; i <= 2; i++) {
    hall(cream, i * 12, 13, -16, 9, 22, 2)
    hall(dark, i * 12, 13, -17, 6, 18, 2)
    hall(cream, i * 12, 13, 16, 9, 22, 2)
    hall('#485d69', i * 12, 13, 17, 6, 18, 2)
  }
  const church = lot(-103, -35, 32)
  church(cream, 0, 10, 0, 38, 31, 54)
  church('#68a48d', 0, 33, 0, 42, 16, 58, 'roof')
  church('#985139', 0, 10, 27, 12, 21, 2)
  church(dark, 0, 24, 28, 7, 7, 2, 'ball')
  for (const v of [-18, -6, 6, 18]) {
    church('#3c7174', 0, 12, v, 39, 13, 5)
    church(cream, 0, 18, v, 40, 2, 7)
  }
  church(cream, 0, 5, 30, 27, 5, 9)
  church(cream, 0, 3, 36, 31, 3, 7)
  church(cream, -17, 21, 16, 14, 49, 16)
  church('#5a9781', -17, 54, 16, 19, 19, 19, 'cone')
  church(dark, -17, 36, 24, 6, 11, 1)
  church(white, -17, 66, 16, 1.5, 12, 1.5)
  church(white, -17, 68, 16, 8, 1.6, 1.5)
  const lookout = lot(535, -485, 35)
  lookout(ochre, 0, 5, 0, 55, 12, 22)
  for (const x of [-18, 18]) lookout('#803f27', x, 20, 0, 3, 26, 3)
  lookout(red, 0, 33, 0, 25, 13, 56, 'roof', Math.PI / 2)

  // Roads and houses set the forest edge. Leave the open civic spaces legible.
  const leaves = ['#234d39', '#386044', '#456238', '#365a49', '#254e42', '#5c783f', '#80994e']
  function tree(x: number, z: number, size: number, detail = false) {
    const y = elevation(x, z)
    const tone = pick(leaves)
    if (detail) part('box', '#79523b', x, y + size * 0.28, z, size * 0.14, size * 0.76, size * 0.14)
    part(
      detail && size <= 20 ? 'ball' : 'tree',
      tone,
      x,
      y + size * (detail ? 0.81 : 0.47),
      z,
      size,
      size * 1.21,
      size,
      random() * 6,
    )
  }
  for (let i = 0; i < 4500; i++) {
    const x = west + random() * 2580 - 1290,
      z = random() * 2180 - 1090
    if (terrainRadius(x, z) > 0.986 || !clearance(x, z)) continue
    if (places.some((p) => hypot(p.x - x, p.z - z) < p.r + 12)) continue
    if (Math.abs(z - 0.86 * x - 242) < 67 && x > -423 && x < -110) continue
    const urban = hypot((x + 130) / 750, z / 540) < 1
    if (urban && random() < 0.74) continue
    if (!urban && sin(x / 74 + z / 120) + cos(z / 66 - x / 200) > 1.37) continue
    tree(x, z, urban ? 13 + random() * 17 : 24 + random() * 48)
  }
  for (let i = 0; i < 920; i++) {
    const x = west + random() * 1520 - 760,
      z = random() * 1280 - 640
    if (!clearance(x, z) || places.some((p) => hypot(p.x - x, p.z - z) < p.r + 6)) continue
    if (Math.abs(z - 0.86 * x - 242) < 65 && x > -423 && x < -110) continue
    if (
      [
        [-605, -273],
        [-693, -289],
        [-201, -90],
        [-158, -64],
        [433, -385],
      ].some(([a, b]) => hypot(x - a, z - b) < 32)
    )
      continue
    tree(x, z, 11 + random() * 13, true)
  }
  for (const [x, z] of [
    [-128, 182],
    [-98, 150],
    [-102, 213],
    [-70, 181],
    [-124, 163],
    [-119, 202],
    [-78, 161],
    [-79, 201],
  ])
    tree(x, z, 16, true)
  for (let i = 0; i < 13; i++) tree(-515 + i * 14, -122 + i * 12, 20, true)
  for (let i = 0; i < 7; i++) tree(-269 - i * 12, 68 - i * 10, 19, true)

  // The arm extends from the sidewalk over the near lane. Keep the fixtures
  // in the existing instanced box batch, including their emissive lenses.
  const lightMap = streetlightMap(onRoad, (x, y, z, angle, height, reach) => {
    const post = lot(x, z, angle / deg, y)
    post('#405061', 0, height / 2 - 2, 0, 0.9, height + 4, 0.9)
    post('#435164', 0, height, -reach / 2, 0.8, 0.8, reach + 0.5)
    post('#27384a', 0, height, -reach, 2.1, 1, 3.4)
    post(lens, 0, height - 0.8, -reach, 2.2, 0.8, 3.4)
  })
  ground.material.lightMap = lightMap
  ground.material.lightMapIntensity = 0
  const lamps = lampHalos(bulbPositions)
  scene.add(lamps)

  const color = new T.Color()
  const windowGlow = new T.Uniform(0)
  const material = valleyMaterial(fadeStart, {}, windowGlow)
  const windows = new Set(['#6c8794', '#466876', '#536374', '#485d69'])
  for (const [shape, instances] of batches) {
    const mesh = new T.InstancedMesh(shapes[shape], material, instances.length)
    const lit = new Float32Array(instances.length)
    instances.forEach(({ matrix, color: hex }, i) => {
      if (hex === lens) lit[i] = 1.8
      else if (windows.has(hex) && i % 5 !== 0) lit[i] = 0.45 + (i % 7) * 0.09
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color.set(hex))
    })
    mesh.geometry.setAttribute('lit', new T.InstancedBufferAttribute(lit, 1))
    district.add(mesh)
  }
  for (const mesh of district.children) mesh.castShadow = mesh.receiveShadow = true
  return { scene, ground, texture, fadeStart, windowGlow, lamps, lightMap }
}
