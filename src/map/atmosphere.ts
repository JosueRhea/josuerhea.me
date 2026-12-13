import * as T from 'three'
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js'
import { Water } from './water'
import type { Conditions } from '../lib/conditions'
import { clamp, range } from '../lib/math'

// One small, reusable volume. The channels hold density and the amount of
// skylight reaching each voxel from above. No camera-facing cloud images.
function cloudVolume() {
  const w = 64,
    h = 32,
    d = 36
  const data = new Uint8Array(w * h * d * 2)
  const noise = new ImprovedNoise()
  const lobes = [
    [11, 10, 17, 8],
    [21, 12, 16, 10],
    [30, 17, 18, 12],
    [42, 14, 16, 9],
    [52, 9, 20, 8],
    [26, 9, 24, 9],
    [37, 9, 10, 8],
    [39, 10, 25, 7],
    [23, 9, 9, 7],
  ]
  for (let z = 0; z < d; z++)
    for (let x = 0; x < w; x++) {
      let light = 1
      for (let y = h - 1; y >= 0; y--) {
        let inside = -100
        for (const [cx, cy, cz, r] of lobes) {
          const distance = r - Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2)
          inside = Math.max(inside, distance)
        }
        const i = 2 * ((z * h + y) * w + x)
        data[i + 1] = 255 * (light * 0.7 + (0.3 * y) / h)
        if (inside < -5) continue
        const fluff = 4.8 * noise.noise(x / 6, y / 6, z / 6) + 1.9 * noise.noise(x / 2.4, y / 2.4, z / 2.4)
        const density = T.MathUtils.smoothstep(Math.min(inside, y - 5) + fluff, -1.5, 3)
        data[i] = 255 * density
        light *= 1 - density * 0.2
      }
    }
  const texture = new T.Data3DTexture(data, w, h, d)
  texture.format = T.RGFormat
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

function cloud(texture: T.Data3DTexture) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      volume: { value: texture },
      opacity: { value: 1 },
      topColor: { value: new T.Color() },
      baseColor: { value: new T.Color() },
    },
    vertexShader: `
      varying vec3 entry, ray;
      void main() {
        entry = position + .5;
        ray = normalize(inverse(mat3(modelViewMatrix)) * vec3(0.,0.,-1.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform highp sampler3D volume;
      uniform vec3 topColor, baseColor;
      uniform float opacity;
      varying vec3 entry, ray;
      void main() {
        vec3 p = entry + ray * .015;
        float alpha = 0., light = 0.;
        for (int i=0; i<46; ++i) {
          if (any(greaterThan(abs(p-.5),vec3(.5))) || alpha > .99) break;
          vec2 sampleRG = texture(volume,p).rg;
          float weight = (1.-alpha) * sampleRG.r * .38;
          light += weight * sampleRG.g;
          alpha += weight;
          p += ray * .035;
        }
        gl_FragColor = vec4(mix(baseColor, topColor, light / max(.001, alpha)), alpha * opacity);
        #include <colorspace_fragment>
      }`,
  })
  return new T.Mesh(new T.BoxGeometry(), material)
}

// Render the town once per camera or lighting change. Replay its colour and
// depth for weather frames so rain can pass behind roofs and mountain ridges.
function backdrop(target: T.WebGLRenderTarget, shadows: T.Vector4[]) {
  const material = new T.ShaderMaterial({
    uniforms: {
      image: { value: target.texture },
      depth: { value: target.depthTexture },
      unproject: { value: new T.Matrix4() },
      shadows: { value: shadows },
    },
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image, depth;
      uniform mat4 unproject;
      uniform vec4 shadows[${shadows.length}];
      void main() {
        gl_FragDepth = texture2D(depth, coord).r;
        vec4 c = texture2D(image,coord);
        vec3 world = (unproject * vec4(vec3(coord,gl_FragDepth)*2.-1.,1.)).xyz;
        for (int i=0; i<${shadows.length}; ++i) {
          vec2 delta = (world.xz - shadows[i].xy) * vec2(1.,1.5);
          c.rgb *= 1. - shadows[i].w * max(0., 1. - dot(delta,delta) * shadows[i].z);
        }
        gl_FragColor = vec4(c.rgb / max(c.a, .001), c.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb *= c.a;
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  return mesh
}

function rainfall() {
  const positions = []
  for (let i = 0; i < 2000; i++) {
    const a = i * 2.4,
      r = 7.8 * Math.sqrt((((i * 791) % 2000) + 0.5) / 2000)
    const x = r * Math.cos(a),
      z = r * Math.sin(a),
      y = (i * 1.736) % 5
    positions.push(x, y, z, x, y, z)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { fall: { value: 0 }, wind: { value: new T.Vector2() } },
    vertexShader: `
      uniform float fall;
      uniform vec2 wind;
      varying float alpha;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - fall,5.) + float(gl_VertexID % 2)*.14;
        p.xz += wind * (2.5-p.y);
        alpha = .45 * (1.-smoothstep(5.5,8.,length(p.xz))) * (1.-smoothstep(3.5,5.,p.y));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      varying float alpha;
      void main() {gl_FragColor = vec4(.73,.87,1.,alpha);}`,
  })
  return new T.LineSegments(geometry, material)
}

const banks = [
  // x, altitude, z, width in scene units
  [-5.8, 4.2, -2.4, 3.95],
  [5.9, 4.5, -2.1, 3.4],
  [3.1, 4.0, -4.1, 2.8],
  [-4.6, 4.8, 2.6, 2.9],
  [6.2, 4.5, 2.8, 3.7],
  [-2.8, 4.6, -4.1, 3.8],
]

export class Atmosphere {
  private scene = new T.Scene()
  private target = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
    colorSpace: T.SRGBColorSpace,
  })
  private density = cloudVolume()
  private clouds = banks.map(() => cloud(this.density))
  private shadows = banks.map(() => new T.Vector4())
  private background = backdrop(this.target, this.shadows)
  private rain = rainfall()
  private wind = new T.Vector2(1, 0)
  private speed = 0.07
  private distance = 0
  private last = 0
  private elapsed = 0
  private daylight = 1
  private shadowDrift = new T.Vector2()
  private count = 2
  private raining = false
  private point = new T.Vector3()

  private water: Water
  private detail = false
  private waterInView = true

  constructor(ground: T.BufferGeometry, plan: T.Texture) {
    this.water = new Water(this.scene, ground, plan, this.target)
    this.scene.add(this.background, ...this.clouds, this.rain)
    this.rain.renderOrder = 1
    this.rain.visible = false
  }

  setSky(sky: Conditions, day: number, gold: number, sun: T.Vector3) {
    const { weather, rain, storm } = sky
    this.water.setSky(day, gold, rain)
    this.daylight = day
    this.shadowDrift.set(-sun.x, -sun.z).multiplyScalar(1.8 / sun.y)
    const cover = weather?.cover ?? 0.28
    this.count = Math.max(rain ? 4 : 0, Math.ceil(cover * banks.length))
    const angle = T.MathUtils.degToRad(weather?.direction ?? 75)
    // Meteorological bearings describe where the wind comes from. North is -Z.
    this.wind.set(-Math.sin(angle), Math.cos(angle))
    this.speed = 0.07 + Math.min(10, weather?.speed ?? 1) * 0.024
    for (const { material } of this.clouds) {
      const { topColor, baseColor } = material.uniforms
      topColor.value.set('#d6e5fc').lerp(new T.Color('#ffffff'), day).lerp(new T.Color('#ffddb4'), gold)
      baseColor.value.set('#4b6393').lerp(new T.Color('#96adc8'), day).lerp(new T.Color('#a78290'), gold)
      if (rain) {
        topColor.value.multiplyScalar(storm ? 0.53 : 0.78)
        baseColor.value.multiplyScalar(0.58)
      }
    }
    this.raining = rain
    this.rain.material.uniforms.wind.value.copy(this.wind).multiplyScalar(this.speed)
    this.rain.geometry.setDrawRange(0, 2 * Math.round(500 + 1500 * clamp((weather?.precipitation ?? 0) / 2)))
  }

  get interval() {
    if (this.detail) return this.waterInView ? 50 : 0
    return this.raining ? 50 : 80
  }

  frameView(camera: T.OrthographicCamera, detail: boolean) {
    this.detail = detail
    this.waterInView = this.water.visible(camera)
    this.rain.visible = this.raining && !detail
  }

  render(renderer: T.WebGLRenderer, town: T.Scene, camera: T.OrthographicCamera, dirty: boolean, motion: boolean) {
    const now = performance.now()
    const dt = motion ? clamp((now - this.last) / 1000, 0, 0.2) : 0
    this.last = now
    this.elapsed += dt
    this.distance += this.speed * dt
    if (dirty) {
      this.target.setSize(renderer.domElement.width, renderer.domElement.height)
      renderer.setRenderTarget(this.target)
      renderer.render(town, camera)
      renderer.setRenderTarget(null)
      this.background.material.uniforms.unproject.value.multiplyMatrices(
        camera.matrixWorld,
        camera.projectionMatrixInverse,
      )
    }
    this.water.frame(camera, this.elapsed, renderer.domElement.height)
    this.clouds.forEach((mesh, i) => {
      const [x, y, z, size] = banks[i]
      const shadow = this.shadows[i]
      mesh.visible = !this.detail && i < this.count
      shadow.w = 0
      if (!mesh.visible) return
      // Stagger formation and dissipation along short wind tracks above the ridges.
      const span = 7 + (i % 3)
      const travel = ((this.distance + span / 2 + (i % 2 ? 1 : -1) * 0.6) % span) - span / 2
      const life = 1 - range(Math.abs(travel) / span, 0.28, 0.5)
      const px = x + travel * this.wind.x
      const pz = z + travel * this.wind.y
      mesh.position.set(px, y + 0.13 * Math.sin(this.elapsed * 0.37 + i), pz)
      mesh.scale.set(size, size * 0.44, size * 0.51)
      mesh.rotation.y = i * 2.95 + 0.14 * Math.sin(this.elapsed * 0.12 + i)
      const projected = this.point.copy(mesh.position).project(camera)
      const edge = 1 - range(Math.max(Math.abs(projected.y), Math.abs(projected.x)), 0.78, 0.92)
      const opacity =
        life *
        edge *
        (1 - range(Math.hypot(px, pz), 7.6, 9.7)) *
        (0.22 + 0.78 * range(Math.hypot(projected.x, projected.y), 0.32, 0.68))
      mesh.material.uniforms.opacity.value = opacity
      shadow.set(
        px + this.shadowDrift.x,
        pz + this.shadowDrift.y,
        1 / (size * size * 0.38),
        opacity * this.daylight * 0.23,
      )
    })
    this.rain.material.uniforms.fall.value = this.elapsed * 3.5
    renderer.render(this.scene, camera)
  }

  dispose() {
    this.water.dispose()
    this.target.dispose()
    this.density.dispose()
    for (const object of [this.background, ...this.clouds, this.rain]) {
      object.geometry.dispose()
      object.material.dispose()
    }
  }
}
